import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AudioEngine } from './AudioEngine';
import { BlockInteraction } from './BlockInteraction';
import { BlockRegistry } from './BlockRegistry';
import { CameraController } from './CameraController';
import { ChunkManager } from './ChunkManager';
import { InventorySystem } from './InventorySystem';
import { ItemRegistry } from './ItemRegistry';
import { PlayerController } from './PlayerController';
import { SaveSystem } from './SaveSystem';
import { TextureImportReport, TextureManager } from './TextureManager';
import { BlockId, GamePhase, GameSettings, HudSnapshot, SaveData, TextureAssetDescriptor } from './types';
import { buildIdPalette, CURRENT_SAVE_VERSION } from './WorldMigration';

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

const DAY_COLOR_SKY = new THREE.Color(0x78a7ff);
const SUNSET_COLOR_SKY = new THREE.Color(0xe9823c);
const NIGHT_COLOR_SKY = new THREE.Color(0x0b1224);
const SCRATCH_SKY = new THREE.Color();

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isSoftwareGl: boolean;

  private readonly textureManager: TextureManager;
  private readonly audio = new AudioEngine();
  private readonly cameraCtrl: CameraController;
  private readonly interaction: BlockInteraction;

  private chunks: ChunkManager;
  private player = new PlayerController();
  private inventory = new InventorySystem();

  // Dynamic sky & lighting rig
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunMesh: THREE.Mesh;
  private readonly sunHaloMesh: THREE.Mesh;
  private readonly moonMesh: THREE.Mesh;
  private readonly cloudGroup = new THREE.Group();
  private readonly skyPivot = new THREE.Group();

  private phase: GamePhase = 'title';
  private settings: GameSettings;
  private seed: number;
  private timeOfDay = 0.24; // Crisp sunny morning
  private dayCount = 1;
  private lastSavedAt: number | null = null;

  private keys = new Set<string>();
  private mouseMining = false;
  private pointerLocked = false;
  private titlePanAngle = 0;

  private frameId = 0;
  private lastTime = performance.now();
  private hudEmitAccum = 0;
  private autosaveAccum = 0;
  private disposed = false;

  private readonly onSnapshot: (snap: HudSnapshot) => void;

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    onSnapshot: (snap: HudSnapshot) => void
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.onSnapshot = onSnapshot;
    this.audio.setSettings(this.settings.volume, this.settings.muted);

    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, aspect, 0.08, 260);
    this.scene.add(this.camera);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textureManager = new TextureManager(maxAniso);
    this.cameraCtrl = new CameraController(this.textureManager);
    this.camera.add(this.cameraCtrl.fpHandGroup);
    this.scene.add(this.cameraCtrl.playerRig);

    this.interaction = new BlockInteraction(this.textureManager);
    this.scene.add(this.interaction.group);

    // Lighting rig: warm directional sun + cool hemisphere sky/ground fill
    this.hemiLight = new THREE.HemisphereLight(0x9fd0ff, 0x4b4235, 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4d6, 1.35);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    const d = 42;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 160;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Square Minecraft-style Sun + Halo & Moon
    this.sunHaloMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff59d, transparent: true, opacity: 0.45, fog: false, side: THREE.DoubleSide })
    );
    this.sunMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, side: THREE.DoubleSide })
    );
    this.sunMesh.position.set(0, 0, -140);
    this.sunHaloMesh.position.set(0, 0, -141);
    this.skyPivot.add(this.sunHaloMesh, this.sunMesh);

    this.moonMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 11),
      new THREE.MeshBasicMaterial({ color: 0xdbeafe, fog: false, side: THREE.DoubleSide })
    );
    this.moonMesh.position.set(0, 0, 140);
    this.skyPivot.add(this.moonMesh);
    this.scene.add(this.skyPivot);

    this.buildClouds();
    this.scene.add(this.cloudGroup);

    // Initialize world (load existing save or generate fresh world for title showcase)
    const existingSave = SaveSystem.loadWorld();
    if (existingSave) {
      this.seed = existingSave.seed;
      this.chunks = new ChunkManager(this.seed, this.textureManager, existingSave.modifiedBlocks);
      this.loadFromSaveData(existingSave);
    } else {
      this.seed = 42197;
      this.chunks = new ChunkManager(this.seed, this.textureManager);
      const spawn = this.chunks.generator.getSpawnPoint();
      this.player.resetAt(spawn.x, spawn.y, spawn.z);
    }

    this.scene.add(this.chunks.worldGroup);
    this.chunks.prewarmAround(this.player.x, this.player.z, Math.min(4, this.settings.renderDistance));
    this.updateSkyAndFog();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitSnapshot();
    this.startLoop();
  }

  private buildClouds(): void {
    const cloudGeo = new THREE.BoxGeometry(1, 1, 1);
    const cloudMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      emissive: 0x22262e,
    });
    const count = 42;
    const inst = new THREE.InstancedMesh(cloudGeo, cloudMat, count);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (i % 3) * 0.4;
      const dist = 25 + ((i * 37) % 140);
      dummy.position.set(Math.cos(ang) * dist, 72 + (i % 2) * 0.5, Math.sin(ang) * dist);
      dummy.scale.set(10 + (i % 4) * 5, 2.2, 7 + (i % 3) * 4);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.frustumCulled = false;
    this.cloudGroup.add(inst);
  }

  private loadFromSaveData(save: SaveData): void {
    this.player.x = save.player.x;
    this.player.y = save.player.y;
    this.player.z = save.player.z;
    this.player.yaw = save.player.yaw;
    this.player.pitch = save.player.pitch;
    this.player.health = save.player.health;
    this.player.hunger = save.player.hunger;
    this.player.xpLevel = save.player.xpLevel ?? 0;
    this.player.xpProgress = save.player.xpProgress ?? 0;
    this.timeOfDay = save.timeOfDay;
    this.dayCount = save.dayCount ?? 1;
    this.lastSavedAt = save.savedAt;
    this.inventory = new InventorySystem(save.inventory);
    this.inventory.selectSlot(save.player.selectedSlot ?? 0);
  }

  public startNewWorld(customSeed?: number): void {
    this.audio.playClick();
    const newSeed = customSeed ?? Math.floor(10000 + Math.random() * 899999);
    this.seed = newSeed;

    this.scene.remove(this.chunks.worldGroup);
    this.chunks.dispose();
    this.chunks = new ChunkManager(this.seed, this.textureManager);
    this.scene.add(this.chunks.worldGroup);

    const spawn = this.chunks.generator.getSpawnPoint();
    this.player.resetAt(spawn.x, spawn.y, spawn.z);
    this.player.yaw = 0;
    this.player.pitch = -0.08;
    this.inventory = new InventorySystem();
    this.timeOfDay = 0.24;
    this.dayCount = 1;
    this.lastSavedAt = null;

    this.chunks.prewarmAround(this.player.x, this.player.z, Math.min(4, this.settings.renderDistance));
    this.saveNow();
    this.resumeGame();
  }

  public continueWorld(): void {
    this.audio.playClick();
    this.resumeGame();
  }

  public resumeGame(): void {
    if (this.phase === 'inventory') {
      this.inventory.returnAllCraftingToInventory();
    }
    this.phase = 'playing';
    this.requestPointerLock();
    this.emitSnapshot();
  }

  public openInventory(craftingSize: 2 | 3 = 2): void {
    if (this.phase !== 'playing') return;
    this.inventory.craftingSize = craftingSize;
    this.phase = 'inventory';
    this.mouseMining = false;
    this.keys.clear();
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.emitSnapshot();
  }

  public pauseGame(): void {
    if (this.phase === 'inventory') {
      this.inventory.returnAllCraftingToInventory();
      this.resumeGame();
      return;
    }
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.mouseMining = false;
      this.keys.clear();
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
      this.emitSnapshot();
    }
  }

  public returnToTitle(): void {
    this.saveNow();
    this.phase = 'title';
    this.mouseMining = false;
    this.keys.clear();
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.emitSnapshot();
  }

  public respawnPlayer(): void {
    const spawn = this.chunks.generator.getSpawnPoint();
    this.player.resetAt(spawn.x, spawn.y, spawn.z);
    this.resumeGame();
  }

  public saveNow(): boolean {
    const data: SaveData = {
      version: CURRENT_SAVE_VERSION,
      seed: this.seed,
      savedAt: Date.now(),
      idPalette: buildIdPalette(),
      player: {
        x: this.player.x,
        y: this.player.y,
        z: this.player.z,
        yaw: this.player.yaw,
        pitch: this.player.pitch,
        health: this.player.health,
        hunger: this.player.hunger,
        xpLevel: this.player.xpLevel,
        xpProgress: this.player.xpProgress,
        selectedSlot: this.inventory.selectedSlot,
      },
      timeOfDay: this.timeOfDay,
      dayCount: this.dayCount,
      inventory: this.inventory.serialize(),
      modifiedBlocks: this.chunks.getModifiedBlocksArray(),
    };
    const ok = SaveSystem.saveWorld(data);
    if (ok) {
      this.lastSavedAt = data.savedAt;
      this.emitSnapshot();
    }
    return ok;
  }

  public updateSettings(next: GameSettings): void {
    this.settings = { ...next };
    SaveSystem.saveSettings(this.settings);
    this.audio.setSettings(this.settings.volume, this.settings.muted);
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
    this.updateSkyAndFog();
    this.emitSnapshot();
  }

  public selectHotbarSlot(index: number): void {
    this.inventory.selectSlot(index);
    this.emitSnapshot();
  }

  public handleInventorySlotClick(index: number, rightClick: boolean, shiftKey: boolean): void {
    if (shiftKey) {
      this.inventory.quickMoveSlot(index);
      this.audio.playClick();
      this.emitSnapshot();
      return;
    }

    // Simple intuitive click-select / swap / place-one using a held cursor or direct swap:
    // If clicking crafting input? Separate handler handles crafting slots.
    if (this.cursorSlotIndex !== null) {
      if (rightClick) {
        // Move 1 item if target empty or matching
        const src = this.inventory.slots[this.cursorSlotIndex];
        const dst = this.inventory.slots[index];
        if (src && (!dst || (dst.id === src.id && dst.count < ItemRegistry.getMaxStack(dst.id)))) {
          if (!dst) {
            this.inventory.slots[index] =
              src.durability !== undefined
                ? { id: src.id, count: 1, durability: src.durability }
                : { id: src.id, count: 1 };
          } else {
            dst.count += 1;
          }
          src.count -= 1;
          if (src.count <= 0) this.inventory.slots[this.cursorSlotIndex] = null;
        }
      } else {
        this.inventory.swapOrMergeSlots(this.cursorSlotIndex, index);
      }
      this.cursorSlotIndex = null;
      this.audio.playClick();
      this.emitSnapshot();
    } else if (this.inventory.slots[index]) {
      this.cursorSlotIndex = index;
      this.audio.playClick();
      this.emitSnapshot();
    }
  }

  private cursorSlotIndex: number | null = null;

  public getSelectedInventoryCursor(): number | null {
    return this.cursorSlotIndex;
  }

  public clearInventoryCursor(): void {
    this.cursorSlotIndex = null;
  }

  public handleCraftingSlotClick(craftIdx: number, rightClick: boolean): void {
    if (this.cursorSlotIndex !== null) {
      this.inventory.moveSlotToCrafting(this.cursorSlotIndex, craftIdx, rightClick ? 1 : undefined);
      if (!this.inventory.slots[this.cursorSlotIndex]) {
        this.cursorSlotIndex = null;
      }
      this.audio.playClick();
      this.emitSnapshot();
      return;
    }

    if (this.inventory.craftingGrid[craftIdx]) {
      this.inventory.returnCraftingSlotToInventory(craftIdx);
      this.audio.playClick();
      this.emitSnapshot();
    }
  }

  public handleCraftOutputClick(craftAll: boolean): void {
    if (this.inventory.craftOutput(craftAll)) {
      this.audio.playClick();
      this.emitSnapshot();
    }
  }

  public requestPointerLock(): void {
    try {
      this.renderer.domElement.requestPointerLock();
    } catch {
      // ignore
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.addEventListener('wheel', this.onWheel, { passive: true });
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.mouseMining = false;
  };

  private onPointerLockChange = (): void => {
    const wasLocked = this.pointerLocked;
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (!this.pointerLocked && this.phase === 'playing') {
      this.mouseMining = false;
      this.keys.clear();
      if (wasLocked) {
        this.phase = 'paused';
      }
    }
    this.emitSnapshot();
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.pointerLocked || this.phase !== 'playing') return;
    const sens = 0.0022 * this.settings.sensitivity;
    this.player.yaw -= e.movementX * sens;
    this.player.pitch = THREE.MathUtils.clamp(
      this.player.pitch - e.movementY * sens,
      -Math.PI * 0.485,
      Math.PI * 0.485
    );
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (!this.pointerLocked) {
      this.requestPointerLock();
      return;
    }

    if (e.button === 0) {
      this.mouseMining = true;
      this.cameraCtrl.triggerSwing();
    } else if (e.button === 2) {
      this.interaction.tryUseOrPlace(
        this.chunks,
        this.player,
        this.inventory,
        this.audio,
        () => this.cameraCtrl.triggerSwing(),
        () => this.openInventory(3)
      );
      this.emitSnapshot();
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseMining = false;
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing') return;
    const delta = e.deltaY > 0 ? 1 : -1;
    this.inventory.selectSlot(this.inventory.selectedSlot + delta);
    this.emitSnapshot();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') {
      if (this.phase === 'playing') {
        this.pauseGame();
      } else if (this.phase === 'inventory') {
        this.inventory.returnAllCraftingToInventory();
        this.resumeGame();
      } else if (this.phase === 'paused') {
        this.resumeGame();
      }
      return;
    }

    if (this.phase === 'inventory' && (e.code === 'KeyE' || e.code === 'Tab')) {
      e.preventDefault();
      this.inventory.returnAllCraftingToInventory();
      this.clearInventoryCursor();
      this.resumeGame();
      return;
    }

    if (this.phase !== 'playing') return;

    this.keys.add(e.code);

    if (e.code === 'Space') {
      this.player.queueJump();
    } else if (e.code === 'KeyE') {
      e.preventDefault();
      this.clearInventoryCursor();
      this.openInventory(2);
    } else if (e.code === 'KeyV' || e.code === 'F5') {
      e.preventDefault();
      this.cameraCtrl.cycleMode();
      this.emitSnapshot();
    } else if (e.code === 'F3') {
      e.preventDefault();
      this.updateSettings({ ...this.settings, showCoords: !this.settings.showCoords });
    } else if (e.code === 'KeyF') {
      // Accessibility trackpad key for right-click place/use
      this.interaction.tryUseOrPlace(
        this.chunks,
        this.player,
        this.inventory,
        this.audio,
        () => this.cameraCtrl.triggerSwing(),
        () => this.openInventory(3)
      );
      this.emitSnapshot();
    } else if (e.code.startsWith('Digit')) {
      const n = Number(e.code.replace('Digit', ''));
      if (n >= 1 && n <= 9) {
        this.selectHotbarSlot(n - 1);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private updateSkyAndFog(): void {
    // timeOfDay: 0.0 = dawn, 0.25 = noon, 0.5 = sunset, 0.75 = midnight
    const sunAngle = this.timeOfDay * Math.PI * 2;
    const sunHeight = Math.sin(sunAngle); // 1 at noon, -1 at midnight

    this.skyPivot.position.set(this.player.x, this.player.y, this.player.z);
    this.skyPivot.rotation.x = sunAngle - Math.PI * 0.5;

    // Directional light follows sun (or pale moonlight at night)
    const dirSign = sunHeight >= -0.05 ? 1 : -1;
    const elev = Math.max(0.18, Math.abs(sunHeight));
    const cosA = Math.cos(sunAngle);
    this.sunLight.position.set(
      this.player.x + 28 * dirSign,
      this.player.y + elev * 68,
      this.player.z + cosA * 48 * dirSign
    );
    this.sunLight.target.position.set(this.player.x, this.player.y, this.player.z);

    if (sunHeight > 0.15) {
      const t = Math.min(1, (sunHeight - 0.15) / 0.35);
      SCRATCH_SKY.copy(SUNSET_COLOR_SKY).lerp(DAY_COLOR_SKY, t);
      this.sunLight.color.setHex(0xfff4d6);
      this.sunLight.intensity = 0.85 + t * 0.55;
      this.hemiLight.intensity = 0.55 + t * 0.22;
    } else if (sunHeight > -0.15) {
      const t = (sunHeight + 0.15) / 0.3;
      SCRATCH_SKY.copy(NIGHT_COLOR_SKY).lerp(SUNSET_COLOR_SKY, t);
      this.sunLight.color.setHex(0xffae66);
      this.sunLight.intensity = 0.3 + t * 0.55;
      this.hemiLight.intensity = 0.25 + t * 0.3;
    } else {
      SCRATCH_SKY.copy(NIGHT_COLOR_SKY);
      this.sunLight.color.setHex(0x88a8e6);
      this.sunLight.intensity = 0.32;
      this.hemiLight.intensity = 0.24;
    }

    // Underwater fog override
    if (this.player.isUnderwater && this.phase !== 'title') {
      SCRATCH_SKY.setHex(0x1f4b9c);
    }

    this.scene.background = SCRATCH_SKY.clone();
    const fogFar = this.player.isUnderwater ? 26 : this.settings.renderDistance * 16 * 0.96;
    const fogNear = this.player.isUnderwater ? 2 : fogFar * 0.52;
    this.scene.fog = new THREE.Fog(SCRATCH_SKY.getHex(), fogNear, fogFar);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    // Update animated atlas tiles (e.g. shimmering water & custom animated strips)
    this.textureManager.updateAnimations(dt);

    // Slow clouds drift
    this.cloudGroup.position.x = this.player.x + Math.sin(now * 0.00003) * 15;
    this.cloudGroup.position.z = this.player.z + ((now * 0.0006) % 120) - 60;

    if (this.phase === 'title') {
      this.titlePanAngle += dt * 0.09;
      const radius = 14;
      const cx = this.player.x + Math.cos(this.titlePanAngle) * radius;
      const cz = this.player.z + Math.sin(this.titlePanAngle) * radius;
      const cy = this.player.y + 7.5;
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(this.player.x, this.player.y + 1, this.player.z);
      this.cameraCtrl.fpHandGroup.visible = false;
      this.cameraCtrl.playerRig.visible = false;
      this.interaction.group.visible = false;
      this.chunks.updateAround(this.player.x, this.player.z, Math.min(5, this.settings.renderDistance), 2);
      this.updateSkyAndFog();
    } else if (this.phase === 'playing') {
      this.interaction.group.visible = true;

      // Full day-night cycle (~12 minutes real time per full day)
      this.timeOfDay += dt / 720;
      if (this.timeOfDay >= 1) {
        this.timeOfDay -= 1;
        this.dayCount += 1;
      }

      const forward =
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
      const strafe =
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
      const jumpHeld = this.keys.has('Space');
      const sprintHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

      this.player.update(dt, this.chunks, this.audio, { forward, strafe, jumpHeld, sprintHeld });
      if (this.player.health <= 0) {
        this.phase = 'dead';
        this.mouseMining = false;
        this.keys.clear();
        if (document.pointerLockElement) document.exitPointerLock();
        this.emitSnapshot();
      }

      const held = this.inventory.getSelectedItem();
      this.cameraCtrl.setHeldItem(held ? held.id : BlockId.AIR);
      this.cameraCtrl.update(dt, this.camera, this.player, this.chunks);

      this.chunks.updateAround(this.player.x, this.player.z, this.settings.renderDistance, 3);
      this.interaction.update(
        dt,
        this.camera,
        this.chunks,
        this.player,
        this.inventory,
        this.audio,
        this.mouseMining && this.pointerLocked,
        () => this.cameraCtrl.triggerSwing()
      );
      this.updateSkyAndFog();

      this.autosaveAccum += dt;
      if (this.autosaveAccum >= 30) {
        this.autosaveAccum = 0;
        this.saveNow();
      }

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.08) {
        this.hudEmitAccum = 0;
        this.emitSnapshot();
      }
    } else {
      // Inventory / Paused / Dead: keep rendering stable background
      this.cameraCtrl.update(0, this.camera, this.player, this.chunks);
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    this.lastTime = performance.now();
    this.frameId = requestAnimationFrame(this.tick);
  }

  public getItemIcon(id: BlockId): string {
    return this.textureManager.getItemIcon(id);
  }

  public getTexturePreviewUrl(key: string): string {
    return this.textureManager.getTexturePreviewUrl(key);
  }

  public getMissingTextureUrl(): string {
    return this.textureManager.getMissingDataUrl();
  }

  public getTextureDescriptors(): TextureAssetDescriptor[] {
    return this.textureManager.getRegisteredTextureDescriptors();
  }

  public async importTexturePackFiles(files: FileList): Promise<TextureImportReport> {
    const report = await this.textureManager.importTextureFiles(files);
    this.emitSnapshot();
    return report;
  }

  public async importSingleTexture(key: string, file: File): Promise<boolean> {
    const ok = await this.textureManager.importTextureForKey(key, file);
    if (ok) this.emitSnapshot();
    return ok;
  }

  public resetTexturePack(): void {
    this.textureManager.resetToDefaultPack();
    this.emitSnapshot();
  }

  private getFacingLabel(): string {
    const deg = (((-this.player.yaw * 180) / Math.PI) % 360 + 360) % 360;
    if (deg >= 315 || deg < 45) return 'North (-Z)';
    if (deg >= 45 && deg < 135) return 'East (+X)';
    if (deg >= 135 && deg < 225) return 'South (+Z)';
    return 'West (-X)';
  }

  private emitSnapshot(): void {
    const hit = this.interaction.currentHit;
    const col = this.chunks.generator.getColumnInfo(Math.floor(this.player.x), Math.floor(this.player.z));
    this.onSnapshot({
      phase: this.phase,
      health: this.player.health,
      hunger: this.player.hunger,
      xpProgress: this.player.xpProgress,
      xpLevel: this.player.xpLevel,
      hotbar: this.inventory.getHotbar(),
      selectedSlot: this.inventory.selectedSlot,
      inventory: this.inventory.slots.slice(),
      craftingGrid: this.inventory.craftingGrid.slice(),
      craftingOutput: this.inventory.getCraftingOutput(),
      craftingSize: this.inventory.craftingSize,
      playerPos: {
        x: Math.floor(this.player.x),
        y: Math.floor(this.player.y),
        z: Math.floor(this.player.z),
      },
      facingLabel: this.getFacingLabel(),
      biomeLabel: col.biome,
      timeOfDay: this.timeOfDay,
      dayCount: this.dayCount,
      isUnderwater: this.player.isUnderwater,
      cameraMode: this.cameraCtrl.mode,
      targetBlock: hit
        ? { name: BlockRegistry.get(hit.blockId).name, x: hit.x, y: hit.y, z: hit.z }
        : null,
      breakProgress: this.interaction.breakProgress,
      loadedChunks: this.chunks.getLoadedChunkCount(),
      pointerLocked: this.pointerLocked,
      lastSavedAt: this.lastSavedAt,
      activePackName: this.textureManager.activePackName,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.renderer.domElement.removeEventListener('wheel', this.onWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);

    this.chunks.dispose();
    this.cameraCtrl.dispose();
    this.interaction.dispose();
    this.textureManager.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
