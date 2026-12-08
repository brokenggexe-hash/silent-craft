import React from 'react';
import { ItemRegistry } from '../game/ItemRegistry';
import { BlockId, CameraMode, GameSettings, HudSnapshot } from '../game/types';
import { Crosshair, HeartIcon, HungerIcon } from './PixelIcons';

interface HUDProps {
  snapshot: HudSnapshot;
  settings: GameSettings;
  getItemIcon: (id: BlockId) => string;
  onSelectSlot: (idx: number) => void;
  onRequestLock: () => void;
}

export const HUD: React.FC<HUDProps> = ({
  snapshot,
  settings,
  getItemIcon,
  onSelectSlot,
  onRequestLock,
}) => {
  const selectedItem = snapshot.hotbar[snapshot.selectedSlot];
  const selectedName = selectedItem ? ItemRegistry.getName(selectedItem.id) : '';

  const renderHearts = () => {
    const items = [];
    for (let i = 0; i < 10; i++) {
      const threshold = (i + 1) * 2;
      const state: 'full' | 'half' | 'empty' =
        snapshot.health >= threshold
          ? 'full'
          : snapshot.health === threshold - 1
          ? 'half'
          : 'empty';
      items.push(<HeartIcon key={i} state={state} />);
    }
    return items;
  };

  const renderHunger = () => {
    const items = [];
    for (let i = 0; i < 10; i++) {
      // Minecraft hunger depletes from left to right visually (right-aligned icons)
      const idxFromRight = 9 - i;
      const threshold = (idxFromRight + 1) * 2;
      const state: 'full' | 'half' | 'empty' =
        snapshot.hunger >= threshold
          ? 'full'
          : snapshot.hunger === threshold - 1
          ? 'half'
          : 'empty';
      items.push(<HungerIcon key={i} state={state} />);
    }
    return items;
  };

  const timeHour = Math.floor(((snapshot.timeOfDay + 0.25) % 1) * 24);
  const timeMin = Math.floor(((((snapshot.timeOfDay + 0.25) % 1) * 24) % 1) * 60);
  const clockText = `${String(timeHour).padStart(2, '0')}:${String(timeMin).padStart(2, '0')}`;
  const camLabel =
    snapshot.cameraMode === CameraMode.FIRST_PERSON
      ? 'First Person'
      : snapshot.cameraMode === CameraMode.THIRD_PERSON_BACK
      ? '3rd Person Back'
      : '3rd Person Front';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Underwater blue tint */}
      {snapshot.isUnderwater && (
        <div
          className="absolute inset-0"
          style={{ backgroundColor: 'rgba(22, 72, 168, 0.36)' }}
        />
      )}

      {/* Optional Position / F3 Coordinate Strip */}
      {settings.showCoords && (
        <div
          className="absolute top-3 left-3 px-2.5 py-1.5 text-xs text-white mc-shadow-sm leading-5"
          style={{ backgroundColor: 'rgba(0, 0, 0, 0.48)' }}
        >
          <div>
            Position: {snapshot.playerPos.x}, {snapshot.playerPos.y}, {snapshot.playerPos.z}
          </div>
          <div>
            Facing: {snapshot.facingLabel} | Biome: {snapshot.biomeLabel}
          </div>
          <div>
            Day {snapshot.dayCount} ({clockText}) | {camLabel} | Chunks: {snapshot.loadedChunks}
          </div>
        </div>
      )}

      {/* Center Crosshair */}
      <div className="absolute inset-0 flex items-center justify-center">
        <Crosshair />
      </div>

      {/* Subtle Target Block Label & Click-to-Lock Hint */}
      {snapshot.phase === 'playing' && !snapshot.pointerLocked && (
        <div className="absolute inset-x-0 top-[56%] flex justify-center">
          <button
            type="button"
            onClick={onRequestLock}
            className="pointer-events-auto px-4 py-1.5 text-xs tracking-wide text-white mc-btn"
          >
            Click to Lock Mouse & Play · Esc to Pause
          </button>
        </div>
      )}

      {/* Bottom-Center Survival HUD (Hearts, Hunger, XP Bar, 9-Slot Hotbar) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center">
        {selectedName && (
          <div className="mb-1.5 text-xs font-medium text-white mc-shadow tracking-wide">
            {selectedName}
          </div>
        )}

        {/* Hearts & Hunger Row */}
        <div className="w-[378px] flex items-center justify-between mb-1 px-0.5">
          <div className="flex items-center gap-[1px]">{renderHearts()}</div>
          <div className="flex items-center gap-[1px]">{renderHunger()}</div>
        </div>

        {/* Classic Thin Green XP Progress Bar */}
        <div className="relative w-[378px] h-[6px] mb-1.5 bg-[#1b1b1b] border border-black">
          <div
            className="h-full bg-[#7ee833]"
            style={{ width: `${Math.round(snapshot.xpProgress * 100)}%` }}
          />
          {snapshot.xpLevel > 0 && (
            <span className="absolute left-1/2 -top-3.5 -translate-x-1/2 text-xs font-bold text-[#80ff20] mc-shadow">
              {snapshot.xpLevel}
            </span>
          )}
        </div>

        {/* 9-Slot Hotbar matching Minecraft Java Edition 1.21.1 */}
        <div
          className="pointer-events-auto flex items-center p-[2px]"
          style={{
            backgroundColor: 'rgba(28, 28, 28, 0.85)',
            border: '2px solid #555555',
            boxShadow: '0 0 0 2px #141414',
          }}
        >
          {snapshot.hotbar.map((slot, idx) => {
            const active = idx === snapshot.selectedSlot;
            const iconSrc = slot ? getItemIcon(slot.id) : '';
            const maxDur = slot ? ItemRegistry.getMaxDurability(slot.id) : undefined;
            const durRatio =
              slot && slot.durability !== undefined && maxDur
                ? Math.max(0, Math.min(1, slot.durability / maxDur))
                : null;
            const itemName = slot ? ItemRegistry.getName(slot.id) : `Slot ${idx + 1}`;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectSlot(idx)}
                className="relative w-[40px] h-[40px] flex items-center justify-center focus:outline-none"
                style={{
                  backgroundColor: active ? 'rgba(255,255,255,0.14)' : 'rgba(139,139,139,0.28)',
                  boxShadow: active
                    ? 'inset 0 0 0 2px #ffffff, 0 0 0 2px #d4d4d4'
                    : 'inset 1px 1px 0 rgba(0,0,0,0.5), inset -1px -1px 0 rgba(255,255,255,0.2)',
                }}
                title={itemName}
              >
                {slot && iconSrc && (
                  <img
                    src={iconSrc}
                    alt={itemName}
                    className="w-7 h-7 pixelated pointer-events-none"
                    draggable={false}
                  />
                )}
                {slot && slot.count > 1 && (
                  <span className="absolute bottom-0 right-0.5 text-[11px] font-bold text-white mc-shadow tabular-nums leading-none">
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
          })}
        </div>
      </div>
    </div>
  );
};
