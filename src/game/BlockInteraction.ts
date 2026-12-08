import * as THREE from 'three';
import { AudioEngine } from './AudioEngine';
import { BlockRegistry } from './BlockRegistry';
import { ChunkManager } from './ChunkManager';
import { InventorySystem } from './InventorySystem';
import { ItemRegistry } from './ItemRegistry';
import { PlayerController } from './PlayerController';
import { evaluateToolEffectiveness } from './systems/ArchitectureContracts';
import { TextureManager } from './TextureManager';
import { BlockId, RaycastHit } from './types';

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

const MAX_PARTICLES = 64;
const REACH_DISTANCE = 5.4;

export class BlockInteraction {
  public readonly group = new THREE.Group();
  public currentHit: RaycastHit | null = null;
  public breakProgress = 0;

  private readonly outlineMesh: THREE.LineSegments;
  private readonly crackMesh: THREE.Mesh;
  private readonly crackMaterials: THREE.MeshBasicMaterial[];
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly particles: Particle[] = [];
  private readonly dummy = new THREE.Object3D();

  private breakingKey = '';
  private breakElapsed = 0;
  private mineSoundTimer = 0;

  constructor(textureManager: TextureManager) {
    // Crisp black wireframe target outline slightly inflated to prevent z-fighting
    const boxGeo = new THREE.BoxGeometry(1.006, 1.006, 1.006);
    const edges = new THREE.EdgesGeometry(boxGeo);
    boxGeo.dispose();
    this.outlineMesh = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.78 })
    );
    this.outlineMesh.visible = false;
    this.group.add(this.outlineMesh);

    // Progressive crack overlay
    this.crackMaterials = textureManager.crackTextures.map(
      (tex) =>
        new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
    );
    this.crackMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.003, 1.003, 1.003),
      this.crackMaterials[0]
    );
    this.crackMesh.visible = false;
    this.group.add(this.crackMesh);

    // Pooled block break particle burst
    const pGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
    const pMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.0 });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.dummy.matrix);
      this.particleMesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.particleMesh);
  }

  // Fast Amanatides & Woo 3D DDA voxel traversal
  public raycast(camera: THREE.Camera, chunks: ChunkManager): RaycastHit | null {
    const origin = camera.position;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();

    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);

    const stepX = dir.x >= 0 ? 1 : -1;
    const stepY = dir.y >= 0 ? 1 : -1;
    const stepZ = dir.z >= 0 ? 1 : -1;

    const tDeltaX = Math.abs(dir.x) < 1e-8 ? 1e8 : Math.abs(1 / dir.x);
    const tDeltaY = Math.abs(dir.y) < 1e-8 ? 1e8 : Math.abs(1 / dir.y);
    const tDeltaZ = Math.abs(dir.z) < 1e-8 ? 1e8 : Math.abs(1 / dir.z);

    let tMaxX =
      dir.x >= 0 ? (x + 1 - origin.x) * tDeltaX : (origin.x - x) * tDeltaX;
    let tMaxY =
      dir.y >= 0 ? (y + 1 - origin.y) * tDeltaY : (origin.y - y) * tDeltaY;
    let tMaxZ =
      dir.z >= 0 ? (z + 1 - origin.z) * tDeltaZ : (origin.z - z) * tDeltaZ;

    let nx = 0;
    let ny = 0;
    let nz = 0;
    let dist = 0;

    while (dist <= REACH_DISTANCE) {
      const id = chunks.getBlock(x, y, z);
      if (id !== BlockId.AIR && !BlockRegistry.isLiquid(id)) {
        return { x, y, z, nx, ny, nz, blockId: id, distance: dist };
      }

      if (tMaxX < tMaxY) {
        if (tMaxX < tMaxZ) {
          dist = tMaxX;
          x += stepX;
          tMaxX += tDeltaX;
          nx = -stepX;
          ny = 0;
          nz = 0;
        } else {
          dist = tMaxZ;
          z += stepZ;
          tMaxZ += tDeltaZ;
          nx = 0;
          ny = 0;
          nz = -stepZ;
        }
      } else {
        if (tMaxY < tMaxZ) {
          dist = tMaxY;
          y += stepY;
          tMaxY += tDeltaY;
          nx = 0;
          ny = -stepY;
          nz = 0;
        } else {
          dist = tMaxZ;
          z += stepZ;
          tMaxZ += tDeltaZ;
          nx = 0;
          ny = 0;
          nz = -stepZ;
        }
      }
    }

    return null;
  }

  private spawnBreakParticles(wx: number, wy: number, wz: number, id: BlockId): void {
    const colorMap: Partial<Record<BlockId, number>> = {
      [BlockId.GRASS]: 0x5ea438,
      [BlockId.DIRT]: 0x7c5536,
      [BlockId.STONE]: 0x828282,
      [BlockId.COBBLESTONE]: 0x7a7a7a,
      [BlockId.SAND]: 0xdfd19e,
      [BlockId.OAK_LOG]: 0x614628,
      [BlockId.BIRCH_LOG]: 0xe5e3dc,
      [BlockId.OAK_LEAVES]: 0x387b22,
      [BlockId.BIRCH_LEAVES]: 0x559c36,
      [BlockId.OAK_PLANKS]: 0xb38855,
      [BlockId.SNOW_GRASS]: 0xeef6fb,
    };
    const baseHex = colorMap[id] ?? 0x999999;

    for (let i = 0; i < 12; i++) {
      if (this.particles.length >= MAX_PARTICLES) {
        this.particles.shift();
      }
      const c = new THREE.Color(baseHex).offsetHSL(0, 0, (Math.random() - 0.5) * 0.14);
      this.particles.push({
        x: wx + 0.2 + Math.random() * 0.6,
        y: wy + 0.2 + Math.random() * 0.6,
        z: wz + 0.2 + Math.random() * 0.6,
        vx: (Math.random() - 0.5) * 3.4,
        vy: 1.4 + Math.random() * 2.8,
        vz: (Math.random() - 0.5) * 3.4,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.22,
        color: c,
      });
    }
  }

  public update(
    dt: number,
    camera: THREE.Camera,
    chunks: ChunkManager,
    player: PlayerController,
    inventory: InventorySystem,
    audio: AudioEngine,
    isMining: boolean,
    onSwing: () => void
  ): void {
    // 1. Update raycast target
    const hit = this.raycast(camera, chunks);
    this.currentHit = hit;

    if (hit) {
      this.outlineMesh.visible = true;
      this.outlineMesh.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    } else {
      this.outlineMesh.visible = false;
    }

    // 2. Progressive breaking
    if (isMining && hit) {
      const def = BlockRegistry.get(hit.blockId);
      if (def.hardness < 0) {
        this.resetBreaking();
      } else {
        const key = `${hit.x},${hit.y},${hit.z}`;
        if (key !== this.breakingKey) {
          this.breakingKey = key;
          this.breakElapsed = 0;
          this.mineSoundTimer = 0;
        }

        // Apply tool effectiveness from ItemRegistry & BlockRegistry
        const held = inventory.getSelectedItem();
        const effectiveness = evaluateToolEffectiveness(held ? held.id : null, hit.blockId);

        const totalTime = Math.max(0.12, def.hardness / effectiveness.speedMultiplier);
        this.breakElapsed += dt;
        this.breakProgress = Math.min(1, this.breakElapsed / totalTime);

        this.mineSoundTimer += dt;
        if (this.mineSoundTimer >= 0.22) {
          this.mineSoundTimer = 0;
          audio.playMineTick(def.soundMaterial);
          onSwing();
        }

        const stage = Math.min(9, Math.floor(this.breakProgress * 10));
        this.crackMesh.visible = true;
        this.crackMesh.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
        this.crackMesh.material = this.crackMaterials[stage];

        if (this.breakElapsed >= totalTime) {
          chunks.setBlock(hit.x, hit.y, hit.z, BlockId.AIR);
          audio.playBreak(def.soundMaterial);
          this.spawnBreakParticles(hit.x, hit.y, hit.z, hit.blockId);

          if (effectiveness.canHarvestDrops) {
            for (const drop of def.drops) {
              if (drop.chance === undefined || Math.random() < drop.chance) {
                inventory.addItem(drop.itemId, drop.count);
              }
            }
          }
          if (effectiveness.durabilityCost > 0) {
            inventory.damageSelectedTool(effectiveness.durabilityCost);
          }

          player.xpProgress += 0.14;
          if (player.xpProgress >= 1) {
            player.xpProgress -= 1;
            player.xpLevel += 1;
          }
          onSwing();
          this.resetBreaking();
        }
      }
    } else {
      this.resetBreaking();
    }

    // 3. Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (i < this.particles.length) {
        const p = this.particles[i];
        const s = 1 - p.life / p.maxLife;
        this.dummy.position.set(p.x, p.y, p.z);
        this.dummy.scale.setScalar(Math.max(0.01, s));
        this.dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, this.dummy.matrix);
        this.particleMesh.setColorAt(i, p.color);
      } else {
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, this.dummy.matrix);
      }
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  public tryUseOrPlace(
    chunks: ChunkManager,
    player: PlayerController,
    inventory: InventorySystem,
    audio: AudioEngine,
    onSwing: () => void,
    onOpenCrafting: () => void
  ): void {
    const held = inventory.getSelectedItem();

    // If looking at a Crafting Table, open crafting interface
    if (this.currentHit && this.currentHit.blockId === BlockId.CRAFTING_TABLE) {
      onOpenCrafting();
      return;
    }

    // Eat food if holding edible item
    if (held) {
      const itemDef = ItemRegistry.get(held.id);
      if (itemDef?.food && player.eatFood(itemDef.food.hungerRestore, audio)) {
        inventory.consumeSelected(1);
        onSwing();
        return;
      }
    }

    if (!this.currentHit || !held) return;
    const heldItem = ItemRegistry.get(held.id);
    const placeId = heldItem?.placeBlockId;
    if (!placeId) return;
    const heldDef = BlockRegistry.get(placeId);
    if (!heldDef.isBlock) return;

    const px = this.currentHit.x + this.currentHit.nx;
    const py = this.currentHit.y + this.currentHit.ny;
    const pz = this.currentHit.z + this.currentHit.nz;

    const existing = chunks.getBlock(px, py, pz);
    if (existing !== BlockId.AIR && !BlockRegistry.isLiquid(existing)) return;

    // Prevent placing block overlapping player AABB
    const bounds = player.getAabbBounds();
    const overlapsPlayer =
      px + 1 > bounds.minX &&
      px < bounds.maxX &&
      py + 1 > bounds.minY &&
      py < bounds.maxY &&
      pz + 1 > bounds.minZ &&
      pz < bounds.maxZ;
    if (overlapsPlayer) return;

    chunks.setBlock(px, py, pz, held.id);
    inventory.consumeSelected(1);
    audio.playPlace(heldDef.soundMaterial);
    onSwing();
  }

  private resetBreaking(): void {
    this.breakingKey = '';
    this.breakElapsed = 0;
    this.breakProgress = 0;
    this.crackMesh.visible = false;
  }

  public dispose(): void {
    this.outlineMesh.geometry.dispose();
    (this.outlineMesh.material as THREE.Material).dispose();
    this.crackMesh.geometry.dispose();
    this.crackMaterials.forEach((m) => m.dispose());
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
  }
}
