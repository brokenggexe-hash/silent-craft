export enum BlockId {
  AIR = 0,
  GRASS = 1,
  DIRT = 2,
  STONE = 3,
  SAND = 4,
  WATER = 5,
  OAK_LOG = 6,
  OAK_LEAVES = 7,
  BIRCH_LOG = 8,
  BIRCH_LEAVES = 9,
  OAK_PLANKS = 10,
  BIRCH_PLANKS = 11,
  COBBLESTONE = 12,
  CRAFTING_TABLE = 13,
  GLASS = 14,
  COAL_ORE = 15,
  IRON_ORE = 16,
  GRAVEL = 17,
  SNOW_GRASS = 18,
  BEDROCK = 19,
  // Non-placeable survival items (IDs >= 100 preserved for v1 save compatibility)
  STICK = 100,
  APPLE = 101,
  WOODEN_PICKAXE = 102,
  WOODEN_AXE = 103,
  STONE_PICKAXE = 104,
  WOODEN_SWORD = 105,
  STONE_SWORD = 106,
  COAL = 107,
  IRON_INGOT = 108,
  LEATHER_CHESTPLATE = 109,
}

export enum TileId {
  GRASS_TOP = 0,
  GRASS_SIDE = 1,
  DIRT = 2,
  STONE = 3,
  SAND = 4,
  WATER = 5,
  OAK_LOG_SIDE = 6,
  OAK_LOG_TOP = 7,
  OAK_LEAVES = 8,
  BIRCH_LOG_SIDE = 9,
  BIRCH_LOG_TOP = 10,
  BIRCH_LEAVES = 11,
  OAK_PLANKS = 12,
  BIRCH_PLANKS = 13,
  COBBLESTONE = 14,
  CRAFTING_TOP = 15,
  CRAFTING_SIDE = 16,
  GLASS = 17,
  COAL_ORE = 18,
  IRON_ORE = 19,
  GRAVEL = 20,
  SNOW_TOP = 21,
  SNOW_SIDE = 22,
  BEDROCK = 23,
  MISSING = 24,
}

export enum CameraMode {
  FIRST_PERSON = 0,
  THIRD_PERSON_BACK = 1,
  THIRD_PERSON_FRONT = 2,
}

export type GamePhase = 'title' | 'playing' | 'inventory' | 'paused' | 'dead';

export type SoundMaterial = 'grass' | 'dirt' | 'stone' | 'sand' | 'wood' | 'leaves' | 'water' | 'glass';

export type ToolKind = 'none' | 'pickaxe' | 'axe' | 'shovel' | 'sword';

export type CollisionKind = 'full' | 'none' | 'liquid';

export type ArmorSlotType = 'helmet' | 'chestplate' | 'leggings' | 'boots';

export interface BlockFaceTextures {
  top: string;
  bottom: string;
  north: string;
  south: string;
  east: string;
  west: string;
}

export interface BlockDropEntry {
  itemId: BlockId;
  count: number;
  chance?: number;
}

export interface BlockDefinition {
  id: BlockId;
  resourceId: string;
  name: string;
  isBlock: boolean;
  solid: boolean;
  transparent: boolean;
  isLiquid: boolean;
  collision: CollisionKind;
  hardness: number; // seconds to break by hand (-1 = unbreakable)
  requiresTool: boolean;
  minToolTier: number; // 0=hand, 1=wood, 2=stone, 3=iron
  preferredTool: ToolKind;
  dropId: BlockId;
  dropCount: number;
  drops: BlockDropEntry[];
  maxStack: number;
  soundMaterial: SoundMaterial;
  lightLevel?: number;
  flammable?: boolean;
  // Legacy tile mapping kept for compatibility + full 6-face string texture references
  tiles?: {
    top: TileId;
    bottom: TileId;
    side: TileId;
  };
  faceTextures?: BlockFaceTextures;
  foodRestore?: number;
  toolSpeedMultiplier?: number;
  toolKind?: ToolKind;
  tint?: string;
}

export type ItemCategory = 'block' | 'tool' | 'weapon' | 'armor' | 'food' | 'material';

export interface ItemDefinition {
  id: BlockId;
  resourceId: string;
  name: string;
  category: ItemCategory;
  iconTextureKey: string;
  assetFile: string;
  maxStack: number;
  placeBlockId?: BlockId;
  tool?: {
    kind: ToolKind;
    tier: number;
    speedMultiplier: number;
    maxDurability: number;
    attackDamage: number;
  };
  weapon?: {
    attackDamage: number;
    attackSpeed: number;
    maxDurability: number;
  };
  armor?: {
    slot: ArmorSlotType;
    defense: number;
    maxDurability: number;
  };
  food?: {
    hungerRestore: number;
    saturation: number;
  };
}

export type EntityCategory = 'player' | 'passive' | 'hostile';

export interface EntityDefinition {
  id: string;
  name: string;
  category: EntityCategory;
  maxHealth: number;
  moveSpeed: number;
  hitbox: { width: number; height: number };
  modelId: string;
  textureKey: string;
  assetFile: string;
  animations: {
    idle: string;
    walk: string;
    attack?: string;
  };
  aiBehavior: 'player_controlled' | 'wander_graze' | 'melee_chase';
  drops: { itemId: BlockId; min: number; max: number }[];
}

export interface TextureAssetDescriptor {
  key: string;
  tileId?: TileId;
  category: 'block' | 'item' | 'entity' | 'system';
  assetPath: string;
  animated?: boolean;
  frameCount?: number;
  frameTimeMs?: number;
  isCustom?: boolean;
  isMissingFallback?: boolean;
}

export interface TexturePackManifest {
  name: string;
  version: string;
  description?: string;
  textures: Record<string, string>; // key -> relative path or data URL
  animations?: Record<string, { frameTimeMs: number; frames: number }>;
}

export interface InventorySlot {
  id: BlockId;
  count: number;
  durability?: number;
}

export interface CraftingRecipe {
  id: string;
  width: number;
  height: number;
  pattern: (BlockId | null)[];
  shapeless?: boolean;
  result: InventorySlot;
}

export interface GameSettings {
  renderDistance: number; // chunk radius (3..8)
  fov: number; // 60..100
  sensitivity: number; // 0.3..2.0
  volume: number; // 0..1
  muted: boolean;
  showCoords: boolean;
}

export interface RaycastHit {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  blockId: BlockId;
  distance: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  health: number; // 0..20
  hunger: number; // 0..20
  xpProgress: number; // 0..1
  xpLevel: number;
  hotbar: (InventorySlot | null)[];
  selectedSlot: number;
  inventory: (InventorySlot | null)[];
  craftingGrid: (InventorySlot | null)[];
  craftingOutput: InventorySlot | null;
  craftingSize: 2 | 3;
  playerPos: { x: number; y: number; z: number };
  facingLabel: string;
  biomeLabel: string;
  timeOfDay: number; // 0..1 (0.25 = noon, 0.75 = midnight)
  dayCount: number;
  isUnderwater: boolean;
  cameraMode: CameraMode;
  targetBlock: { name: string; x: number; y: number; z: number } | null;
  breakProgress: number; // 0..1
  loadedChunks: number;
  pointerLocked: boolean;
  lastSavedAt: number | null;
  activePackName: string;
}

export interface SaveData {
  version: number;
  seed: number;
  savedAt: number;
  idPalette?: Record<string, number>;
  player: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    health: number;
    hunger: number;
    xpLevel: number;
    xpProgress: number;
    selectedSlot: number;
  };
  timeOfDay: number;
  dayCount: number;
  inventory: (InventorySlot | null)[];
  modifiedBlocks: [string, number][]; // ["x,y,z", BlockId]
}
