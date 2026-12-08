import React, { useState } from 'react';
import { GameSettings } from '../game/types';

interface PauseMenuProps {
  isDead: boolean;
  settings: GameSettings;
  lastSavedAt: number | null;
  onResume: () => void;
  onSave: () => void;
  onUpdateSettings: (next: GameSettings) => void;
  onOpenAssetGallery: () => void;
  onRespawn: () => void;
  onQuitToTitle: () => void;
}

export const PauseMenu: React.FC<PauseMenuProps> = ({
  isDead,
  settings,
  onResume,
  onSave,
  onUpdateSettings,
  onOpenAssetGallery,
  onRespawn,
  onQuitToTitle,
}) => {
  const [showOptions, setShowOptions] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const handleSave = () => {
    onSave();
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1800);
  };

  if (isDead) {
    return (
      <div
        className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-6"
        style={{ backgroundColor: 'rgba(120, 14, 14, 0.62)' }}
      >
        <h2 className="text-4xl font-bold text-white mc-shadow tracking-wider">You Died!</h2>
        <div className="flex flex-col gap-3 w-64">
          <button type="button" onClick={onRespawn} className="mc-btn py-2.5 text-sm font-bold">
            Respawn
          </button>
          <button type="button" onClick={onQuitToTitle} className="mc-btn py-2.5 text-sm font-bold">
            Title Screen
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col items-center justify-center"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.62)' }}
    >
      {!showOptions ? (
        <div className="flex flex-col items-center gap-3 w-72">
          <h2 className="text-2xl font-bold text-white mc-shadow mb-3">Game Menu</h2>
          <button type="button" onClick={onResume} className="mc-btn w-full py-2.5 text-sm font-bold">
            Back to Game
          </button>
          <button type="button" onClick={handleSave} className="mc-btn w-full py-2.5 text-sm font-bold">
            {savedToast ? 'World Saved!' : 'Save World'}
          </button>
          <button
            type="button"
            onClick={() => setShowOptions(true)}
            className="mc-btn w-full py-2.5 text-sm font-bold"
          >
            Options...
          </button>
          <button
            type="button"
            onClick={onOpenAssetGallery}
            className="mc-btn w-full py-2.5 text-sm font-bold"
          >
            Asset Gallery & Textures...
          </button>
          <button
            type="button"
            onClick={onQuitToTitle}
            className="mc-btn w-full py-2.5 text-sm font-bold mt-2"
          >
            Save and Quit to Title
          </button>
        </div>
      ) : (
        <div className="mc-panel p-5 w-[380px] flex flex-col gap-4 text-[#262626]">
          <h3 className="text-base font-bold text-center">Options</h3>

          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs font-bold">
              <span>Render Distance</span>
              <span className="tabular-nums">{settings.renderDistance} Chunks</span>
            </div>
            <input
              type="range"
              min={3}
              max={8}
              step={1}
              value={settings.renderDistance}
              onChange={(e) =>
                onUpdateSettings({ ...settings, renderDistance: Number(e.target.value) })
              }
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs font-bold">
              <span>Field of View (FOV)</span>
              <span className="tabular-nums">{settings.fov}°</span>
            </div>
            <input
              type="range"
              min={60}
              max={100}
              step={1}
              value={settings.fov}
              onChange={(e) => onUpdateSettings({ ...settings, fov: Number(e.target.value) })}
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs font-bold">
              <span>Mouse Sensitivity</span>
              <span className="tabular-nums">{settings.sensitivity.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={0.3}
              max={2.0}
              step={0.1}
              value={settings.sensitivity}
              onChange={(e) =>
                onUpdateSettings({ ...settings, sensitivity: Number(e.target.value) })
              }
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs font-bold">
              <span>Master Volume</span>
              <span className="tabular-nums">{Math.round(settings.volume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.volume}
              onChange={(e) =>
                onUpdateSettings({ ...settings, volume: Number(e.target.value) })
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onUpdateSettings({ ...settings, muted: !settings.muted })}
              className="mc-btn py-1.5 text-xs font-bold"
            >
              Sound: {settings.muted ? 'OFF' : 'ON'}
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ ...settings, showCoords: !settings.showCoords })}
              className="mc-btn py-1.5 text-xs font-bold"
            >
              Coords (F3): {settings.showCoords ? 'ON' : 'OFF'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowOptions(false)}
            className="mc-btn py-2 text-sm font-bold mt-1"
          >
            Done
          </button>
        </div>
      )}
    </div>
  );
};
