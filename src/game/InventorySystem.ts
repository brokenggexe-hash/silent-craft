import { ItemRegistry } from './ItemRegistry';
import { BlockId, CraftingRecipe, InventorySlot } from './types';

export const HOTBAR_SIZE = 9;
export const INVENTORY_SIZE = 36; // 0..8 hotbar, 9..35 main

const RECIPES: CraftingRecipe[] = [
  {
    id: 'oak_planks',
    width: 1,
    height: 1,
    pattern: [BlockId.OAK_LOG],
    shapeless: true,
    result: { id: BlockId.OAK_PLANKS, count: 4 },
  },
  {
    id: 'birch_planks',
    width: 1,
    height: 1,
    pattern: [BlockId.BIRCH_LOG],
    shapeless: true,
    result: { id: BlockId.BIRCH_PLANKS, count: 4 },
  },
  {
    id: 'sticks_oak',
    width: 1,
    height: 2,
    pattern: [BlockId.OAK_PLANKS, BlockId.OAK_PLANKS],
    result: { id: BlockId.STICK, count: 4 },
  },
  {
    id: 'sticks_birch',
    width: 1,
    height: 2,
    pattern: [BlockId.BIRCH_PLANKS, BlockId.BIRCH_PLANKS],
    result: { id: BlockId.STICK, count: 4 },
  },
  {
    id: 'crafting_table_oak',
    width: 2,
    height: 2,
    pattern: [
      BlockId.OAK_PLANKS,
      BlockId.OAK_PLANKS,
      BlockId.OAK_PLANKS,
      BlockId.OAK_PLANKS,
    ],
    result: { id: BlockId.CRAFTING_TABLE, count: 1 },
  },
  {
    id: 'crafting_table_birch',
    width: 2,
    height: 2,
    pattern: [
      BlockId.BIRCH_PLANKS,
      BlockId.BIRCH_PLANKS,
      BlockId.BIRCH_PLANKS,
      BlockId.BIRCH_PLANKS,
    ],
    result: { id: BlockId.CRAFTING_TABLE, count: 1 },
  },
  {
    id: 'glass_from_sand',
    width: 2,
    height: 1,
    pattern: [BlockId.SAND, BlockId.SAND],
    result: { id: BlockId.GLASS, count: 2 },
  },
  {
    id: 'wooden_pickaxe',
    width: 3,
    height: 3,
    pattern: [
      BlockId.OAK_PLANKS,
      BlockId.OAK_PLANKS,
      BlockId.OAK_PLANKS,
      null,
      BlockId.STICK,
      null,
      null,
      BlockId.STICK,
      null,
    ],
    result: { id: BlockId.WOODEN_PICKAXE, count: 1 },
  },
  {
    id: 'stone_pickaxe',
    width: 3,
    height: 3,
    pattern: [
      BlockId.COBBLESTONE,
      BlockId.COBBLESTONE,
      BlockId.COBBLESTONE,
      null,
      BlockId.STICK,
      null,
      null,
      BlockId.STICK,
      null,
    ],
    result: { id: BlockId.STONE_PICKAXE, count: 1 },
  },
  {
    id: 'wooden_axe',
    width: 2,
    height: 3,
    pattern: [
      BlockId.OAK_PLANKS,
      BlockId.OAK_PLANKS,
      BlockId.OAK_PLANKS,
      BlockId.STICK,
      null,
      BlockId.STICK,
    ],
    result: { id: BlockId.WOODEN_AXE, count: 1 },
  },
  {
    id: 'wooden_sword',
    width: 1,
    height: 3,
    pattern: [BlockId.OAK_PLANKS, BlockId.OAK_PLANKS, BlockId.STICK],
    result: { id: BlockId.WOODEN_SWORD, count: 1 },
  },
  {
    id: 'stone_sword',
    width: 1,
    height: 3,
    pattern: [BlockId.COBBLESTONE, BlockId.COBBLESTONE, BlockId.STICK],
    result: { id: BlockId.STONE_SWORD, count: 1 },
  },
];

export class InventorySystem {
  public slots: (InventorySlot | null)[] = new Array(INVENTORY_SIZE).fill(null);
  public selectedSlot = 0;
  public craftingGrid: (InventorySlot | null)[] = new Array(9).fill(null);
  public craftingSize: 2 | 3 = 2;

  constructor(initialSlots?: (InventorySlot | null)[]) {
    if (initialSlots && initialSlots.length === INVENTORY_SIZE) {
      this.slots = initialSlots.map((s) => (s ? { ...s } : null));
    } else {
      // Slot 0 starts empty so the iconic voxel hand is visible at spawn;
      // starter survival pickaxe & apples sit ready in hotbar slots 2 and 9.
      this.slots[1] = {
        id: BlockId.WOODEN_PICKAXE,
        count: 1,
        durability: ItemRegistry.getMaxDurability(BlockId.WOODEN_PICKAXE),
      };
      this.slots[8] = { id: BlockId.APPLE, count: 3 };
    }
  }

  public getHotbar(): (InventorySlot | null)[] {
    return this.slots.slice(0, HOTBAR_SIZE);
  }

  public getSelectedItem(): InventorySlot | null {
    return this.slots[this.selectedSlot] ?? null;
  }

  public selectSlot(index: number): void {
    this.selectedSlot = ((index % HOTBAR_SIZE) + HOTBAR_SIZE) % HOTBAR_SIZE;
  }

  public addItem(id: BlockId, count: number, durability?: number): number {
    if (id === BlockId.AIR || count <= 0) return count;
    const maxStack = ItemRegistry.getMaxStack(id);
    const defaultDur = durability ?? ItemRegistry.getMaxDurability(id);
    let remaining = count;

    // 1. Merge into existing stacks (hotbar first, then storage)
    for (let i = 0; i < INVENTORY_SIZE && remaining > 0; i++) {
      const slot = this.slots[i];
      if (slot && slot.id === id && slot.count < maxStack) {
        const add = Math.min(remaining, maxStack - slot.count);
        slot.count += add;
        remaining -= add;
      }
    }

    // 2. Fill empty slots
    for (let i = 0; i < INVENTORY_SIZE && remaining > 0; i++) {
      if (!this.slots[i]) {
        const add = Math.min(remaining, maxStack);
        this.slots[i] = defaultDur !== undefined ? { id, count: add, durability: defaultDur } : { id, count: add };
        remaining -= add;
      }
    }

    return remaining;
  }

  public damageSelectedTool(amount = 1): boolean {
    if (amount <= 0) return false;
    const slot = this.slots[this.selectedSlot];
    if (!slot || slot.durability === undefined) return false;
    slot.durability -= amount;
    if (slot.durability <= 0) {
      this.slots[this.selectedSlot] = null;
      return true;
    }
    return false;
  }

  public consumeSelected(amount = 1): boolean {
    const slot = this.slots[this.selectedSlot];
    if (!slot || slot.count < amount) return false;
    slot.count -= amount;
    if (slot.count <= 0) {
      this.slots[this.selectedSlot] = null;
    }
    return true;
  }

  public swapOrMergeSlots(fromIdx: number, toIdx: number): void {
    if (fromIdx === toIdx) return;
    const a = this.slots[fromIdx];
    const b = this.slots[toIdx];
    if (!a) return;

    if (b && b.id === a.id) {
      const maxStack = ItemRegistry.getMaxStack(a.id);
      const move = Math.min(a.count, maxStack - b.count);
      if (move > 0) {
        b.count += move;
        a.count -= move;
        if (a.count <= 0) this.slots[fromIdx] = null;
        return;
      }
    }

    this.slots[fromIdx] = b;
    this.slots[toIdx] = a;
  }

  public quickMoveSlot(idx: number): void {
    const slot = this.slots[idx];
    if (!slot) return;
    const isHotbar = idx < HOTBAR_SIZE;
    const start = isHotbar ? HOTBAR_SIZE : 0;
    const end = isHotbar ? INVENTORY_SIZE : HOTBAR_SIZE;
    const maxStack = ItemRegistry.getMaxStack(slot.id);

    for (let i = start; i < end && slot.count > 0; i++) {
      const target = this.slots[i];
      if (target && target.id === slot.id && target.count < maxStack) {
        const add = Math.min(slot.count, maxStack - target.count);
        target.count += add;
        slot.count -= add;
      }
    }
    for (let i = start; i < end && slot.count > 0; i++) {
      if (!this.slots[i]) {
        this.slots[i] = { ...slot };
        slot.count = 0;
      }
    }
    if (slot.count <= 0) {
      this.slots[idx] = null;
    }
  }

  public moveSlotToCrafting(invIdx: number, craftIdx: number, amount?: number): void {
    const src = this.slots[invIdx];
    if (!src) return;
    const take = amount ? Math.min(amount, src.count) : src.count;
    const dst = this.craftingGrid[craftIdx];

    if (!dst) {
      this.craftingGrid[craftIdx] =
        src.durability !== undefined
          ? { id: src.id, count: take, durability: src.durability }
          : { id: src.id, count: take };
      src.count -= take;
      if (src.count <= 0) this.slots[invIdx] = null;
    } else if (dst.id === src.id) {
      const maxStack = ItemRegistry.getMaxStack(dst.id);
      const add = Math.min(take, maxStack - dst.count);
      dst.count += add;
      src.count -= add;
      if (src.count <= 0) this.slots[invIdx] = null;
    }
  }

  public returnCraftingSlotToInventory(craftIdx: number): void {
    const slot = this.craftingGrid[craftIdx];
    if (!slot) return;
    const rem = this.addItem(slot.id, slot.count);
    if (rem === 0) {
      this.craftingGrid[craftIdx] = null;
    } else {
      slot.count = rem;
    }
  }

  public returnAllCraftingToInventory(): void {
    for (let i = 0; i < this.craftingGrid.length; i++) {
      this.returnCraftingSlotToInventory(i);
    }
  }

  public getCraftingOutput(): InventorySlot | null {
    const size = this.craftingSize;
    // Extract bounding box of non-null items in the active size x size grid
    let minR: number = size;
    let maxR = -1;
    let minC: number = size;
    let maxC = -1;
    const nonNullIds: BlockId[] = [];

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const s = this.craftingGrid[r * 3 + c];
        if (s && s.count > 0) {
          minR = Math.min(minR, r);
          maxR = Math.max(maxR, r);
          minC = Math.min(minC, c);
          maxC = Math.max(maxC, c);
          nonNullIds.push(s.id);
        }
      }
    }

    if (nonNullIds.length === 0) return null;

    const w = maxC - minC + 1;
    const h = maxR - minR + 1;

    for (const recipe of RECIPES) {
      if (recipe.shapeless) {
        if (nonNullIds.length === recipe.pattern.length) {
          const sortedA = [...nonNullIds].sort();
          const sortedB = [...recipe.pattern].filter((x): x is BlockId => x !== null).sort();
          if (sortedA.every((v, idx) => v === sortedB[idx])) {
            return { ...recipe.result };
          }
        }
        continue;
      }

      if (recipe.width !== w || recipe.height !== h) continue;
      let match = true;
      for (let r = 0; r < h && match; r++) {
        for (let c = 0; c < w && match; c++) {
          const expected = recipe.pattern[r * recipe.width + c];
          const actual = this.craftingGrid[(minR + r) * 3 + (minC + c)]?.id ?? null;
          if (expected !== actual) {
            match = false;
          }
        }
      }
      if (match) return { ...recipe.result };
    }

    return null;
  }

  public craftOutput(craftAll = false): boolean {
    const out = this.getCraftingOutput();
    if (!out) return false;

    const loops = craftAll ? 64 : 1;
    let craftedAny = false;

    for (let n = 0; n < loops; n++) {
      const currentOut = this.getCraftingOutput();
      if (!currentOut) break;
      const leftover = this.addItem(currentOut.id, currentOut.count);
      if (leftover > 0) break;

      for (let i = 0; i < 9; i++) {
        const slot = this.craftingGrid[i];
        if (slot) {
          slot.count -= 1;
          if (slot.count <= 0) {
            this.craftingGrid[i] = null;
          }
        }
      }
      craftedAny = true;
    }

    return craftedAny;
  }

  public serialize(): (InventorySlot | null)[] {
    return this.slots.map((s) => (s ? { ...s } : null));
  }
}
