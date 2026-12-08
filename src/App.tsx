import { useCallback, useEffect, useRef, useState } from 'react';
import { AssetGalleryModal } from './components/AssetGalleryModal';
import { HUD } from './components/HUD';
import { InventoryModal } from './components/InventoryModal';
import { PauseMenu } from './components/PauseMenu';
import { TitleScreen } from './components/TitleScreen';
import { GameEngine } from './game/GameEngine';
import { SaveSystem } from './game/SaveSystem';
import { BlockId, GameSettings, HudSnapshot } from './game/types';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => SaveSystem.loadSettings());
  const [hasSavedWorld, setHasSavedWorld] = useState<boolean>(() => SaveSystem.hasSave());
  const [snapshot, setSnapshot] = useState<HudSnapshot | null>(null);
  const [showGallery, setShowGallery] = useState(false);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new GameEngine(mount, settings, (nextSnap) => {
      setSnapshot(nextSnap);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // Mount WebGL scene once; settings updates flow via engine.updateSettings()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getItemIcon = useCallback((id: BlockId) => {
    return engineRef.current?.getItemIcon(id) ?? '';
  }, []);

  const handleUpdateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    engineRef.current?.updateSettings(next);
  }, []);

  const handleContinue = useCallback(() => {
    engineRef.current?.continueWorld();
  }, []);

  const handleNewWorld = useCallback((seed?: number) => {
    engineRef.current?.startNewWorld(seed);
    setHasSavedWorld(true);
  }, []);

  const handleQuitToTitle = useCallback(() => {
    engineRef.current?.returnToTitle();
    setHasSavedWorld(SaveSystem.hasSave());
  }, []);

  useEffect(() => {
    if (showGallery) {
      const onEsc = (e: KeyboardEvent) => {
        if (e.code === 'Escape') {
          e.stopPropagation();
          setShowGallery(false);
        }
      };
      window.addEventListener('keydown', onEsc, true);
      return () => window.removeEventListener('keydown', onEsc, true);
    }
    if (snapshot?.phase !== 'title') return;
    const onKey = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        engineRef.current?.continueWorld();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [snapshot?.phase, showGallery]);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b111e]">
      {/* Isolated WebGL canvas mount — never re-rendered by HUD state */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {snapshot && snapshot.phase === 'title' && !showGallery && (
        <TitleScreen
          hasSavedWorld={hasSavedWorld}
          settings={settings}
          onContinue={handleContinue}
          onNewWorld={handleNewWorld}
          onUpdateSettings={handleUpdateSettings}
          onOpenAssetGallery={() => setShowGallery(true)}
        />
      )}

      {snapshot && snapshot.phase !== 'title' && (
        <HUD
          snapshot={snapshot}
          settings={settings}
          getItemIcon={getItemIcon}
          onSelectSlot={(idx) => engineRef.current?.selectHotbarSlot(idx)}
          onRequestLock={() => engineRef.current?.requestPointerLock()}
        />
      )}

      {snapshot && snapshot.phase === 'inventory' && (
        <InventoryModal
          snapshot={snapshot}
          craftingSize={snapshot.craftingSize}
          selectedCursorSlot={engineRef.current?.getSelectedInventoryCursor() ?? null}
          getItemIcon={getItemIcon}
          onInventoryClick={(idx, rClick, shift) =>
            engineRef.current?.handleInventorySlotClick(idx, rClick, shift)
          }
          onCraftingClick={(cIdx, rClick) =>
            engineRef.current?.handleCraftingSlotClick(cIdx, rClick)
          }
          onOutputClick={(all) => engineRef.current?.handleCraftOutputClick(all)}
          onClose={() => engineRef.current?.resumeGame()}
        />
      )}

      {snapshot && (snapshot.phase === 'paused' || snapshot.phase === 'dead') && !showGallery && (
        <PauseMenu
          isDead={snapshot.phase === 'dead'}
          settings={settings}
          lastSavedAt={snapshot.lastSavedAt}
          onResume={() => engineRef.current?.resumeGame()}
          onSave={() => {
            engineRef.current?.saveNow();
            setHasSavedWorld(true);
          }}
          onUpdateSettings={handleUpdateSettings}
          onOpenAssetGallery={() => setShowGallery(true)}
          onRespawn={() => engineRef.current?.respawnPlayer()}
          onQuitToTitle={handleQuitToTitle}
        />
      )}

      {showGallery && snapshot && engineRef.current && (
        <AssetGalleryModal
          activePackName={snapshot.activePackName}
          getItemIcon={getItemIcon}
          getTexturePreviewUrl={(key) => engineRef.current?.getTexturePreviewUrl(key) ?? ''}
          getMissingTextureUrl={() => engineRef.current?.getMissingTextureUrl() ?? ''}
          getTextureDescriptors={() => engineRef.current?.getTextureDescriptors() ?? []}
          onImportPackFiles={(files) => engineRef.current!.importTexturePackFiles(files)}
          onImportSingleTexture={(key, file) => engineRef.current!.importSingleTexture(key, file)}
          onResetPack={() => engineRef.current?.resetTexturePack()}
          onClose={() => setShowGallery(false)}
        />
      )}
    </div>
  );
}
