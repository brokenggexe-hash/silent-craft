import { BlockRegistry } from './BlockRegistry';
import { BlockId, ItemDefinition } from './types';

const ITEM_DEFS: Partial<Record<BlockId, ItemDefinition>> = {
  [BlockId.STICK]: {
    id: BlockId.STICK,
    resourceId: 'silentcraft:stick',
    name: 'Stick',
    category: 'material',
    iconTextureKey: 'item/stick',
    assetFile: 'assets/textures/item/stick.png',
    maxStack: 64,
  },
  [BlockId.APPLE]: {
    id: BlockId.APPLE,
    resourceId: 'silentcraft:apple',
    name: 'Apple',
    category: 'food',
    iconTextureKey: 'item/apple',
    assetFile: 'assets/textures/item/apple.png',
    maxStack: 64,
    food: { hungerRestore: 4, saturation: 2.4 },
  },
  [BlockId.COAL]: {
    id: BlockId.COAL,
    resourceId: 'silentcraft:coal',
    name: 'Coal',
    category: 'material',
    iconTextureKey: 'item/coal',
    assetFile: 'assets/textures/item/coal.png',
    maxStack: 64,
  },
  [BlockId.IRON_INGOT]: {
    id: BlockId.IRON_INGOT,
    resourceId: 'silentcraft:iron_ingot',
    name: 'Iron Ingot',
    category: 'material',
    iconTextureKey: 'item/iron_ingot',
    assetFile: 'assets/textures/item/iron_ingot.png',
    maxStack: 64,
  },
  [BlockId.WOODEN_PICKAXE]: {
    id: BlockId.WOODEN_PICKAXE,
    resourceId: 'silentcraft:wooden_pickaxe',
    name: 'Wooden Pickaxe',
    category: 'tool',
    iconTextureKey: 'item/wooden_pickaxe',
    assetFile: 'assets/textures/item/wooden_pickaxe.png',
    maxStack: 1,
    tool: {
      kind: 'pickaxe',
      tier: 1,
      speedMultiplier: 2.8,
      maxDurability: 59,
      attackDamage: 2,
    },
  },
  [BlockId.WOODEN_AXE]: {
    id: BlockId.WOODEN_AXE,
    resourceId: 'silentcraft:wooden_axe',
    name: 'Wooden Axe',
    category: 'tool',
    iconTextureKey: 'item/wooden_axe',
    assetFile: 'assets/textures/item/wooden_axe.png',
    maxStack: 1,
    tool: {
      kind: 'axe',
      tier: 1,
      speedMultiplier: 2.6,
      maxDurability: 59,
      attackDamage: 4,
    },
  },
  [BlockId.STONE_PICKAXE]: {
    id: BlockId.STONE_PICKAXE,
    resourceId: 'silentcraft:stone_pickaxe',
    name: 'Stone Pickaxe',
    category: 'tool',
    iconTextureKey: 'item/stone_pickaxe',
    assetFile: 'assets/textures/item/stone_pickaxe.png',
    maxStack: 1,
    tool: {
      kind: 'pickaxe',
      tier: 2,
      speedMultiplier: 4.5,
      maxDurability: 131,
      attackDamage: 3,
    },
  },
  [BlockId.WOODEN_SWORD]: {
    id: BlockId.WOODEN_SWORD,
    resourceId: 'silentcraft:wooden_sword',
    name: 'Wooden Sword',
    category: 'weapon',
    iconTextureKey: 'item/wooden_sword',
    assetFile: 'assets/textures/item/wooden_sword.png',
    maxStack: 1,
    weapon: {
      attackDamage: 4,
      attackSpeed: 1.6,
      maxDurability: 59,
    },
  },
  [BlockId.STONE_SWORD]: {
    id: BlockId.STONE_SWORD,
    resourceId: 'silentcraft:stone_sword',
    name: 'Stone Sword',
    category: 'weapon',
    iconTextureKey: 'item/stone_sword',
    assetFile: 'assets/textures/item/stone_sword.png',
    maxStack: 1,
    weapon: {
      attackDamage: 5,
      attackSpeed: 1.6,
      maxDurability: 131,
    },
  },
  [BlockId.LEATHER_CHESTPLATE]: {
    id: BlockId.LEATHER_CHESTPLATE,
    resourceId: 'silentcraft:leather_chestplate',
    name: 'Leather Tunic',
    category: 'armor',
    iconTextureKey: 'item/leather_chestplate',
    assetFile: 'assets/textures/item/leather_chestplate.png',
    maxStack: 1,
    armor: {
      slot: 'chestplate',
      defense: 3,
      maxDurability: 80,
    },
  },
};

export class ItemRegistry {
  static get(id: BlockId): ItemDefinition | undefined {
    const explicit = ITEM_DEFS[id];
    if (explicit) return explicit;

    if (BlockRegistry.isBlock(id)) {
      const block = BlockRegistry.get(id);
      const faceTex = block.faceTextures?.south ?? block.faceTextures?.top ?? 'system/missing';
      return {
        id: block.id,
        resourceId: block.resourceId,
        name: block.name,
        category: 'block',
        iconTextureKey: faceTex,
        assetFile: `assets/textures/${faceTex}.png`,
        maxStack: block.maxStack,
        placeBlockId: block.id,
      };
    }

    return undefined;
  }

  static getName(id: BlockId): string {
    return this.get(id)?.name ?? BlockRegistry.get(id).name;
  }

  static getMaxStack(id: BlockId): number {
    return this.get(id)?.maxStack ?? 64;
  }

  static getMaxDurability(id: BlockId): number | undefined {
    const item = this.get(id);
    return item?.tool?.maxDurability ?? item?.weapon?.maxDurability ?? item?.armor?.maxDurability;
  }

  static getAllNonBlockItems(): ItemDefinition[] {
    return Object.values(ITEM_DEFS).filter((d): d is ItemDefinition => Boolean(d));
  }

  static getAllItems(): ItemDefinition[] {
    const blockItems = BlockRegistry.getAllBlocks()
      .map((b) => this.get(b.id))
      .filter((d): d is ItemDefinition => Boolean(d));
    return [...blockItems, ...this.getAllNonBlockItems()];
  }
}
