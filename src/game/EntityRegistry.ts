import * as THREE from 'three';
import { BlockId, EntityDefinition } from './types';

const ENTITY_DEFS: EntityDefinition[] = [
  {
    id: 'silentcraft:player',
    name: 'Survivor (Player)',
    category: 'player',
    maxHealth: 20,
    moveSpeed: 4.5,
    hitbox: { width: 0.6, height: 1.8 },
    modelId: 'model/biped_player',
    textureKey: 'entity/player_steve',
    assetFile: 'assets/textures/entity/player_steve.png',
    animations: {
      idle: 'biped.idle',
      walk: 'biped.walk_swing',
      attack: 'biped.arm_swing',
    },
    aiBehavior: 'player_controlled',
    drops: [],
  },
  {
    id: 'silentcraft:sheep',
    name: 'Meadow Sheep',
    category: 'passive',
    maxHealth: 8,
    moveSpeed: 2.1,
    hitbox: { width: 0.9, height: 1.3 },
    modelId: 'model/quadruped_sheep',
    textureKey: 'entity/sheep',
    assetFile: 'assets/textures/entity/sheep.png',
    animations: {
      idle: 'quadruped.graze',
      walk: 'quadruped.trot',
    },
    aiBehavior: 'wander_graze',
    drops: [{ itemId: BlockId.APPLE, min: 0, max: 1 }],
  },
  {
    id: 'silentcraft:stalker',
    name: 'Hollow Stalker',
    category: 'hostile',
    maxHealth: 20,
    moveSpeed: 3.1,
    hitbox: { width: 0.6, height: 1.9 },
    modelId: 'model/biped_hostile',
    textureKey: 'entity/stalker',
    assetFile: 'assets/textures/entity/stalker.png',
    animations: {
      idle: 'biped.arms_raised',
      walk: 'biped.shamble',
      attack: 'biped.lunge',
    },
    aiBehavior: 'melee_chase',
    drops: [{ itemId: BlockId.COAL, min: 0, max: 2 }],
  },
];

export class EntityRegistry {
  static getAll(): EntityDefinition[] {
    return ENTITY_DEFS;
  }

  static get(id: string): EntityDefinition | undefined {
    return ENTITY_DEFS.find((e) => e.id === id);
  }

  // Builds a composite multi-part 3D model for Asset Gallery & upcoming entity spawner
  static buildPreviewModel(id: string): THREE.Group {
    const group = new THREE.Group();

    if (id === 'silentcraft:sheep') {
      const woolMat = new THREE.MeshStandardMaterial({ color: 0xf1f0eb, roughness: 0.95 });
      const faceMat = new THREE.MeshStandardMaterial({ color: 0xe2c3ab, roughness: 0.85 });
      const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e1e1e, roughness: 0.4 });
      const hoofMat = new THREE.MeshStandardMaterial({ color: 0x4b4642, roughness: 0.7 });

      const body = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.56, 1.02), woolMat);
      body.position.set(0, 0.74, 0);
      group.add(body);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.44), faceMat);
      head.position.set(0, 0.94, -0.64);
      const woolCrown = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.42), woolMat);
      woolCrown.position.set(0, 1.12, -0.6);
      const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.02), eyeMat);
      eyeL.position.set(-0.12, 0.98, -0.865);
      const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.02), eyeMat);
      eyeR.position.set(0.12, 0.98, -0.865);
      group.add(head, woolCrown, eyeL, eyeR);

      const legCoords = [
        [-0.22, -0.34],
        [0.22, -0.34],
        [-0.22, 0.34],
        [0.22, 0.34],
      ];
      for (const [lx, lz] of legCoords) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.42, 0.2), faceMat);
        leg.position.set(lx, 0.31, lz);
        const hoof = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.12, 0.21), hoofMat);
        hoof.position.set(lx, 0.06, lz);
        group.add(leg, hoof);
      }
      return group;
    }

    const isHostile = id === 'silentcraft:stalker';
    const skinMat = new THREE.MeshStandardMaterial({
      color: isHostile ? 0x567d46 : 0xc6906b,
      roughness: 0.88,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: isHostile ? 0x2d4724 : 0x3b2618,
      roughness: 0.92,
    });
    const shirtMat = new THREE.MeshStandardMaterial({
      color: isHostile ? 0x30586b : 0x2692a6,
      roughness: 0.78,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: isHostile ? 0x3b3561 : 0x2e4170,
      roughness: 0.85,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: isHostile ? 0x161616 : 0x2a5c8a,
      roughness: 0.4,
    });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.72, 0.26), shirtMat);
    torso.position.set(0, 1.08, 0);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), skinMat);
    head.position.set(0, 1.67, 0);
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.14, 0.49), hairMat);
    hair.position.set(0, 1.85, 0);
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.02), eyeMat);
    eyeL.position.set(-0.1, 1.68, -0.235);
    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.02), eyeMat);
    eyeR.position.set(0.1, 1.68, -0.235);

    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.7, 0.21), skinMat);
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.7, 0.21), skinMat);
    if (isHostile) {
      armL.rotation.x = Math.PI * 0.46;
      armR.rotation.x = Math.PI * 0.46;
      armL.position.set(-0.37, 1.32, -0.26);
      armR.position.set(0.37, 1.32, -0.26);
    } else {
      armL.position.set(-0.37, 1.06, 0);
      armR.position.set(0.37, 1.06, 0);
    }

    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.72, 0.23), pantsMat);
    legL.position.set(-0.13, 0.36, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.72, 0.23), pantsMat);
    legR.position.set(0.13, 0.36, 0);

    group.add(torso, head, hair, eyeL, eyeR, armL, armR, legL, legR);
    return group;
  }
}
