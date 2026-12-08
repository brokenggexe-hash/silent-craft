import { BlockRegistry } from '../BlockRegistry';
import { ItemRegistry } from '../ItemRegistry';
import { ArmorSlotType, BlockId, EntityDefinition, InventorySlot } from '../types';

/**
 * Phase 2 — Game System Preparation Contracts
 * Clean architectural interfaces and starter data tables for upcoming gameplay expansions:
 * 1. Full block catalog extensions
 * 2. Tools & weapons evaluation
 * 3. Armor & equipment loadouts
 * 4. Crafting & smelting pipelines
 * 5. Mob spawning & AI hooks
 * 6. Biomes & procedural structures
 * 7. Multiplayer state synchronization protocol
 */

// 1. Full Block Catalog Extension Contract
export interface BlockBehaviorHook {
  blockId: BlockId;
  onInteract?: (wx: number, wy: number, wz: number) => void;
  onRandomTick?: (wx: number, wy: number, wz: number) => void;
  lightEmission?: number;
}

export const BLOCK_BEHAVIOR_REGISTRY: BlockBehaviorHook[] = [
  { blockId: BlockId.CRAFTING_TABLE },
];

// 2. Tools & Weapons Effectiveness Contract
export interface ToolEffectivenessResult {
  speedMultiplier: number;
  canHarvestDrops: boolean;
  durabilityCost: number;
  attackDamage: number;
}

export function evaluateToolEffectiveness(heldId: BlockId | null, targetBlockId: BlockId): ToolEffectivenessResult {
  const blockDef = BlockRegistry.get(targetBlockId);
  const itemDef = heldId ? ItemRegistry.get(heldId) : undefined;

  const toolTier = itemDef?.tool?.tier ?? 0;
  const toolKind = itemDef?.tool?.kind ?? 'none';
  const matchesPreferred = toolKind !== 'none' && toolKind === blockDef.preferredTool;
  const speedMultiplier = matchesPreferred && itemDef?.tool ? itemDef.tool.speedMultiplier : 1.0;

  // Hand mining still allows gathering basic blocks; stone/ore require matching tier for full yield speed
  const canHarvestDrops = !blockDef.requiresTool || toolTier >= blockDef.minToolTier;
  const attackDamage = itemDef?.weapon?.attackDamage ?? itemDef?.tool?.attackDamage ?? 1;
  const durabilityCost = itemDef?.tool || itemDef?.weapon ? 1 : 0;

  return {
    speedMultiplier,
    canHarvestDrops,
    durabilityCost,
    attackDamage,
  };
}

// 3. Armor & Equipment Contract
export type ArmorEquipmentState = Record<ArmorSlotType, InventorySlot | null>;

export const DEFAULT_ARMOR_LOADOUT: ArmorEquipmentState = {
  helmet: null,
  chestplate: null,
  leggings: null,
  boots: null,
};

export function computeArmorDefense(loadout: ArmorEquipmentState): number {
  let total = 0;
  for (const slot of Object.values(loadout)) {
    if (!slot) continue;
    const def = ItemRegistry.get(slot.id);
    if (def?.armor) {
      total += def.armor.defense;
    }
  }
  return total;
}

// 4. Crafting & Smelting Contract
export interface SmeltingRecipe {
  id: string;
  inputId: BlockId;
  outputId: BlockId;
  outputCount: number;
  cookTimeSeconds: number;
  xpReward: number;
}

export interface FurnaceRuntimeState {
  inputSlot: InventorySlot | null;
  fuelSlot: InventorySlot | null;
  outputSlot: InventorySlot | null;
  burnRemainingSec: number;
  cookProgressSec: number;
}

export const SMELTING_RECIPES: SmeltingRecipe[] = [
  {
    id: 'smelt_iron_ore',
    inputId: BlockId.IRON_ORE,
    outputId: BlockId.IRON_INGOT,
    outputCount: 1,
    cookTimeSeconds: 8,
    xpReward: 0.7,
  },
  {
    id: 'smelt_sand_glass',
    inputId: BlockId.SAND,
    outputId: BlockId.GLASS,
    outputCount: 1,
    cookTimeSeconds: 6,
    xpReward: 0.2,
  },
  {
    id: 'smelt_oak_charcoal',
    inputId: BlockId.OAK_LOG,
    outputId: BlockId.COAL,
    outputCount: 1,
    cookTimeSeconds: 6,
    xpReward: 0.15,
  },
  {
    id: 'smelt_birch_charcoal',
    inputId: BlockId.BIRCH_LOG,
    outputId: BlockId.COAL,
    outputCount: 1,
    cookTimeSeconds: 6,
    xpReward: 0.15,
  },
];

// 5. Mob Spawning & AI Contract
export interface MobSpawnRule {
  entityId: string;
  minLight: number;
  maxLight: number;
  spawnBlocks: BlockId[];
  maxGroupSize: number;
  weight: number;
}

export interface AIBehaviorContext {
  dt: number;
  playerPos: { x: number; y: number; z: number };
  timeOfDay: number;
}

export interface MobSpawnerContract {
  readonly rules: MobSpawnRule[];
  tick(ctx: AIBehaviorContext): void;
  getActiveEntityCount(): number;
  registerBehavior?(def: EntityDefinition): void;
}

export const DEFAULT_SPAWN_RULES: MobSpawnRule[] = [
  {
    entityId: 'silentcraft:sheep',
    minLight: 9,
    maxLight: 15,
    spawnBlocks: [BlockId.GRASS],
    maxGroupSize: 3,
    weight: 12,
  },
  {
    entityId: 'silentcraft:stalker',
    minLight: 0,
    maxLight: 7,
    spawnBlocks: [BlockId.GRASS, BlockId.DIRT, BlockId.STONE],
    maxGroupSize: 2,
    weight: 8,
  },
];

// 6. Biomes & Structures Contract
export interface BiomeDefinition {
  id: string;
  name: string;
  surfaceBlock: BlockId;
  subsurfaceBlock: BlockId;
  treeDensity: number;
  temperature: number;
  precipitation: number;
}

export interface StructureBlueprint {
  id: string;
  name: string;
  width: number;
  height: number;
  depth: number;
  blocks: { dx: number; dy: number; dz: number; blockId: BlockId }[];
}

export const BIOME_CATALOG: BiomeDefinition[] = [
  {
    id: 'silentcraft:plains',
    name: 'Plains',
    surfaceBlock: BlockId.GRASS,
    subsurfaceBlock: BlockId.DIRT,
    treeDensity: 0.08,
    temperature: 0.8,
    precipitation: 0.4,
  },
  {
    id: 'silentcraft:forest',
    name: 'Oak Forest',
    surfaceBlock: BlockId.GRASS,
    subsurfaceBlock: BlockId.DIRT,
    treeDensity: 0.65,
    temperature: 0.7,
    precipitation: 0.7,
  },
  {
    id: 'silentcraft:birch_forest',
    name: 'Birch Woods',
    surfaceBlock: BlockId.GRASS,
    subsurfaceBlock: BlockId.DIRT,
    treeDensity: 0.6,
    temperature: 0.65,
    precipitation: 0.6,
  },
  {
    id: 'silentcraft:river',
    name: 'Riverbank',
    surfaceBlock: BlockId.SAND,
    subsurfaceBlock: BlockId.GRAVEL,
    treeDensity: 0.05,
    temperature: 0.6,
    precipitation: 0.8,
  },
  {
    id: 'silentcraft:snowy_peaks',
    name: 'Snowy Peaks',
    surfaceBlock: BlockId.SNOW_GRASS,
    subsurfaceBlock: BlockId.STONE,
    treeDensity: 0.1,
    temperature: 0.05,
    precipitation: 0.9,
  },
];

// 7. Multiplayer Synchronization Protocol Contract (not active until server transport is connected)
export interface WorldSnapshotPacket {
  type: 'world_snapshot';
  seed: number;
  timeOfDay: number;
  dayCount: number;
  modifiedBlocks: [string, number][];
}

export interface BlockDeltaPacket {
  type: 'block_delta';
  x: number;
  y: number;
  z: number;
  blockId: BlockId;
  actorId: string;
  seq: number;
}

export interface PlayerStatePacket {
  type: 'player_state';
  playerId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  heldItemId: BlockId;
}

export interface EntitySyncPacket {
  type: 'entity_sync';
  entityInstanceId: string;
  entityDefId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  health: number;
}

export interface NetworkSyncProtocol {
  readonly isConnected: boolean;
  sendBlockDelta(packet: BlockDeltaPacket): void;
  sendPlayerState(packet: PlayerStatePacket): void;
  onPacket(handler: (packet: WorldSnapshotPacket | BlockDeltaPacket | PlayerStatePacket | EntitySyncPacket) => void): () => void;
}
