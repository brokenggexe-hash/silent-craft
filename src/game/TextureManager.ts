import * as THREE from 'three';
import { TEXTURE_ASSET_REGISTRY, TEXTURE_FILENAME_ALIASES } from './assets/AssetManifest';
import { BlockRegistry } from './BlockRegistry';
import { ItemRegistry } from './ItemRegistry';
import { BlockId, TextureAssetDescriptor, TexturePackManifest, TileId } from './types';

export const ATLAS_GRID = 8; // 8x8 = 64 tiles
export const TILE_PX = 16; // 16x16 classic pixel-art resolution
const PACK_STORAGE_KEY = 'silent_craft_texture_pack_v1';

function hash2(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function shadeHex(hex: string, delta: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = clampByte(((n >> 16) & 255) + delta);
  const g = clampByte(((n >> 8) & 255) + delta);
  const b = clampByte((n & 255) + delta);
  return `rgb(${r},${g},${b})`;
}

interface AnimatedTextureState {
  key: string;
  tileId: TileId;
  frames: HTMLCanvasElement[];
  frameTimeMs: number;
  currentFrame: number;
  accumMs: number;
}

export interface TextureImportReport {
  packName: string;
  importedKeys: string[];
  unmatchedFiles: string[];
}

export class TextureManager {
  public readonly atlasTexture: THREE.CanvasTexture;
  public readonly crackTextures: THREE.CanvasTexture[] = [];
  public activePackName = 'SILENT CRAFT Default (Procedural 16px)';

  private readonly atlasCanvas: HTMLCanvasElement;
  private readonly atlasCtx: CanvasRenderingContext2D;
  private readonly tileCanvases = new Map<TileId, HTMLCanvasElement>();
  private readonly keyToTile = new Map<string, TileId>();
  private readonly keyToCanvas = new Map<string, HTMLCanvasElement>();
  private readonly customOverrides = new Map<string, string>(); // key -> dataURL
  private readonly iconCache = new Map<BlockId, string>();
  private readonly animatedTiles: AnimatedTextureState[] = [];

  constructor(maxAnisotropy = 4) {
    this.atlasCanvas = document.createElement('canvas');
    this.atlasCanvas.width = ATLAS_GRID * TILE_PX;
    this.atlasCanvas.height = ATLAS_GRID * TILE_PX;
    this.atlasCtx = this.atlasCanvas.getContext('2d')!;
    this.atlasCtx.imageSmoothingEnabled = false;

    for (const desc of TEXTURE_ASSET_REGISTRY) {
      if (desc.tileId !== undefined) {
        this.keyToTile.set(desc.key, desc.tileId);
      }
    }

    this.generateDefaultAssets();
    this.rebuildAtlasFromCanvases();

    const texture = new THREE.CanvasTexture(this.atlasCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.anisotropy = Math.min(4, maxAnisotropy);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;
    this.atlasTexture = texture;

    this.generateCrackTextures();
    this.generateAllItemIcons();
    this.restoreSavedTexturePack();
  }

  public static getTileUVBounds(tileId: TileId): { u0: number; v0: number; u1: number; v1: number } {
    const col = tileId % ATLAS_GRID;
    const row = Math.floor(tileId / ATLAS_GRID);
    const pad = 0.0015;
    const u0 = col / ATLAS_GRID + pad;
    const u1 = (col + 1) / ATLAS_GRID - pad;
    const v1 = 1 - row / ATLAS_GRID - pad;
    const v0 = 1 - (row + 1) / ATLAS_GRID + pad;
    return { u0, v0, u1, v1 };
  }

  public getTileUVBoundsByKey(textureKey: string): { u0: number; v0: number; u1: number; v1: number } {
    const tileId = this.keyToTile.get(textureKey) ?? TileId.MISSING;
    return TextureManager.getTileUVBounds(tileId);
  }

  public getItemIcon(id: BlockId): string {
    return this.iconCache.get(id) ?? this.getMissingDataUrl();
  }

  public getTexturePreviewUrl(key: string): string {
    const c = this.keyToCanvas.get(key) ?? this.tileCanvases.get(TileId.MISSING);
    return c ? c.toDataURL() : '';
  }

  public getMissingDataUrl(): string {
    return this.tileCanvases.get(TileId.MISSING)?.toDataURL() ?? '';
  }

  public isCustomOverride(key: string): boolean {
    return this.customOverrides.has(key);
  }

  public getRegisteredTextureDescriptors(): TextureAssetDescriptor[] {
    return TEXTURE_ASSET_REGISTRY.map((d) => ({
      ...d,
      isCustom: this.customOverrides.has(d.key),
    }));
  }

  public updateAnimations(dt: number): void {
    if (this.animatedTiles.length === 0) return;
    let dirty = false;
    const dtMs = dt * 1000;

    for (const anim of this.animatedTiles) {
      if (this.customOverrides.has(anim.key) && anim.frames.length <= 1) continue;
      anim.accumMs += dtMs;
      if (anim.accumMs >= anim.frameTimeMs) {
        anim.accumMs %= anim.frameTimeMs;
        anim.currentFrame = (anim.currentFrame + 1) % anim.frames.length;
        const frameCanvas = anim.frames[anim.currentFrame];
        this.tileCanvases.set(anim.tileId, frameCanvas);
        this.keyToCanvas.set(anim.key, frameCanvas);
        this.blitTileToAtlas(anim.tileId, frameCanvas);
        dirty = true;
      }
    }

    if (dirty) {
      this.atlasTexture.needsUpdate = true;
    }
  }

  public async importTextureForKey(textureKey: string, file: File): Promise<boolean> {
    const img = await this.readFileAsImage(file);
    if (!img) return false;
    this.applyImageToKey(textureKey, img);
    this.savePackToStorage();
    return true;
  }

  public async importTextureFiles(fileList: FileList): Promise<TextureImportReport> {
    const files = Array.from(fileList);
    let manifest: TexturePackManifest | null = null;

    const packFile = files.find((f) => f.name.toLowerCase() === 'pack.json');
    if (packFile) {
      try {
        manifest = JSON.parse(await packFile.text()) as TexturePackManifest;
      } catch {
        manifest = null;
      }
    }

    const importedKeys: string[] = [];
    const unmatchedFiles: string[] = [];

    for (const file of files) {
      if (!/\.(png|webp|jpg|jpeg)$/i.test(file.name)) continue;
      const key = this.resolveTextureKeyFromFile(file, manifest);
      if (!key) {
        unmatchedFiles.push(file.name);
        continue;
      }
      const img = await this.readFileAsImage(file);
      if (!img) {
        unmatchedFiles.push(file.name);
        continue;
      }
      this.applyImageToKey(key, img);
      importedKeys.push(key);
    }

    if (manifest?.name) {
      this.activePackName = manifest.name;
    } else if (importedKeys.length > 0) {
      this.activePackName = `Custom Pack (${importedKeys.length} textures)`;
    }

    if (importedKeys.length > 0) {
      this.savePackToStorage();
    }

    return {
      packName: this.activePackName,
      importedKeys,
      unmatchedFiles,
    };
  }

  public resetToDefaultPack(): void {
    this.customOverrides.clear();
    this.activePackName = 'SILENT CRAFT Default (Procedural 16px)';
    try {
      localStorage.removeItem(PACK_STORAGE_KEY);
    } catch {
      // ignore
    }
    this.generateDefaultAssets();
    this.rebuildAtlasFromCanvases();
    this.atlasTexture.needsUpdate = true;
    this.generateAllItemIcons();
  }

  private resolveTextureKeyFromFile(file: File, manifest: TexturePackManifest | null): string | null {
    const relPath = ((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name).replace(/\\/g, '/');

    if (manifest?.textures) {
      for (const [k, mappedPath] of Object.entries(manifest.textures)) {
        if (relPath.endsWith(mappedPath) || file.name === mappedPath) {
          return k;
        }
      }
    }

    const baseName = file.name.replace(/\.[^.]+$/, '').toLowerCase();
    if (TEXTURE_FILENAME_ALIASES[baseName]) {
      return TEXTURE_FILENAME_ALIASES[baseName];
    }

    // Match explicit category path e.g. block/stone.png or item/apple.png
    const directBlock = `block/${baseName}`;
    if (TEXTURE_ASSET_REGISTRY.some((d) => d.key === directBlock)) return directBlock;
    const directItem = `item/${baseName}`;
    if (TEXTURE_ASSET_REGISTRY.some((d) => d.key === directItem)) return directItem;

    return null;
  }

  private readFileAsImage(file: File): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = String(reader.result);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

  private applyImageToKey(key: string, img: HTMLImageElement): void {
    const tileId = this.keyToTile.get(key);
    // Support vertical sprite strips (e.g. 16x64 animated water)
    const frameCount = img.height > img.width && img.height % img.width === 0
      ? Math.min(8, img.height / img.width)
      : 1;

    const frames: HTMLCanvasElement[] = [];
    for (let f = 0; f < frameCount; f++) {
      const c = document.createElement('canvas');
      c.width = TILE_PX;
      c.height = TILE_PX;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      const srcH = frameCount > 1 ? img.width : img.height;
      ctx.drawImage(img, 0, f * srcH, img.width, srcH, 0, 0, TILE_PX, TILE_PX);
      frames.push(c);
    }

    const primaryCanvas = frames[0];
    this.keyToCanvas.set(key, primaryCanvas);
    this.customOverrides.set(key, primaryCanvas.toDataURL());

    if (tileId !== undefined) {
      this.tileCanvases.set(tileId, primaryCanvas);
      this.blitTileToAtlas(tileId, primaryCanvas);
      this.atlasTexture.needsUpdate = true;

      const existingAnim = this.animatedTiles.find((a) => a.key === key);
      if (existingAnim) {
        existingAnim.frames = frames;
        existingAnim.currentFrame = 0;
      } else if (frameCount > 1) {
        this.animatedTiles.push({
          key,
          tileId,
          frames,
          frameTimeMs: 220,
          currentFrame: 0,
          accumMs: 0,
        });
      }
    }

    this.generateAllItemIcons();
  }

  private savePackToStorage(): void {
    try {
      const payload = {
        name: this.activePackName,
        overrides: Object.fromEntries(this.customOverrides.entries()),
      };
      localStorage.setItem(PACK_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore localStorage quota overflow for huge packs
    }
  }

  private restoreSavedTexturePack(): void {
    try {
      const raw = localStorage.getItem(PACK_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { name?: string; overrides?: Record<string, string> };
      if (!parsed.overrides) return;
      if (parsed.name) this.activePackName = parsed.name;

      for (const [key, dataUrl] of Object.entries(parsed.overrides)) {
        const img = new Image();
        img.onload = () => {
          this.applyImageToKey(key, img);
        };
        img.src = dataUrl;
      }
    } catch {
      // ignore
    }
  }

  private blitTileToAtlas(tileId: TileId, tileCanvas: HTMLCanvasElement): void {
    const col = tileId % ATLAS_GRID;
    const row = Math.floor(tileId / ATLAS_GRID);
    this.atlasCtx.clearRect(col * TILE_PX, row * TILE_PX, TILE_PX, TILE_PX);
    this.atlasCtx.drawImage(tileCanvas, col * TILE_PX, row * TILE_PX);
  }

  private rebuildAtlasFromCanvases(): void {
    this.atlasCtx.clearRect(0, 0, this.atlasCanvas.width, this.atlasCanvas.height);
    for (const [tileId, tileCanvas] of this.tileCanvases.entries()) {
      this.blitTileToAtlas(tileId, tileCanvas);
    }
  }

  private drawTile(
    key: string,
    tileId: TileId,
    painter: (px: (x: number, y: number, color: string) => void) => void
  ): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = TILE_PX;
    c.height = TILE_PX;
    const ctx = c.getContext('2d')!;
    const px = (x: number, y: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    };
    painter(px);
    this.tileCanvases.set(tileId, c);
    this.keyToCanvas.set(key, c);
    return c;
  }

  private drawItemSprite(key: string, painter: (ctx: CanvasRenderingContext2D) => void): void {
    const c = document.createElement('canvas');
    c.width = TILE_PX;
    c.height = TILE_PX;
    const ctx = c.getContext('2d')!;
    painter(ctx);
    this.keyToCanvas.set(key, c);
  }

  private generateDefaultAssets(): void {
    this.animatedTiles.length = 0;

    // Missing-texture checkerboard fallback (classic magenta/black)
    this.drawTile('system/missing', TileId.MISSING, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const checker = ((Math.floor(x / 8) + Math.floor(y / 8)) % 2) === 0;
          px(x, y, checker ? '#f800f8' : '#111111');
        }
      }
    });

    this.drawTile('block/grass_block_top', TileId.GRASS_TOP, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const n = hash2(x, y, 11);
          px(x, y, n < 0.25 ? '#4c8e2b' : n < 0.55 ? '#599d34' : n < 0.85 ? '#66ad3f' : '#73bc4a');
        }
      }
    });

    this.drawTile('block/dirt', TileId.DIRT, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const n = hash2(x, y, 22);
          let col = n < 0.25 ? '#6b472b' : n < 0.65 ? '#7c5536' : n < 0.9 ? '#8a603e' : '#5e3d23';
          if (hash2(x, y, 29) > 0.93) col = '#6d6b66';
          px(x, y, col);
        }
      }
    });

    this.drawTile('block/grass_block_side', TileId.GRASS_SIDE, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const lipDepth = 2 + Math.floor(hash2(x, 0, 33) * 3);
          if (y < lipDepth) {
            const gn = hash2(x, y, 37);
            px(x, y, gn < 0.35 ? '#4f912e' : gn < 0.75 ? '#5ea438' : '#70b746');
          } else if (y === lipDepth && hash2(x, y, 39) > 0.5) {
            px(x, y, '#478228');
          } else {
            const dn = hash2(x, y, 22);
            px(x, y, dn < 0.3 ? '#6b472b' : dn < 0.75 ? '#7c5536' : '#8a603e');
          }
        }
      }
    });

    this.drawTile('block/stone', TileId.STONE, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const streak = hash2(Math.floor(x / 2), y, 41);
          const grain = hash2(x, y, 43);
          const v = streak * 0.6 + grain * 0.4;
          px(x, y, v < 0.2 ? '#686868' : v < 0.5 ? '#7a7a7a' : v < 0.8 ? '#878787' : '#949494');
        }
      }
    });

    this.drawTile('block/cobblestone', TileId.COBBLESTONE, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const isMortar =
            y === 0 || y === 5 || y === 10 ||
            (y < 5 && (x === 0 || x === 8)) ||
            (y >= 5 && y < 10 && (x === 4 || x === 12)) ||
            (y >= 10 && (x === 2 || x === 10));
          if (isMortar) {
            px(x, y, '#545454');
          } else {
            const n = hash2(x, y, 53);
            px(x, y, n < 0.3 ? '#727272' : n < 0.7 ? '#868686' : '#9a9a9a');
          }
        }
      }
    });

    this.drawTile('block/sand', TileId.SAND, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const n = hash2(x, y, 61);
          px(x, y, n < 0.22 ? '#cfbf8a' : n < 0.65 ? '#dfd19e' : n < 0.9 ? '#e8dcad' : '#c6b47e');
        }
      }
    });

    // Animated 4-frame shimmering water tile
    const waterFrames: HTMLCanvasElement[] = [];
    for (let f = 0; f < 4; f++) {
      const c = document.createElement('canvas');
      c.width = TILE_PX;
      c.height = TILE_PX;
      const ctx = c.getContext('2d')!;
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const phase = (f / 4) * Math.PI * 2;
          const wave = Math.sin((x + y * 0.7) * 0.7 + phase) * 0.5 + 0.5;
          const n = hash2((x + f * 3) & 15, (y + f) & 15, 71);
          const v = wave * 0.6 + n * 0.4;
          ctx.fillStyle = v > 0.72 ? '#4a7fe8' : v > 0.35 ? '#2f61d4' : '#2652be';
          ctx.fillRect(x, y, 1, 1);
        }
      }
      waterFrames.push(c);
    }
    this.tileCanvases.set(TileId.WATER, waterFrames[0]);
    this.keyToCanvas.set('block/water_still', waterFrames[0]);
    this.animatedTiles.push({
      key: 'block/water_still',
      tileId: TileId.WATER,
      frames: waterFrames,
      frameTimeMs: 240,
      currentFrame: 0,
      accumMs: 0,
    });

    this.drawTile('block/oak_log_side', TileId.OAK_LOG_SIDE, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ridge = hash2(x, Math.floor(y / 3), 81);
          const fine = hash2(x, y, 83);
          const v = ridge * 0.7 + fine * 0.3;
          px(x, y, v < 0.25 ? '#48341d' : v < 0.6 ? '#5c4327' : v < 0.85 ? '#6d5131' : '#3d2a16');
        }
      }
    });

    this.drawTile('block/oak_log_top', TileId.OAK_LOG_TOP, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (x === 0 || x === 15 || y === 0 || y === 15) {
            px(x, y, '#4a351d');
          } else {
            const ring = Math.floor(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)));
            px(x, y, ring % 2 === 0 ? '#a88452' : '#8f6c3f');
          }
        }
      }
    });

    this.drawTile('block/oak_leaves', TileId.OAK_LEAVES, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const n = hash2(x, y, 91);
          if (n < 0.14) px(x, y, 'rgba(0,0,0,0)');
          else if (n < 0.38) px(x, y, '#295f18');
          else if (n < 0.72) px(x, y, '#387b22');
          else px(x, y, '#4b9430');
        }
      }
    });

    this.drawTile('block/birch_log_side', TileId.BIRCH_LOG_SIDE, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const n = hash2(x, y, 101);
          let col = n < 0.25 ? '#dcdad3' : n < 0.7 ? '#ebe9e3' : '#f4f3ee';
          if (
            (y === 2 && x >= 3 && x <= 7) ||
            (y === 5 && x >= 10 && x <= 14) ||
            (y === 8 && x >= 1 && x <= 4) ||
            (y === 11 && x >= 7 && x <= 12) ||
            (y === 14 && x >= 4 && x <= 8)
          ) {
            col = hash2(x, y, 107) > 0.3 ? '#2c2c2c' : '#5a5a5a';
          }
          px(x, y, col);
        }
      }
    });

    this.drawTile('block/birch_log_top', TileId.BIRCH_LOG_TOP, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (x === 0 || x === 15 || y === 0 || y === 15) px(x, y, '#d4d1c8');
          else {
            const d = Math.floor(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)));
            px(x, y, d % 2 === 0 ? '#c9b489' : '#b29b6c');
          }
        }
      }
    });

    this.drawTile('block/birch_leaves', TileId.BIRCH_LEAVES, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const n = hash2(x, y, 113);
          if (n < 0.14) px(x, y, 'rgba(0,0,0,0)');
          else if (n < 0.4) px(x, y, '#417d28');
          else if (n < 0.75) px(x, y, '#559c36');
          else px(x, y, '#6cb446');
        }
      }
    });

    this.drawTile('block/oak_planks', TileId.OAK_PLANKS, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const seam = y % 4 === 0 || (y < 4 && x === 8) || (y >= 4 && y < 8 && x === 2) || (y >= 8 && y < 12 && x === 12) || (y >= 12 && x === 5);
          if (seam) px(x, y, '#6e4e2a');
          else {
            const n = hash2(x, y, 121);
            px(x, y, n < 0.3 ? '#9f7647' : n < 0.75 ? '#b38855' : '#c09560');
          }
        }
      }
    });

    this.drawTile('block/birch_planks', TileId.BIRCH_PLANKS, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const seam = y % 4 === 0 || (y < 4 && x === 6) || (y >= 4 && y < 8 && x === 11) || (y >= 8 && y < 12 && x === 3) || (y >= 12 && x === 10);
          if (seam) px(x, y, '#9c8a62');
          else {
            const n = hash2(x, y, 127);
            px(x, y, n < 0.3 ? '#c7b589' : n < 0.75 ? '#d8c79b' : '#e2d2a8');
          }
        }
      }
    });

    this.drawTile('block/crafting_table_top', TileId.CRAFTING_TOP, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (x === 0 || x === 15 || y === 0 || y === 15) px(x, y, '#5a3b1f');
          else if (x === 5 || x === 10 || y === 5 || y === 10) px(x, y, '#472c15');
          else {
            const n = hash2(x, y, 131);
            px(x, y, n < 0.4 ? '#a97b49' : '#bc8e58');
          }
        }
      }
    });

    this.drawTile('block/crafting_table_side', TileId.CRAFTING_SIDE, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (y < 3) px(x, y, (x + y) % 2 === 0 ? '#744c27' : '#5e3c1d');
          else if (x === 0 || x === 15 || y === 15) px(x, y, '#59391c');
          else {
            const n = hash2(x, y, 139);
            px(x, y, n < 0.35 ? '#9c7142' : '#b28451');
          }
        }
      }
      for (let i = 5; i <= 11; i++) {
        px(4, i, '#7e8791');
        px(5, i, '#9fa8b2');
        px(11, i, '#4c3219');
      }
      px(10, 5, '#8f98a2');
      px(12, 5, '#8f98a2');
    });

    this.drawTile('block/glass', TileId.GLASS, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (x === 0 || x === 15 || y === 0 || y === 15) px(x, y, '#b9e3ec');
          else if ((x === 3 && y === 3) || (x === 4 && y === 2) || (x === 2 && y === 4) || (x === 11 && y === 11) || (x === 12 && y === 10)) px(x, y, '#e8f9fc');
          else px(x, y, 'rgba(195,238,247,0.18)');
        }
      }
    });

    this.drawTile('block/coal_ore', TileId.COAL_ORE, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const v = hash2(x, y, 41);
          px(x, y, v < 0.4 ? '#757575' : '#898989');
        }
      }
      for (const [fx, fy] of [[3,3],[4,3],[3,4],[10,4],[11,4],[11,5],[6,9],[7,9],[6,10],[7,10],[12,11],[13,12],[4,13]]) {
        px(fx, fy, '#1f1f22');
      }
    });

    this.drawTile('block/iron_ore', TileId.IRON_ORE, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const v = hash2(x, y, 41);
          px(x, y, v < 0.4 ? '#757575' : '#898989');
        }
      }
      for (const [fx, fy] of [[3,4],[4,4],[4,5],[10,3],[11,3],[11,4],[6,8],[7,8],[7,9],[12,11],[13,11],[3,12],[4,12]]) {
        px(fx, fy, '#d8b092');
      }
    });

    this.drawTile('block/gravel', TileId.GRAVEL, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const n = hash2(x, y, 151);
          px(x, y, n < 0.25 ? '#6e6a67' : n < 0.55 ? '#85807c' : n < 0.85 ? '#9c9792' : '#b2ada8');
        }
      }
    });

    this.drawTile('block/snow_top', TileId.SNOW_TOP, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const n = hash2(x, y, 161);
          px(x, y, n < 0.25 ? '#e4eff5' : n < 0.7 ? '#f2f8fc' : '#ffffff');
        }
      }
    });

    this.drawTile('block/grass_block_snow', TileId.SNOW_SIDE, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const lipDepth = 2 + Math.floor(hash2(x, 0, 163) * 3);
          if (y < lipDepth) px(x, y, hash2(x, y, 167) > 0.4 ? '#f4f9fc' : '#dfeaf0');
          else {
            const dn = hash2(x, y, 22);
            px(x, y, dn < 0.3 ? '#6b472b' : dn < 0.75 ? '#7c5536' : '#8a603e');
          }
        }
      }
    });

    this.drawTile('block/bedrock', TileId.BEDROCK, (px) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const n = hash2(x, y, 173);
          px(x, y, n < 0.3 ? '#1e1e1e' : n < 0.65 ? '#353535' : '#4e4e4e');
        }
      }
    });

    // Item Sprites
    this.drawItemSprite('item/stick', (ctx) => {
      for (let i = 3; i <= 12; i++) {
        ctx.fillStyle = '#5c3c1e';
        ctx.fillRect(i, 15 - i, 2, 2);
        ctx.fillStyle = '#9c6f40';
        ctx.fillRect(i, 15 - i, 1, 1);
      }
    });

    this.drawItemSprite('item/apple', (ctx) => {
      ctx.fillStyle = '#5c3c1e';
      ctx.fillRect(7, 2, 2, 3);
      ctx.fillStyle = '#4f9c2d';
      ctx.fillRect(9, 2, 2, 2);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(4, 5, 8, 8);
      ctx.fillRect(3, 6, 10, 6);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(5, 6, 6, 5);
      ctx.fillStyle = '#fca5a5';
      ctx.fillRect(5, 6, 2, 2);
    });

    this.drawItemSprite('item/coal', (ctx) => {
      ctx.fillStyle = '#141418';
      ctx.fillRect(4, 4, 8, 9);
      ctx.fillRect(3, 6, 10, 5);
      ctx.fillStyle = '#2d2d34';
      ctx.fillRect(5, 5, 5, 5);
      ctx.fillStyle = '#484852';
      ctx.fillRect(5, 5, 2, 2);
    });

    this.drawItemSprite('item/iron_ingot', (ctx) => {
      ctx.fillStyle = '#7c7f85';
      ctx.fillRect(3, 6, 10, 5);
      ctx.fillStyle = '#d4d8df';
      ctx.fillRect(4, 5, 8, 4);
      ctx.fillStyle = '#f3f5f8';
      ctx.fillRect(5, 5, 5, 2);
    });

    const drawPick = (key: string, headColor: string, darkColor: string) => {
      this.drawItemSprite(key, (ctx) => {
        for (let i = 2; i <= 10; i++) {
          ctx.fillStyle = '#7c532c';
          ctx.fillRect(i, 15 - i, 2, 2);
        }
        ctx.fillStyle = darkColor;
        ctx.fillRect(6, 2, 6, 2);
        ctx.fillRect(11, 4, 2, 5);
        ctx.fillStyle = headColor;
        ctx.fillRect(7, 2, 5, 2);
        ctx.fillRect(11, 3, 2, 4);
        ctx.fillStyle = shadeHex(headColor, 20);
        ctx.fillRect(9, 2, 3, 2);
      });
    };
    drawPick('item/wooden_pickaxe', '#b38855', '#7d562d');
    drawPick('item/stone_pickaxe', '#959595', '#686868');

    this.drawItemSprite('item/wooden_axe', (ctx) => {
      for (let i = 2; i <= 11; i++) {
        ctx.fillStyle = '#7c532c';
        ctx.fillRect(i, 15 - i, 2, 2);
      }
      ctx.fillStyle = '#7d562d';
      ctx.fillRect(7, 2, 5, 5);
      ctx.fillStyle = '#b38855';
      ctx.fillRect(8, 2, 4, 4);
      ctx.fillRect(10, 6, 2, 2);
    });

    const drawSword = (key: string, bladeColor: string, edgeColor: string) => {
      this.drawItemSprite(key, (ctx) => {
        // Hilt
        ctx.fillStyle = '#5c3c1e';
        ctx.fillRect(2, 12, 2, 2);
        ctx.fillRect(3, 11, 2, 2);
        // Crossguard
        ctx.fillStyle = '#4a351d';
        ctx.fillRect(3, 9, 4, 1);
        ctx.fillRect(6, 10, 1, 3);
        // Blade
        for (let i = 5; i <= 12; i++) {
          ctx.fillStyle = edgeColor;
          ctx.fillRect(i, 15 - i, 2, 2);
          ctx.fillStyle = bladeColor;
          ctx.fillRect(i, 14 - i, 1, 1);
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(12, 2, 2, 2);
      });
    };
    drawSword('item/wooden_sword', '#b38855', '#7d562d');
    drawSword('item/stone_sword', '#a4a4a4', '#6d6d6d');

    this.drawItemSprite('item/leather_chestplate', (ctx) => {
      ctx.fillStyle = '#5a321b';
      ctx.fillRect(3, 3, 10, 10);
      ctx.fillStyle = '#8b4e2b';
      ctx.fillRect(4, 4, 8, 8);
      ctx.clearRect(6, 3, 4, 2);
      ctx.fillStyle = '#a8653d';
      ctx.fillRect(5, 5, 2, 5);
    });
  }

  private generateCrackTextures(): void {
    for (let stage = 0; stage < 10; stage++) {
      const c = document.createElement('canvas');
      c.width = 16;
      c.height = 16;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, 16, 16);

      const branchCount = 2 + stage * 2;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
      for (let b = 0; b < branchCount; b++) {
        let cx = 8;
        let cy = 8;
        const angle = hash2(b, stage, 211) * Math.PI * 2;
        const len = 2 + stage * 0.85;
        for (let step = 0; step < len; step++) {
          const jitter = (hash2(b * 10 + step, stage, 223) - 0.5) * 1.1;
          cx += Math.cos(angle + jitter) * 0.9;
          cy += Math.sin(angle + jitter) * 0.9;
          const pxX = Math.max(0, Math.min(15, Math.floor(cx)));
          const pxY = Math.max(0, Math.min(15, Math.floor(cy)));
          ctx.fillRect(pxX, pxY, 1, 1);
        }
      }

      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      this.crackTextures.push(tex);
    }
  }

  private generateAllItemIcons(): void {
    for (const block of BlockRegistry.getAllBlocks()) {
      if (!block.faceTextures) continue;
      this.iconCache.set(
        block.id,
        this.renderIsometricBlockIcon(block.faceTextures.top, block.faceTextures.south)
      );
    }

    for (const item of ItemRegistry.getAllNonBlockItems()) {
      const c = this.keyToCanvas.get(item.iconTextureKey) ?? this.tileCanvases.get(TileId.MISSING);
      if (c) {
        this.iconCache.set(item.id, c.toDataURL());
      }
    }
  }

  private renderIsometricBlockIcon(topKey: string, sideKey: string): string {
    const size = 48;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const topCanvas = this.keyToCanvas.get(topKey) ?? this.tileCanvases.get(TileId.MISSING);
    const sideCanvas = this.keyToCanvas.get(sideKey) ?? this.tileCanvases.get(TileId.MISSING);
    if (!topCanvas || !sideCanvas) return '';

    const cx = size / 2;
    const cy = size / 2 - 2;
    const w = 18;
    const h = 9;
    const depth = 20;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy - h);
    ctx.lineTo(cx + w, cy);
    ctx.lineTo(cx, cy + h);
    ctx.lineTo(cx - w, cy);
    ctx.closePath();
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.transform(w / 16, h / 16, -w / 16, h / 16, 0, -h);
    ctx.drawImage(topCanvas, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - w, cy);
    ctx.lineTo(cx, cy + h);
    ctx.lineTo(cx, cy + h + depth);
    ctx.lineTo(cx - w, cy + depth);
    ctx.closePath();
    ctx.clip();
    ctx.transform(w / 16, h / 16, 0, depth / 16, cx - w, cy);
    ctx.drawImage(sideCanvas, 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, 0, 16, 16);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy + h);
    ctx.lineTo(cx + w, cy);
    ctx.lineTo(cx + w, cy + depth);
    ctx.lineTo(cx, cy + h + depth);
    ctx.closePath();
    ctx.clip();
    ctx.transform(w / 16, -h / 16, 0, depth / 16, cx, cy + h);
    ctx.drawImage(sideCanvas, 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(0, 0, 16, 16);
    ctx.restore();

    return c.toDataURL();
  }

  public dispose(): void {
    this.atlasTexture.dispose();
    this.crackTextures.forEach((t) => t.dispose());
  }
}
