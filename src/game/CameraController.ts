import * as THREE from 'three';
import { BlockRegistry } from './BlockRegistry';
import { ChunkManager } from './ChunkManager';
import { PLAYER_EYE_HEIGHT, PlayerController } from './PlayerController';
import { TextureManager } from './TextureManager';
import { BlockId, BlockFaceTextures, CameraMode } from './types';

export class CameraController {
  public mode: CameraMode = CameraMode.FIRST_PERSON;
  public readonly playerRig = new THREE.Group();
  public readonly fpHandGroup = new THREE.Group();

  private readonly headGroup = new THREE.Group();
  private readonly rightArmGroup = new THREE.Group();
  private readonly leftArmGroup = new THREE.Group();
  private readonly rightLegGroup = new THREE.Group();
  private readonly leftLegGroup = new THREE.Group();

  private readonly fpArmMesh: THREE.Mesh;
  private readonly fpHeldBlockMesh: THREE.Mesh;
  private readonly tpHeldBlockMesh: THREE.Mesh;
  private readonly blockGeo = new THREE.BoxGeometry(1, 1, 1);

  private swingTimer = 0;
  private currentHeldId: BlockId = BlockId.AIR;
  private readonly atlasMat: THREE.MeshStandardMaterial;
  private readonly textureManager: TextureManager;

  constructor(textureManager: TextureManager) {
    this.textureManager = textureManager;
    this.atlasMat = new THREE.MeshStandardMaterial({
      map: textureManager.atlasTexture,
      roughness: 0.85,
      metalness: 0.05,
    });

    // Build Composite 3rd-Person Player Character (9 distinct parts)
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc6906b, roughness: 0.88, metalness: 0.02 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.92, metalness: 0.02 });
    const eyeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.5 });
    const eyePupilMat = new THREE.MeshStandardMaterial({ color: 0x2a5c8a, roughness: 0.4 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0x2692a6, roughness: 0.75, metalness: 0.05 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x2e4170, roughness: 0.85, metalness: 0.02 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x45454a, roughness: 0.6, metalness: 0.15 });

    // Torso (pivot at hip y = 0.72)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.72, 0.26), shirtMat);
    torso.position.set(0, 1.08, 0);
    torso.castShadow = true;
    this.playerRig.add(torso);

    // Head group (pivot at neck y = 1.44)
    this.headGroup.position.set(0, 1.44, 0);
    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), skinMat);
    headMesh.position.set(0, 0.23, 0);
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    const hairCap = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.14, 0.49), hairMat);
    hairCap.position.set(0, 0.41, 0);
    this.headGroup.add(hairCap);

    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.28, 0.12), hairMat);
    hairBack.position.set(0, 0.28, 0.2);
    this.headGroup.add(hairBack);

    const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.02), eyePupilMat);
    leftEye.position.set(-0.1, 0.24, -0.235);
    const rightEye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.02), eyePupilMat);
    rightEye.position.set(0.1, 0.24, -0.235);
    const leftEyeW = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.015), eyeWhiteMat);
    leftEyeW.position.set(-0.11, 0.24, -0.232);
    const rightEyeW = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.015), eyeWhiteMat);
    rightEyeW.position.set(0.11, 0.24, -0.232);
    this.headGroup.add(leftEye, rightEye, leftEyeW, rightEyeW);
    this.playerRig.add(this.headGroup);

    // Arms (pivot at shoulder y = 1.4)
    this.rightArmGroup.position.set(0.37, 1.4, 0);
    const rightSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.22), shirtMat);
    rightSleeve.position.set(0, -0.13, 0);
    const rightForearm = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.46, 0.21), skinMat);
    rightForearm.position.set(0, -0.46, 0);
    rightForearm.castShadow = true;
    this.rightArmGroup.add(rightSleeve, rightForearm);

    this.tpHeldBlockMesh = new THREE.Mesh(this.blockGeo.clone(), this.atlasMat);
    this.tpHeldBlockMesh.scale.setScalar(0.24);
    this.tpHeldBlockMesh.position.set(0, -0.62, -0.16);
    this.tpHeldBlockMesh.visible = false;
    this.rightArmGroup.add(this.tpHeldBlockMesh);
    this.playerRig.add(this.rightArmGroup);

    this.leftArmGroup.position.set(-0.37, 1.4, 0);
    const leftSleeve = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.22), shirtMat);
    leftSleeve.position.set(0, -0.13, 0);
    const leftForearm = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.46, 0.21), skinMat);
    leftForearm.position.set(0, -0.46, 0);
    leftForearm.castShadow = true;
    this.leftArmGroup.add(leftSleeve, leftForearm);
    this.playerRig.add(this.leftArmGroup);

    // Legs (pivot at hip y = 0.72)
    this.rightLegGroup.position.set(0.13, 0.72, 0);
    const rLeg = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.56, 0.23), pantsMat);
    rLeg.position.set(0, -0.28, 0);
    const rBoot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.25), bootMat);
    rBoot.position.set(0, -0.64, -0.01);
    rLeg.castShadow = true;
    this.rightLegGroup.add(rLeg, rBoot);
    this.playerRig.add(this.rightLegGroup);

    this.leftLegGroup.position.set(-0.13, 0.72, 0);
    const lLeg = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.56, 0.23), pantsMat);
    lLeg.position.set(0, -0.28, 0);
    const lBoot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.25), bootMat);
    lBoot.position.set(0, -0.64, -0.01);
    lLeg.castShadow = true;
    this.leftLegGroup.add(lLeg, lBoot);
    this.playerRig.add(this.leftLegGroup);

    // Build First-Person Hand + Held Block attached to camera space
    this.fpArmMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.18, 0.55),
      new THREE.MeshStandardMaterial({ color: 0xc6906b, roughness: 0.85, metalness: 0.02 })
    );
    this.fpArmMesh.position.set(0.36, -0.34, -0.48);
    this.fpArmMesh.rotation.set(0.26, -0.28, 0.12);
    this.fpHandGroup.add(this.fpArmMesh);

    this.fpHeldBlockMesh = new THREE.Mesh(this.blockGeo.clone(), this.atlasMat);
    this.fpHeldBlockMesh.scale.setScalar(0.24);
    this.fpHeldBlockMesh.position.set(0.36, -0.26, -0.56);
    this.fpHeldBlockMesh.rotation.set(0.15, Math.PI * 0.28, 0.08);
    this.fpHeldBlockMesh.visible = false;
    this.fpHandGroup.add(this.fpHeldBlockMesh);
  }

  public cycleMode(): CameraMode {
    this.mode = ((this.mode + 1) % 3) as CameraMode;
    return this.mode;
  }

  public triggerSwing(): void {
    this.swingTimer = 0.24;
  }

  public setHeldItem(id: BlockId): void {
    if (id === this.currentHeldId) return;
    this.currentHeldId = id;
    const def = BlockRegistry.get(id);

    if (id !== BlockId.AIR && def.isBlock && def.faceTextures) {
      this.applyBlockTileUVs(this.fpHeldBlockMesh.geometry as THREE.BufferGeometry, def.faceTextures);
      this.applyBlockTileUVs(this.tpHeldBlockMesh.geometry as THREE.BufferGeometry, def.faceTextures);
      this.fpHeldBlockMesh.visible = true;
      this.tpHeldBlockMesh.visible = true;
      this.fpArmMesh.visible = false;
    } else if (id !== BlockId.AIR && !def.isBlock) {
      // Tool/item held: show arm + tinted tool bar proxy
      this.fpHeldBlockMesh.visible = false;
      this.tpHeldBlockMesh.visible = false;
      this.fpArmMesh.visible = true;
    } else {
      this.fpHeldBlockMesh.visible = false;
      this.tpHeldBlockMesh.visible = false;
      this.fpArmMesh.visible = true;
    }
  }

  private applyBlockTileUVs(
    geo: THREE.BufferGeometry,
    faces: BlockFaceTextures
  ): void {
    const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
    const faceOrder: (keyof BlockFaceTextures)[] = [
      'east', // +x
      'west', // -x
      'top', // +y
      'bottom', // -y
      'south', // +z
      'north', // -z
    ];
    for (let f = 0; f < 6; f++) {
      const { u0, v0, u1, v1 } = this.textureManager.getTileUVBoundsByKey(faces[faceOrder[f]]);
      const base = f * 4;
      uvAttr.setXY(base + 0, u0, v1);
      uvAttr.setXY(base + 1, u1, v1);
      uvAttr.setXY(base + 2, u0, v0);
      uvAttr.setXY(base + 3, u1, v0);
    }
    uvAttr.needsUpdate = true;
  }

  public update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    player: PlayerController,
    chunks: ChunkManager
  ): void {
    this.swingTimer = Math.max(0, this.swingTimer - dt);
    const swingFrac = this.swingTimer > 0 ? Math.sin((1 - this.swingTimer / 0.24) * Math.PI) : 0;

    // Position 3rd-person player rig
    this.playerRig.position.set(player.x, player.y, player.z);
    this.playerRig.rotation.y = player.yaw;
    this.headGroup.rotation.x = player.pitch;

    const limbSwing = Math.sin(player.walkPhase) * Math.min(1, player.walkSpeedNorm) * 0.68;
    this.leftLegGroup.rotation.x = limbSwing;
    this.rightLegGroup.rotation.x = -limbSwing;
    this.leftArmGroup.rotation.x = -limbSwing * 0.85;
    this.rightArmGroup.rotation.x = limbSwing * 0.85 - swingFrac * 1.35;

    const eyeX = player.x;
    const eyeY = player.y + PLAYER_EYE_HEIGHT;
    const eyeZ = player.z;

    if (this.mode === CameraMode.FIRST_PERSON) {
      this.playerRig.visible = false;
      this.fpHandGroup.visible = true;

      const bobX = Math.cos(player.walkPhase * 0.5) * 0.028 * player.walkSpeedNorm;
      const bobY = Math.abs(Math.sin(player.walkPhase)) * 0.045 * player.walkSpeedNorm;

      camera.position.set(eyeX, eyeY + bobY * 0.65, eyeZ);
      camera.rotation.order = 'YXZ';
      camera.rotation.y = player.yaw;
      camera.rotation.x = player.pitch;
      camera.rotation.z = 0;

      // Sync first-person hand group directly in camera local space
      this.fpHandGroup.position.set(bobX, -bobY * 0.6 - swingFrac * 0.1, -swingFrac * 0.14);
      this.fpHandGroup.rotation.set(-swingFrac * 0.55, swingFrac * 0.25, 0);
    } else {
      this.playerRig.visible = true;
      this.fpHandGroup.visible = false;

      const dirSign = this.mode === CameraMode.THIRD_PERSON_BACK ? 1 : -1;
      const cosP = Math.cos(player.pitch);
      const sinP = Math.sin(player.pitch);
      const lookDirX = -Math.sin(player.yaw) * cosP;
      const lookDirY = sinP;
      const lookDirZ = -Math.cos(player.yaw) * cosP;

      const maxDist = 4.2;
      let actualDist = maxDist;
      // Ray-march camera boom to avoid clipping inside blocks
      for (let d = 0.4; d <= maxDist; d += 0.2) {
        const cx = eyeX + lookDirX * d * dirSign;
        const cy = eyeY + 0.15 - lookDirY * d * dirSign;
        const cz = eyeZ + lookDirZ * d * dirSign;
        if (BlockRegistry.isSolid(chunks.getBlock(Math.floor(cx), Math.floor(cy), Math.floor(cz)))) {
          actualDist = Math.max(0.6, d - 0.25);
          break;
        }
      }

      camera.position.set(
        eyeX + lookDirX * actualDist * dirSign,
        eyeY + 0.15 - lookDirY * actualDist * dirSign,
        eyeZ + lookDirZ * actualDist * dirSign
      );
      camera.lookAt(eyeX, eyeY - 0.1, eyeZ);
    }
  }

  public dispose(): void {
    this.blockGeo.dispose();
    this.fpHeldBlockMesh.geometry.dispose();
    this.tpHeldBlockMesh.geometry.dispose();
    this.atlasMat.dispose();
  }
}
