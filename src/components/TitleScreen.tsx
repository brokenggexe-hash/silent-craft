import React, { useState } from 'react';
import { GameSettings } from '../game/types';

interface TitleScreenProps {
  hasSavedWorld: boolean;
  settings: GameSettings;
  onContinue: () => void;
  onNewWorld: (seed?: number) => void;
  onUpdateSettings: (next: GameSettings) => void;
  onOpenAssetGallery: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hasSavedWorld,
  settings,
  onContinue,
  onNewWorld,
  onUpdateSettings,
  onOpenAssetGallery,
}) => {
  const [seedInput, setSeedInput] = useState('');
  const [showWorldSetup, setShowWorldSetup] = useState(false);

  const handleLaunchNew = () => {
    const trimmed = seedInput.trim();
    let parsedSeed: number | undefined;
    if (trimmed.length > 0) {
      if (/^-?\d+$/.test(trimmed)) {
        parsedSeed = Number(trimmed);
      } else {
        let h = 0;
        for (let i = 0; i < trimmed.length; i++) {
          h = (Math.imul(31, h) + trimmed.charCodeAt(i)) | 0;
        }
        parsedSeed = Math.abs(h);
      }
    }
    onNewWorld(parsedSeed);
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col items-center justify-between py-10 px-4">
      {/* Upper Bespoke Voxel Title Lockup over open panoramic sky */}
      <div className="flex flex-col items-center mt-4">
        <svg
          width="460"
          height="92"
          viewBox="0 0 460 92"
          className="max-w-[92vw] h-auto"
          aria-label="SILENT CRAFT"
        >
          {/* Extruded stone shadow */}
          <text
            x="234"
            y="62"
            textAnchor="middle"
            fill="#1f1f1f"
            fontSize="48"
            fontWeight="900"
            letterSpacing="4"
            fontFamily="ui-monospace, monospace"
          >
            SILENT CRAFT
          </text>
          {/* Stone-gray bevel */}
          <text
            x="230"
            y="58"
            textAnchor="middle"
            fill="#e5e7eb"
            stroke="#3f3f46"
            strokeWidth="2.5"
            fontSize="48"
            fontWeight="900"
            letterSpacing="4"
            fontFamily="ui-monospace, monospace"
          >
            SILENT CRAFT
          </text>
          {/* Grass-green accent underline bar */}
          <rect x="75" y="72" width="310" height="6" fill="#599d34" stroke="#1f1f1f" strokeWidth="2" />
        </svg>
        <p className="mt-1 text-xs font-bold tracking-[0.24em] text-[#fef08a] mc-shadow uppercase">
          Voxel Survival Sandbox
        </p>
      </div>

      {/* Center Action Stack */}
      <div className="flex flex-col items-center gap-3 w-80">
        {!showWorldSetup ? (
          <>
            {hasSavedWorld ? (
              <>
                <button
                  type="button"
                  onClick={onContinue}
                  className="mc-btn w-full py-3 text-base font-bold"
                >
                  Continue Saved World
                </button>
                <button
                  type="button"
                  onClick={() => setShowWorldSetup(true)}
                  className="mc-btn w-full py-2.5 text-sm font-bold"
                >
                  Create New World
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onContinue}
                  className="mc-btn w-full py-3 text-base font-bold"
                >
                  Enter World
                </button>
                <button
                  type="button"
                  onClick={() => setShowWorldSetup(true)}
                  className="mc-btn w-full py-2.5 text-sm font-bold"
                >
                  World Seed & Quality
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onOpenAssetGallery}
              className="mc-btn w-full py-2.5 text-sm font-bold"
            >
              Asset Gallery & Texture Packs
            </button>
          </>
        ) : (
          <div className="mc-panel p-4 w-full flex flex-col gap-3 text-[#262626]">
            <div className="text-xs font-bold uppercase tracking-wide text-center">
              World Options
            </div>
            <label className="flex flex-col gap-1 text-xs font-bold">
              <span>World Seed (optional)</span>
              <input
                type="text"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                placeholder="Random seed"
                className="bg-[#1e1e1e] text-white px-2.5 py-1.5 text-xs border border-[#555] focus:outline-none"
              />
            </label>
            <div className="flex flex-col gap-1 text-xs font-bold">
              <div className="flex justify-between">
                <span>Performance Preset</span>
                <span>{settings.renderDistance} Chunks</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: 'Low (4)', dist: 4 },
                  { label: 'Med (5)', dist: 5 },
                  { label: 'Far (7)', dist: 7 },
                ].map((preset) => (
                  <button
                    key={preset.dist}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, renderDistance: preset.dist })
                    }
                    className="mc-btn py-1 text-[11px] font-bold"
                    style={
                      settings.renderDistance === preset.dist
                        ? { backgroundColor: '#599d34', color: '#ffffff' }
                        : undefined
                    }
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowWorldSetup(false)}
                className="mc-btn flex-1 py-2 text-xs font-bold"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleLaunchNew}
                className="mc-btn flex-1 py-2 text-xs font-bold"
              >
                Generate World
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Single Flat Control Hint Line */}
      <div
        className="px-4 py-1.5 text-xs text-white/95 mc-shadow-sm text-center"
        style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
      >
        WASD Move · Space Jump · Shift Sprint · LMB Break · RMB/F Place · E Inventory · V Camera · Esc Pause
      </div>
    </div>
  );
};
