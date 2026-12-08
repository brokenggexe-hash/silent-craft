import { BlockRegistry } from './BlockRegistry';
import { ItemRegistry } from './ItemRegistry';
import { BlockId, InventorySlot, SaveData } from './types';

export const CURRENT_SAVE_VERSION = 2;

/**
 * Legacy v1 numeric ID -> canonical resourceId mapping.
 * Ensures worlds created on initial release migrate safely even if numeric IDs change later.
 */
export const LEGACY_V1_RESOURCE_MAP: Record<number, string> = {
  0: 'silentcraft:air',
  1: 'silentcraft:grass_block',
  2: 'silentcraft:dirt',
  3: 'silentcraft:stone',
  4: 'silentcraft:sand',
  5: 'silentcraft:water',
  6: 'silentcraft:oak_log',
  7: 'silentcraft:oak_leaves',
  8: 'silentcraft:birch_log',
  9: 'silentcraft:birch_leaves',
  10: 'silentcraft:oak_planks',
  11: 'silentcraft:birch_planks',
  12: 'silentcraft:cobblestone',
  13: 'silentcraft:crafting_table',
  14: 'silentcraft:glass',
  15: 'silentcraft:coal_ore',
  16: 'silentcraft:iron_ore',
  17: 'silentcraft:gravel',
  18: 'silentcraft:snowy_grass',
  19: 'silentcraft:bedrock',
  100: 'silentcraft:stick',
  101: 'silentcraft:apple',
  102: 'silentcraft:wooden_pickaxe',
  103: 'silentcraft:wooden_axe',
  104: 'silentcraft:stone_pickaxe',
};

export function buildIdPalette(): Record<string, number> {
  const palette: Record<string, number> = {
    'silentcraft:air': BlockId.AIR,
  };
  for (const block of BlockRegistry.getAllBlocks()) {
    palette[block.resourceId] = block.id;
  }
  for (const item of ItemRegistry.getAllNonBlockItems()) {
    palette[item.resourceId] = item.id;
  }
  return palette;
}

function buildResourceLookup(): Map<string, BlockId> {
  const map = new Map<string, BlockId>();
  map.set('silentcraft:air', BlockId.AIR);
  for (const block of BlockRegistry.getAllBlocks()) {
    map.set(block.resourceId, block.id);
  }
  for (const item of ItemRegistry.getAllNonBlockItems()) {
    map.set(item.resourceId, item.id);
  }
  return map;
}

function resolveNumericId(
  legacyNum: number,
  sourceNumToRes: Map<number, string>,
  resToCurrentId: Map<string, BlockId>
): BlockId {
  const resId = sourceNumToRes.get(legacyNum);
  if (resId) {
    const mapped = resToCurrentId.get(resId);
    if (mapped !== undefined) return mapped;
  }
  // Fallback: if the numeric ID still corresponds to a registered block/item, preserve it
  if (BlockRegistry.isBlock(legacyNum as BlockId) || ItemRegistry.get(legacyNum as BlockId)) {
    return legacyNum as BlockId;
  }
  return BlockId.AIR;
}

export function migrateSaveData(raw: SaveData): SaveData {
  const currentPalette = buildIdPalette();
  const resToCurrentId = buildResourceLookup();

  const sourceNumToRes = new Map<number, string>();
  if ((raw.version ?? 1) <= 1 || !raw.idPalette) {
    for (const [numStr, resId] of Object.entries(LEGACY_V1_RESOURCE_MAP)) {
      sourceNumToRes.set(Number(numStr), resId);
    }
  } else {
    for (const [resId, numId] of Object.entries(raw.idPalette)) {
      sourceNumToRes.set(numId, resId);
    }
  }

  const migratedBlocks: [string, number][] = [];
  if (Array.isArray(raw.modifiedBlocks)) {
    for (const [coordKey, oldId] of raw.modifiedBlocks) {
      const nextId = resolveNumericId(oldId, sourceNumToRes, resToCurrentId);
      migratedBlocks.push([coordKey, nextId]);
    }
  }

  const migratedInventory: (InventorySlot | null)[] = Array.isArray(raw.inventory)
    ? raw.inventory.map((slot) => {
        if (!slot || slot.count <= 0) return null;
        const nextId = resolveNumericId(slot.id, sourceNumToRes, resToCurrentId);
        if (nextId === BlockId.AIR) return null;
        const maxDur = ItemRegistry.getMaxDurability(nextId);
        return {
          id: nextId,
          count: Math.min(slot.count, ItemRegistry.getMaxStack(nextId)),
          durability: slot.durability ?? maxDur,
        };
      })
    : [];

  return {
    version: CURRENT_SAVE_VERSION,
    seed: raw.seed,
    savedAt: raw.savedAt ?? Date.now(),
    idPalette: currentPalette,
    player: {
      x: raw.player.x,
      y: raw.player.y,
      z: raw.player.z,
      yaw: raw.player.yaw ?? 0,
      pitch: raw.player.pitch ?? 0,
      health: raw.player.health ?? 20,
      hunger: raw.player.hunger ?? 20,
      xpLevel: raw.player.xpLevel ?? 0,
      xpProgress: raw.player.xpProgress ?? 0,
      selectedSlot: raw.player.selectedSlot ?? 0,
    },
    timeOfDay: raw.timeOfDay ?? 0.24,
    dayCount: raw.dayCount ?? 1,
    inventory: migratedInventory,
    modifiedBlocks: migratedBlocks,
  };
}
