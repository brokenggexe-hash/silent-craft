import React, { useState } from 'react';
import { ItemRegistry } from '../game/ItemRegistry';
import { BlockId, HudSnapshot, InventorySlot } from '../game/types';
import { PlayerAvatarPortrait, RecipeBookIcon } from './PixelIcons';

interface InventoryModalProps {
  snapshot: HudSnapshot;
  craftingSize: 2 | 3;
  selectedCursorSlot: number | null;
  getItemIcon: (id: BlockId) => string;
  onInventoryClick: (idx: number, rightClick: boolean, shiftKey: boolean) => void;
  onCraftingClick: (craftIdx: number, rightClick: boolean) => void;
  onOutputClick: (craftAll: boolean) => void;
  onClose: () => void;
}

const RECIPE_GUIDE = [
  { name: 'Oak Planks (x4)', ingredients: '1 Oak Log' },
  { name: 'Birch Planks (x4)', ingredients: '1 Birch Log' },
  { name: 'Sticks (x4)', ingredients: '2 Planks (vertical)' },
  { name: 'Crafting Table', ingredients: '2x2 Planks' },
  { name: 'Glass (x2)', ingredients: '2 Sand (horizontal)' },
  { name: 'Wooden Pickaxe', ingredients: '3 Planks top + 2 Sticks (3x3)' },
  { name: 'Stone Pickaxe', ingredients: '3 Cobble top + 2 Sticks (3x3)' },
  { name: 'Wooden Axe', ingredients: '3 Planks + 2 Sticks (3x3)' },
  { name: 'Wooden Sword', ingredients: '2 Planks + 1 Stick (vertical 3x3)' },
  { name: 'Stone Sword', ingredients: '2 Cobble + 1 Stick (vertical 3x3)' },
];

export const InventoryModal: React.FC<InventoryModalProps> = ({
  snapshot,
  craftingSize,
  selectedCursorSlot,
  getItemIcon,
  onInventoryClick,
  onCraftingClick,
  onOutputClick,
  onClose,
}) => {
  const [showGuide, setShowGuide] = useState(false);
  const [hoverName, setHoverName] = useState<string>('');

  const renderSlot = (
    slot: InventorySlot | null,
    key: number | string,
    isSelected: boolean,
    onClick: (e: React.MouseEvent) => void,
    onContextMenu: (e: React.MouseEvent) => void
  ) => {
    const icon = slot ? getItemIcon(slot.id) : '';
    const itemName = slot ? ItemRegistry.getName(slot.id) : '';
    const maxDur = slot ? ItemRegistry.getMaxDurability(slot.id) : undefined;
    const durRatio =
      slot && slot.durability !== undefined && maxDur
        ? Math.max(0, Math.min(1, slot.durability / maxDur))
        : null;
    return (
      <button
        key={key}
        type="button"
        onClick={onClick}
        onContextMenu={onContextMenu}
        onMouseEnter={() => setHoverName(itemName)}
        onMouseLeave={() => setHoverName('')}
        className="relative w-10 h-10 mc-slot flex items-center justify-center focus:outline-none"
        style={
          isSelected
            ? { outline: '2px solid #facc15', outlineOffset: '-2px', backgroundColor: '#a8a8a8' }
            : undefined
        }
      >
        {slot && icon && (
          <img
            src={icon}
            alt={itemName}
            className="w-7 h-7 pixelated pointer-events-none"
            draggable={false}
          />
        )}
        {slot && slot.count > 1 && (
          <span className="absolute bottom-0.5 right-0.5 text-[11px] font-bold text-white mc-shadow tabular-nums leading-none">
            {slot.count}
          </span>
        )}
        {durRatio !== null && durRatio < 1 && (
          <div className="absolute bottom-[2px] left-1 right-1 h-[3px] bg-black">
            <div
              className="h-full"
              style={{
                width: `${Math.round(durRatio * 100)}%`,
                backgroundColor: durRatio > 0.5 ? '#4ade80' : durRatio > 0.2 ? '#facc15' : '#ef4444',
              }}
            />
          </div>
        )}
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center gap-3"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.58)' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Optional Recipe Guide Drawer */}
      {showGuide && (
        <div className="mc-panel w-60 p-3 text-[#2b2b2b] flex flex-col gap-2">
          <div className="flex items-center justify-between border-b border-[#888] pb-1">
            <span className="text-xs font-bold uppercase tracking-wide">Crafting Guide</span>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="text-xs font-bold px-1.5 py-0.5 bg-[#999] text-white"
            >
              X
            </button>
          </div>
          <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto pr-1">
            {RECIPE_GUIDE.map((r) => (
              <div key={r.name} className="bg-[#b2b2b2] px-2 py-1 border border-[#777] text-[11px]">
                <div className="font-bold text-[#1f1f1f]">{r.name}</div>
                <div className="text-[#404040]">{r.ingredients}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Inventory & Crafting Panel */}
      <div className="mc-panel p-4 flex flex-col gap-3 min-w-[392px]">
        {/* Top Row: Character Preview (2x2) or 3x3 Crafting Table */}
        <div className="flex items-start justify-between gap-4">
          {craftingSize === 2 ? (
            <div className="flex items-center gap-3">
              {/* Black Character Preview Box matching Screenshot 3 */}
              <div
                className="w-[96px] h-[118px] bg-black flex items-center justify-center"
                style={{
                  borderTop: '2px solid #373737',
                  borderLeft: '2px solid #373737',
                  borderRight: '2px solid #ffffff',
                  borderBottom: '2px solid #ffffff',
                }}
              >
                <PlayerAvatarPortrait />
              </div>
              <button
                type="button"
                onClick={() => setShowGuide((v) => !v)}
                className="w-9 h-9 mc-slot flex items-center justify-center self-end"
                title="Toggle Crafting Recipes"
              >
                <RecipeBookIcon />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="w-9 h-9 mc-slot flex items-center justify-center self-center"
              title="Toggle Crafting Recipes"
            >
              <RecipeBookIcon />
            </button>
          )}

          {/* Crafting Section */}
          <div className="flex flex-col">
            <span className="text-xs font-bold text-[#3f3f3f] mb-1">Crafting</span>
            <div className="flex items-center gap-2.5">
              <div
                className="grid gap-0.5"
                style={{ gridTemplateColumns: `repeat(${craftingSize}, 40px)` }}
              >
                {Array.from({ length: craftingSize * craftingSize }).map((_, idx) => {
                  const row = Math.floor(idx / craftingSize);
                  const col = idx % craftingSize;
                  const gridIdx = row * 3 + col;
                  const slot = snapshot.craftingGrid[gridIdx];
                  return renderSlot(
                    slot,
                    `craft-${gridIdx}`,
                    false,
                    (e) => {
                      e.stopPropagation();
                      onCraftingClick(gridIdx, false);
                    },
                    (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onCraftingClick(gridIdx, true);
                    }
                  );
                })}
              </div>

              {/* Arrow */}
              <svg width="24" height="18" viewBox="0 0 24 18" className="pixelated">
                <path d="M2 7h12V3l8 6-8 6v-4H2V7z" fill="#8b8b8b" />
              </svg>

              {/* Output Slot */}
              {renderSlot(
                snapshot.craftingOutput,
                'craft-output',
                false,
                (e) => {
                  e.stopPropagation();
                  onOutputClick(e.shiftKey);
                },
                (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onOutputClick(false);
                }
              )}
            </div>
          </div>
        </div>

        {/* Main 27-Slot Storage */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-bold text-[#3f3f3f]">Inventory</span>
            <span className="text-[11px] font-bold text-[#2b2b2b] h-4">
              {hoverName || (selectedCursorSlot !== null ? 'Click destination slot' : 'Click to move · Shift+Click quick move')}
            </span>
          </div>
          <div className="grid grid-cols-9 gap-0.5">
            {snapshot.inventory.slice(9, 36).map((slot, i) => {
              const invIdx = 9 + i;
              return renderSlot(
                slot,
                invIdx,
                selectedCursorSlot === invIdx,
                (e) => onInventoryClick(invIdx, false, e.shiftKey),
                (e) => {
                  e.preventDefault();
                  onInventoryClick(invIdx, true, e.shiftKey);
                }
              );
            })}
          </div>
        </div>

        {/* Bottom 9-Slot Hotbar Mirror */}
        <div className="pt-1 border-t border-[#9e9e9e] grid grid-cols-9 gap-0.5">
          {snapshot.inventory.slice(0, 9).map((slot, invIdx) =>
            renderSlot(
              slot,
              invIdx,
              selectedCursorSlot === invIdx,
              (e) => onInventoryClick(invIdx, false, e.shiftKey),
              (e) => {
                e.preventDefault();
                onInventoryClick(invIdx, true, e.shiftKey);
              }
            )
          )}
        </div>

        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="mc-btn px-4 py-1 text-xs">
            Done (E / Esc)
          </button>
        </div>
      </div>
    </div>
  );
};
