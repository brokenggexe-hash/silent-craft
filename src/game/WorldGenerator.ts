import { BlockId } from './types';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 80;
export const SEA_LEVEL = 24;

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function hashInt(x: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function hashInt3(x: number, y: number, z: number, seed: number): number {
  let h =
    Math.imul(x, 374761393) +
    Math.imul(y, 1274126177) +
    Math.imul(z, 668265263) +
    Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) * 1103515245;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function grad2(hash: number, x: number, z: number): number {
  const h = hash & 7;
  const u = h < 4 ? x : z;
  const v = h < 4 ? z : x;
  return ((h & 1) !== 0 ? -u : u) + ((h & 2) !== 0 ? -2.0 * v : 2.0 * v);
}

export class WorldGenerator {
  public readonly seed: number;
  private readonly perm: Uint8Array;

  constructor(seed: number) {
    this.seed = seed | 0;
    this.perm = new Uint8Array(512);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;

    let s = (this.seed ^ 0x9e3779b9) >>> 0;
    for (let i = 255; i > 0; i--) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const j = s % (i + 1);
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
    }
  }

  private noise2D(x: number, z: number): number {
    const xi = Math.floor(x);
    const zi = Math.floor(z);
    const X = xi & 255;
    const Z = zi & 255;
    const xf = x - xi;
    const zf = z - zi;
    const u = fade(xf);
    const v = fade(zf);

    const aa = this.perm[this.perm[X] + Z];
    const ab = this.perm[this.perm[X] + Z + 1];
    const ba = this.perm[this.perm[X + 1] + Z];
    const bb = this.perm[this.perm[X + 1] + Z + 1];

    const x1 = lerp(grad2(aa, xf, zf), grad2(ba, xf - 1, zf), u);
    const x2 = lerp(grad2(ab, xf, zf - 1), grad2(bb, xf - 1, zf - 1), u);
    // Normalize roughly to [-1, 1]
    return lerp(x1, x2, v) * 0.45;
  }

  private fbm(x: number, z: number, octaves: number, lacunarity = 2.0, gain = 0.5): number {
    let sum = 0;
    let amp = 1;
    let freq = 1;
    let maxAmp = 0;
    for (let i = 0; i < octaves; i++) {
      sum += this.noise2D(x * freq, z * freq) * amp;
      maxAmp += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / maxAmp;
  }

  public getColumnInfo(wx: number, wz: number): {
    height: number;
    biome: 'River' | 'Beach' | 'Forest' | 'Plains' | 'Mountains';
    isRiver: boolean;
    forestDensity: number;
  } {
    // Domain warp for organic rivers & hills
    const warpX = this.fbm(wx * 0.006 + 11.3, wz * 0.006 - 4.7, 2) * 26;
    const warpZ = this.fbm(wx * 0.006 - 8.1, wz * 0.006 + 17.9, 2) * 26;

    const continental = this.fbm((wx + warpX) * 0.0045, (wz + warpZ) * 0.0045, 3);
    const detail = this.fbm(wx * 0.022, wz * 0.022, 3);
    const mountainMask = Math.max(0, this.fbm(wx * 0.0055 + 50, wz * 0.0055 - 30, 3) - 0.14);
    const ridge = 1 - Math.abs(this.noise2D(wx * 0.012 + 25, wz * 0.012 + 25));

    // Winding river noise
    const riverVal = Math.abs(this.fbm((wx + warpX * 0.8) * 0.0042 + 120, (wz + warpZ * 0.8) * 0.0042 - 90, 2));
    const riverDepth = riverVal < 0.095 ? (1 - riverVal / 0.095) : 0;

    let baseHeight =
      SEA_LEVEL +
      3.5 +
      continental * 14 +
      detail * 5.5 +
      mountainMask * mountainMask * 85 * ridge;

    if (riverDepth > 0) {
      const targetBed = SEA_LEVEL - 4.5 + detail * 1.4;
      const blend = Math.min(1, riverDepth * 1.45);
      baseHeight = lerp(baseHeight, targetBed, blend);
    }

    const height = Math.max(4, Math.min(CHUNK_HEIGHT - 12, Math.floor(baseHeight)));

    const moisture = this.fbm(wx * 0.007 - 70, wz * 0.007 + 42, 2);
    const isRiver = riverDepth > 0.35 && height <= SEA_LEVEL;

    let biome: 'River' | 'Beach' | 'Forest' | 'Plains' | 'Mountains' = 'Plains';
    if (isRiver) {
      biome = 'River';
    } else if (height <= SEA_LEVEL + 1 && riverDepth > 0.02) {
      biome = 'Beach';
    } else if (height >= 40) {
      biome = 'Mountains';
    } else if (moisture > -0.05) {
      biome = 'Forest';
    }

    const forestDensity =
      biome === 'Forest' ? 0.045 : biome === 'Plains' ? 0.007 : 0;

    return { height, biome, isRiver, forestDensity };
  }

  public getSpawnPoint(): { x: number; y: number; z: number } {
    // Search near origin for a pleasant dry bank overlooking a river or forest
    for (let r = 0; r < 64; r += 2) {
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        const wx = Math.round(Math.cos(ang) * r);
        const wz = Math.round(Math.sin(ang) * r);
        const col = this.getColumnInfo(wx, wz);
        if (col.height >= SEA_LEVEL + 2 && col.height <= SEA_LEVEL + 14 && col.biome !== 'Mountains') {
          return { x: wx + 0.5, y: col.height + 2.2, z: wz + 0.5 };
        }
      }
    }
    const fallback = this.getColumnInfo(0, 0);
    return { x: 0.5, y: Math.max(SEA_LEVEL + 2, fallback.height + 2.2), z: 0.5 };
  }

  private getTreeAt(wx: number, wz: number): { type: 'oak' | 'birch'; trunkHeight: number; baseY: number } | null {
    const col = this.getColumnInfo(wx, wz);
    if (col.height <= SEA_LEVEL + 1 || col.height >= 44) return null;
    if (col.forestDensity <= 0) return null;

    // Grid spacing check: avoid adjacent trunks touching
    const cellRand = hashInt(wx, wz, this.seed + 777);
    if (cellRand > col.forestDensity) return null;

    // Suppress if a neighbor has higher priority
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        if (dx === 0 && dz === 0) continue;
        const nRand = hashInt(wx + dx, wz + dz, this.seed + 777);
        if (nRand < cellRand) {
          const nCol = this.getColumnInfo(wx + dx, wz + dz);
          if (nCol.forestDensity > 0 && nRand <= nCol.forestDensity && nCol.height > SEA_LEVEL + 1) {
            return null;
          }
        }
      }
    }

    const typeRand = hashInt(wx, wz, this.seed + 911);
    const type: 'oak' | 'birch' = typeRand < 0.72 ? 'oak' : 'birch';
    const trunkHeight = type === 'birch'
      ? 5 + Math.floor(hashInt(wx, wz, this.seed + 1013) * 2)
      : 4 + Math.floor(hashInt(wx, wz, this.seed + 1013) * 3);

    return { type, trunkHeight, baseY: col.height + 1 };
  }

  public generateChunk(cx: number, cz: number): Uint8Array {
    const data = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
    const setBlock = (lx: number, y: number, lz: number, id: BlockId) => {
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) return;
      data[lx + lz * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE] = id;
    };

    const getBlock = (lx: number, y: number, lz: number): BlockId => {
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) return BlockId.AIR;
      return data[lx + lz * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE] as BlockId;
    };

    // 1. Base terrain columns
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = cx * CHUNK_SIZE + lx;
        const wz = cz * CHUNK_SIZE + lz;
        const col = this.getColumnInfo(wx, wz);

        setBlock(lx, 0, lz, BlockId.BEDROCK);

        for (let y = 1; y <= col.height; y++) {
          if (y === col.height) {
            if (col.height <= SEA_LEVEL - 1) {
              setBlock(lx, y, lz, hashInt(wx, wz, this.seed + 55) > 0.75 ? BlockId.GRAVEL : BlockId.SAND);
            } else if (col.biome === 'Beach' || (col.height === SEA_LEVEL && hashInt(wx, wz, this.seed + 33) > 0.35)) {
              setBlock(lx, y, lz, BlockId.SAND);
            } else if (col.height >= 48) {
              setBlock(lx, y, lz, BlockId.SNOW_GRASS);
            } else if (col.height >= 42) {
              setBlock(lx, y, lz, BlockId.STONE);
            } else {
              setBlock(lx, y, lz, BlockId.GRASS);
            }
          } else if (y >= col.height - 3) {
            if (col.height <= SEA_LEVEL + 1 && col.biome === 'Beach') {
              setBlock(lx, y, lz, BlockId.SAND);
            } else if (col.height >= 42) {
              setBlock(lx, y, lz, BlockId.STONE);
            } else {
              setBlock(lx, y, lz, BlockId.DIRT);
            }
          } else {
            // Stone + ore veins
            const oreRoll = hashInt3(wx, y, wz, this.seed + 409);
            if (oreRoll > 0.985 && y < 34) {
              setBlock(lx, y, lz, BlockId.IRON_ORE);
            } else if (oreRoll > 0.962 && y < 44) {
              setBlock(lx, y, lz, BlockId.COAL_ORE);
            } else {
              setBlock(lx, y, lz, BlockId.STONE);
            }
          }
        }

        // Fill water up to SEA_LEVEL
        if (col.height < SEA_LEVEL) {
          for (let y = col.height + 1; y <= SEA_LEVEL; y++) {
            setBlock(lx, y, lz, BlockId.WATER);
          }
        }
      }
    }

    // 2. Trees (checking 2-block margin outside chunk so canopies seamlessly cross chunk borders)
    for (let dz = -2; dz < CHUNK_SIZE + 2; dz++) {
      for (let dx = -2; dx < CHUNK_SIZE + 2; dx++) {
        const wx = cx * CHUNK_SIZE + dx;
        const wz = cz * CHUNK_SIZE + dz;
        const tree = this.getTreeAt(wx, wz);
        if (!tree) continue;

        const logId = tree.type === 'birch' ? BlockId.BIRCH_LOG : BlockId.OAK_LOG;
        const leafId = tree.type === 'birch' ? BlockId.BIRCH_LEAVES : BlockId.OAK_LEAVES;
        const topY = tree.baseY + tree.trunkHeight;

        // Leaves canopy (classic Minecraft rounded 2-layer + crown)
        for (let ly = topY - 3; ly <= topY + 1; ly++) {
          const distFromTop = topY + 1 - ly;
          const radius = distFromTop <= 1 ? 1 : 2;
          for (let ox = -radius; ox <= radius; ox++) {
            for (let oz = -radius; oz <= radius; oz++) {
              const isCorner = Math.abs(ox) === radius && Math.abs(oz) === radius;
              if (isCorner && (distFromTop === 0 || hashInt3(wx + ox, ly, wz + oz, this.seed + 313) > 0.45)) {
                continue;
              }
              const lx = dx + ox;
              const lz = dz + oz;
              if (lx >= 0 && lx < CHUNK_SIZE && lz >= 0 && lz < CHUNK_SIZE) {
                if (getBlock(lx, ly, lz) === BlockId.AIR) {
                  setBlock(lx, ly, lz, leafId);
                }
              }
            }
          }
        }

        // Trunk
        if (dx >= 0 && dx < CHUNK_SIZE && dz >= 0 && dz < CHUNK_SIZE) {
          for (let ty = tree.baseY; ty < topY; ty++) {
            setBlock(dx, ty, dz, logId);
          }
        }
      }
    }

    return data;
  }
}
