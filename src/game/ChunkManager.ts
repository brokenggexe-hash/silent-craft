import * as THREE from 'three';
import { BlockRegistry } from './BlockRegistry';
import { TextureManager } from './TextureManager';
import { BlockFaceTextures, BlockId } from './types';
import { CHUNK_HEIGHT, CHUNK_SIZE, WorldGenerator } from './WorldGenerator';

interface ChunkEntry {
  cx: number;
  cz: number;
  key: string;
  blocks: Uint8Array;
  opaqueMesh: THREE.Mesh | null;
  waterMesh: THREE.Mesh | null;
  dirty: boolean;
}

interface FaceDef {
  dir: [number, number, number];
  corners: [number, number, number][];
  shade: number;
  faceKey: keyof BlockFaceTextures;
}

// Counter-clockwise winding looking at each face from outside
const FACES: FaceDef[] = [
  {
    // +Y Top
    dir: [0, 1, 0],
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
    shade: 1.0,
    faceKey: 'top',
  },
  {
    // -Y Bottom
    dir: [0, -1, 0],
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
    shade: 0.58,
    faceKey: 'bottom',
  },
  {
    // +X East
    dir: [1, 0, 0],
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
    shade: 0.78,
    faceKey: 'east',
  },
  {
    // -X West
    dir: [-1, 0, 0],
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    shade: 0.78,
    faceKey: 'west',
  },
  {
    // +Z South
    dir: [0, 0, 1],
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
    shade: 0.88,
    faceKey: 'south',
  },
  {
    // -Z North
    dir: [0, 0, -1],
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
    shade: 0.88,
    faceKey: 'north',
  },
];

// Corner UVs matching [bl, br, tr, tl]
const FACE_UV_INDEX: [number, number][] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

export class ChunkManager {
  public readonly worldGroup = new THREE.Group();
  public readonly generator: WorldGenerator;
  private readonly chunks = new Map<string, ChunkEntry>();
  private readonly modifiedBlocks = new Map<string, BlockId>();
  private readonly opaqueMaterial: THREE.MeshStandardMaterial;
  private readonly waterMaterial: THREE.MeshStandardMaterial;
  private readonly textureManager: TextureManager;
  private lastCenterCx = Number.NaN;
  private lastCenterCz = Number.NaN;

  constructor(
    seed: number,
    textureManager: TextureManager,
    initialModifiedBlocks?: [string, number][]
  ) {
    this.textureManager = textureManager;
    this.generator = new WorldGenerator(seed);
    if (initialModifiedBlocks) {
      for (const [k, v] of initialModifiedBlocks) {
        this.modifiedBlocks.set(k, v as BlockId);
      }
    }

    this.opaqueMaterial = new THREE.MeshStandardMaterial({
      map: textureManager.atlasTexture,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
      alphaTest: 0.45,
      side: THREE.FrontSide,
    });

    this.waterMaterial = new THREE.MeshStandardMaterial({
      map: textureManager.atlasTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.76,
      roughness: 0.16,
      metalness: 0.08,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  private static chunkKey(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  private static blockKey(wx: number, wy: number, wz: number): string {
    return `${wx},${wy},${wz}`;
  }

  public getLoadedChunkCount(): number {
    return this.chunks.size;
  }

  public getModifiedBlocksArray(): [string, number][] {
    return Array.from(this.modifiedBlocks.entries());
  }

  public getBlock(wx: number, wy: number, wz: number): BlockId {
    if (wy < 0 || wy >= CHUNK_HEIGHT) return BlockId.AIR;
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    const iz = Math.floor(wz);

    const cx = Math.floor(ix / CHUNK_SIZE);
    const cz = Math.floor(iz / CHUNK_SIZE);
    const entry = this.chunks.get(ChunkManager.chunkKey(cx, cz));
    if (entry) {
      const lx = ix - cx * CHUNK_SIZE;
      const lz = iz - cz * CHUNK_SIZE;
      return entry.blocks[lx + lz * CHUNK_SIZE + iy * CHUNK_SIZE * CHUNK_SIZE] as BlockId;
    }

    const mod = this.modifiedBlocks.get(ChunkManager.blockKey(ix, iy, iz));
    if (mod !== undefined) return mod;

    return BlockId.AIR;
  }

  public setBlock(wx: number, wy: number, wz: number, id: BlockId): void {
    const ix = Math.floor(wx);
    const iy = Math.floor(wy);
    const iz = Math.floor(wz);
    if (iy < 1 || iy >= CHUNK_HEIGHT) return;

    const cx = Math.floor(ix / CHUNK_SIZE);
    const cz = Math.floor(iz / CHUNK_SIZE);
    const lx = ix - cx * CHUNK_SIZE;
    const lz = iz - cz * CHUNK_SIZE;

    this.modifiedBlocks.set(ChunkManager.blockKey(ix, iy, iz), id);

    const entry = this.chunks.get(ChunkManager.chunkKey(cx, cz));
    if (entry) {
      entry.blocks[lx + lz * CHUNK_SIZE + iy * CHUNK_SIZE * CHUNK_SIZE] = id;
      entry.dirty = true;
    }

    // Mark adjacent chunks dirty if block is on a chunk boundary (for face culling + AO)
    if (lx === 0) this.markDirty(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) this.markDirty(cx, cz + 1);
  }

  private markDirty(cx: number, cz: number): void {
    const entry = this.chunks.get(ChunkManager.chunkKey(cx, cz));
    if (entry) entry.dirty = true;
  }

  private ensureChunkData(cx: number, cz: number): ChunkEntry {
    const key = ChunkManager.chunkKey(cx, cz);
    const existing = this.chunks.get(key);
    if (existing) return existing;

    const blocks = this.generator.generateChunk(cx, cz);

    // Apply saved/modified blocks inside this chunk
    const minX = cx * CHUNK_SIZE;
    const maxX = minX + CHUNK_SIZE - 1;
    const minZ = cz * CHUNK_SIZE;
    const maxZ = minZ + CHUNK_SIZE - 1;

    for (const [bKey, id] of this.modifiedBlocks.entries()) {
      const parts = bKey.split(',');
      const wx = Number(parts[0]);
      if (wx < minX || wx > maxX) continue;
      const wz = Number(parts[2]);
      if (wz < minZ || wz > maxZ) continue;
      const wy = Number(parts[1]);
      if (wy < 0 || wy >= CHUNK_HEIGHT) continue;
      const lx = wx - minX;
      const lz = wz - minZ;
      blocks[lx + lz * CHUNK_SIZE + wy * CHUNK_SIZE * CHUNK_SIZE] = id;
    }

    const entry: ChunkEntry = {
      cx,
      cz,
      key,
      blocks,
      opaqueMesh: null,
      waterMesh: null,
      dirty: true,
    };
    this.chunks.set(key, entry);
    return entry;
  }

  public prewarmAround(wx: number, wz: number, radius: number): void {
    const ccx = Math.floor(wx / CHUNK_SIZE);
    const ccz = Math.floor(wz / CHUNK_SIZE);
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dz * dz <= radius * radius + 1) {
          this.ensureChunkData(ccx + dx, ccz + dz);
        }
      }
    }
    for (const entry of this.chunks.values()) {
      if (entry.dirty) {
        this.rebuildChunkMesh(entry);
      }
    }
    this.lastCenterCx = ccx;
    this.lastCenterCz = ccz;
  }

  public updateAround(wx: number, wz: number, radius: number, maxBuildsPerFrame = 3): void {
    const ccx = Math.floor(wx / CHUNK_SIZE);
    const ccz = Math.floor(wz / CHUNK_SIZE);

    if (ccx !== this.lastCenterCx || ccz !== this.lastCenterCz) {
      this.lastCenterCx = ccx;
      this.lastCenterCz = ccz;

      // Load needed chunks in radius
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dz * dz <= radius * radius + 2) {
            const cx = ccx + dx;
            const cz = ccz + dz;
            if (!this.chunks.has(ChunkManager.chunkKey(cx, cz))) {
              this.ensureChunkData(cx, cz);
              // Mark neighbors dirty so seam faces update cleanly
              this.markDirty(cx - 1, cz);
              this.markDirty(cx + 1, cz);
              this.markDirty(cx, cz - 1);
              this.markDirty(cx, cz + 1);
            }
          }
        }
      }

      // Unload far chunks to preserve 4GB RAM budget
      const unloadRadiusSq = (radius + 2.5) * (radius + 2.5);
      for (const [key, entry] of this.chunks.entries()) {
        const dx = entry.cx - ccx;
        const dz = entry.cz - ccz;
        if (dx * dx + dz * dz > unloadRadiusSq) {
          this.disposeChunkMeshes(entry);
          this.chunks.delete(key);
        }
      }
    }

    // Rebuild dirty chunks nearest to player first
    const dirtyList: { entry: ChunkEntry; distSq: number }[] = [];
    for (const entry of this.chunks.values()) {
      if (entry.dirty) {
        const dx = entry.cx - ccx;
        const dz = entry.cz - ccz;
        dirtyList.push({ entry, distSq: dx * dx + dz * dz });
      }
    }

    if (dirtyList.length === 0) return;
    dirtyList.sort((a, b) => a.distSq - b.distSq);

    const limit = Math.min(maxBuildsPerFrame, dirtyList.length);
    for (let i = 0; i < limit; i++) {
      this.rebuildChunkMesh(dirtyList[i].entry);
    }
  }

  private vertexAO(side1: boolean, side2: boolean, corner: boolean): number {
    if (side1 && side2) return 0.56;
    const occ = (side1 ? 1 : 0) + (side2 ? 1 : 0) + (corner ? 1 : 0);
    if (occ === 0) return 1.0;
    if (occ === 1) return 0.85;
    if (occ === 2) return 0.7;
    return 0.56;
  }

  private computeCornerAO(
    wx: number,
    wy: number,
    wz: number,
    nx: number,
    ny: number,
    nz: number,
    cx: number,
    cy: number,
    cz: number
  ): number {
    // Determine tangent directions based on corner offset [0|1]
    const sx = cx === 1 ? 1 : -1;
    const sy = cy === 1 ? 1 : -1;
    const sz = cz === 1 ? 1 : -1;

    if (ny !== 0) {
      const s1 = BlockRegistry.isOpaque(this.getBlock(wx + sx, wy + ny, wz));
      const s2 = BlockRegistry.isOpaque(this.getBlock(wx, wy + ny, wz + sz));
      const c = BlockRegistry.isOpaque(this.getBlock(wx + sx, wy + ny, wz + sz));
      return this.vertexAO(s1, s2, c);
    } else if (nx !== 0) {
      const s1 = BlockRegistry.isOpaque(this.getBlock(wx + nx, wy + sy, wz));
      const s2 = BlockRegistry.isOpaque(this.getBlock(wx + nx, wy, wz + sz));
      const c = BlockRegistry.isOpaque(this.getBlock(wx + nx, wy + sy, wz + sz));
      return this.vertexAO(s1, s2, c);
    } else {
      const s1 = BlockRegistry.isOpaque(this.getBlock(wx + sx, wy, wz + nz));
      const s2 = BlockRegistry.isOpaque(this.getBlock(wx, wy + sy, wz + nz));
      const c = BlockRegistry.isOpaque(this.getBlock(wx + sx, wy + sy, wz + nz));
      return this.vertexAO(s1, s2, c);
    }
  }

  private rebuildChunkMesh(entry: ChunkEntry): void {
    entry.dirty = false;
    this.disposeChunkMeshes(entry);

    const oPos: number[] = [];
    const oNorm: number[] = [];
    const oUv: number[] = [];
    const oCol: number[] = [];
    const oIdx: number[] = [];

    const wPos: number[] = [];
    const wNorm: number[] = [];
    const wUv: number[] = [];
    const wCol: number[] = [];
    const wIdx: number[] = [];

    const baseX = entry.cx * CHUNK_SIZE;
    const baseZ = entry.cz * CHUNK_SIZE;

    for (let y = 0; y < CHUNK_HEIGHT; y++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const id = entry.blocks[lx + lz * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE] as BlockId;
          if (id === BlockId.AIR) continue;

          const def = BlockRegistry.get(id);
          if (!def.faceTextures) continue;

          const wx = baseX + lx;
          const wz = baseZ + lz;
          const isWater = id === BlockId.WATER;
          const isLeaves = id === BlockId.OAK_LEAVES || id === BlockId.BIRCH_LEAVES;

          for (let f = 0; f < 6; f++) {
            const face = FACES[f];
            const [nx, ny, nz] = face.dir;
            const neighborId = this.getBlock(wx + nx, y + ny, wz + nz);

            if (isWater) {
              // Cull water-to-water or water-to-opaque faces
              if (neighborId === BlockId.WATER || BlockRegistry.isOpaque(neighborId)) continue;
            } else if (isLeaves) {
              // Cull leaves-to-opaque faces, keep leaves-to-leaves sparse or cull same leaves
              if (BlockRegistry.isOpaque(neighborId)) continue;
              if (neighborId === id && (f === 1 || f === 3 || f === 5)) continue;
            } else if (id === BlockId.GLASS) {
              if (neighborId === BlockId.GLASS || BlockRegistry.isOpaque(neighborId)) continue;
            } else {
              // Opaque solid block: only emit if neighbor is transparent
              if (!BlockRegistry.isTransparent(neighborId)) continue;
            }

            const texKey = BlockRegistry.getFaceTextureKey(id, face.faceKey);
            const { u0, v0, u1, v1 } = this.textureManager.getTileUVBoundsByKey(texKey);

            const targetPos = isWater ? wPos : oPos;
            const targetNorm = isWater ? wNorm : oNorm;
            const targetUv = isWater ? wUv : oUv;
            const targetCol = isWater ? wCol : oCol;
            const targetIdx = isWater ? wIdx : oIdx;

            const vStart = targetPos.length / 3;
            const aoVals: number[] = [];

            const waterTopDrop =
              isWater && this.getBlock(wx, y + 1, wz) !== BlockId.WATER ? 0.12 : 0;

            for (let c = 0; c < 4; c++) {
              const [cx, cy, cz] = face.corners[c];
              const yOffset = cy === 1 ? 1 - waterTopDrop : 0;
              targetPos.push(lx + cx, y + yOffset, lz + cz);
              targetNorm.push(nx, ny, nz);

              const [uu, vv] = FACE_UV_INDEX[c];
              targetUv.push(uu === 0 ? u0 : u1, vv === 0 ? v0 : v1);

              const ao = isWater ? 1.0 : this.computeCornerAO(wx, y, wz, nx, ny, nz, cx, cy, cz);
              aoVals.push(ao);
              const light = face.shade * ao;
              targetCol.push(light, light, light);
            }

            // Flip quad diagonal based on AO to prevent anisotropy artifacts
            if (aoVals[0] + aoVals[2] > aoVals[1] + aoVals[3]) {
              targetIdx.push(vStart, vStart + 1, vStart + 2, vStart, vStart + 2, vStart + 3);
            } else {
              targetIdx.push(vStart + 1, vStart + 2, vStart + 3, vStart + 1, vStart + 3, vStart);
            }
          }
        }
      }
    }

    if (oPos.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(oPos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(oNorm, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(oUv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(oCol, 3));
      geo.setIndex(oIdx);
      geo.computeBoundingBox();
      geo.computeBoundingSphere();

      const mesh = new THREE.Mesh(geo, this.opaqueMaterial);
      mesh.position.set(baseX, 0, baseZ);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      this.worldGroup.add(mesh);
      entry.opaqueMesh = mesh;
    }

    if (wPos.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(wNorm, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(wUv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(wCol, 3));
      geo.setIndex(wIdx);
      geo.computeBoundingBox();
      geo.computeBoundingSphere();

      const mesh = new THREE.Mesh(geo, this.waterMaterial);
      mesh.position.set(baseX, 0, baseZ);
      mesh.receiveShadow = true;
      mesh.frustumCulled = true;
      mesh.renderOrder = 2;
      this.worldGroup.add(mesh);
      entry.waterMesh = mesh;
    }
  }

  private disposeChunkMeshes(entry: ChunkEntry): void {
    if (entry.opaqueMesh) {
      this.worldGroup.remove(entry.opaqueMesh);
      entry.opaqueMesh.geometry.dispose();
      entry.opaqueMesh = null;
    }
    if (entry.waterMesh) {
      this.worldGroup.remove(entry.waterMesh);
      entry.waterMesh.geometry.dispose();
      entry.waterMesh = null;
    }
  }

  public dispose(): void {
    for (const entry of this.chunks.values()) {
      this.disposeChunkMeshes(entry);
    }
    this.chunks.clear();
    this.opaqueMaterial.dispose();
    this.waterMaterial.dispose();
  }
}
