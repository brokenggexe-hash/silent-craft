import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { BlockRegistry } from '../game/BlockRegistry';
import { EntityRegistry } from '../game/EntityRegistry';
import { ItemRegistry } from '../game/ItemRegistry';
import { TextureImportReport } from '../game/TextureManager';
import {
  BlockDefinition,
  BlockFaceTextures,
  BlockId,
  EntityDefinition,
  ItemCategory,
  ItemDefinition,
  TextureAssetDescriptor,
} from '../game/types';

type GalleryTab = 'blocks' | 'items' | 'entities' | 'textures';

interface AssetGalleryModalProps {
  activePackName: string;
  getItemIcon: (id: BlockId) => string;
  getTexturePreviewUrl: (key: string) => string;
  getMissingTextureUrl: () => string;
  getTextureDescriptors: () => TextureAssetDescriptor[];
  onImportPackFiles: (files: FileList) => Promise<TextureImportReport>;
  onImportSingleTexture: (key: string, file: File) => Promise<boolean>;
  onResetPack: () => void;
  onClose: () => void;
}

const FACE_LABELS: { key: keyof BlockFaceTextures; label: string }[] = [
  { key: 'top', label: 'Top (+Y)' },
  { key: 'bottom', label: 'Bottom (-Y)' },
  { key: 'north', label: 'North (-Z)' },
  { key: 'south', label: 'South (+Z)' },
  { key: 'east', label: 'East (+X)' },
  { key: 'west', label: 'West (-X)' },
];

export const AssetGalleryModal: React.FC<AssetGalleryModalProps> = ({
  activePackName,
  getItemIcon,
  getTexturePreviewUrl,
  getMissingTextureUrl,
  getTextureDescriptors,
  onImportPackFiles,
  onImportSingleTexture,
  onResetPack,
  onClose,
}) => {
  const [tab, setTab] = useState<GalleryTab>('blocks');
  const [search, setSearch] = useState('');
  const [itemFilter, setItemFilter] = useState<ItemCategory | 'all'>('all');
  const [textureRevision, setTextureRevision] = useState(0);
  const [importReport, setImportReport] = useState<TextureImportReport | null>(null);

  const allBlocks = useMemo(() => BlockRegistry.getAllBlocks(), []);
  const allItems = useMemo(() => ItemRegistry.getAllItems(), []);
  const allEntities = useMemo(() => EntityRegistry.getAll(), []);

  const [selectedBlockId, setSelectedBlockId] = useState<BlockId>(allBlocks[0]?.id ?? BlockId.GRASS);
  const [selectedItemId, setSelectedItemId] = useState<BlockId>(allItems[0]?.id ?? BlockId.GRASS);
  const [selectedEntityId, setSelectedEntityId] = useState<string>(allEntities[0]?.id ?? 'silentcraft:player');

  const filteredBlocks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allBlocks;
    return allBlocks.filter(
      (b) => b.name.toLowerCase().includes(q) || b.resourceId.toLowerCase().includes(q)
    );
  }, [allBlocks, search]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (itemFilter !== 'all' && item.category !== itemFilter) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.resourceId.toLowerCase().includes(q);
    });
  }, [allItems, itemFilter, search]);

  const selectedBlock: BlockDefinition =
    allBlocks.find((b) => b.id === selectedBlockId) ?? allBlocks[0];
  const selectedItem: ItemDefinition =
    allItems.find((i) => i.id === selectedItemId) ?? allItems[0];
  const selectedEntity: EntityDefinition =
    allEntities.find((e) => e.id === selectedEntityId) ?? allEntities[0];

  const descriptors = useMemo(() => {
    void textureRevision;
    return getTextureDescriptors();
  }, [getTextureDescriptors, textureRevision]);

  // Live 3D Model Preview for Entities Tab
  const entityViewportRef = useRef<HTMLDivElement | null>(null);
  const [spinModel, setSpinModel] = useState(true);
  const spinRef = useRef(spinModel);
  spinRef.current = spinModel;

  useEffect(() => {
    if (tab !== 'entities') return;
    const mount = entityViewportRef.current;
    if (!mount) return;

    const width = 240;
    const height = 240;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 30);
    camera.position.set(1.85, 1.55, -2.25);
    camera.lookAt(0, 0.85, 0);

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x3f3f46, 1.15);
    const dir = new THREE.DirectionalLight(0xfffbeb, 1.45);
    dir.position.set(2.5, 4, -2);
    scene.add(hemi, dir);

    const floorGeo = new THREE.BoxGeometry(1.6, 0.1, 1.6);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x3b3b3b, roughness: 0.9 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.y = -0.05;
    scene.add(floor);

    const modelGroup = EntityRegistry.buildPreviewModel(selectedEntity.id);
    modelGroup.rotation.y = Math.PI * 0.15;
    scene.add(modelGroup);

    let animId = 0;
    let last = performance.now();
    const animate = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (spinRef.current) {
        modelGroup.rotation.y += dt * 0.85;
      }
      renderer.render(scene, camera);
      animId = requestAnimationFrame(animate);
    };
    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [tab, selectedEntity.id]);

  const handleReplaceSingleTexture = async (key: string, files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const ok = await onImportSingleTexture(key, file);
    if (ok) {
      setTextureRevision((r) => r + 1);
    }
  };

  const handleBatchImport = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const report = await onImportPackFiles(files);
    setImportReport(report);
    setTextureRevision((r) => r + 1);
  };

  const handleReset = () => {
    onResetPack();
    setImportReport(null);
    setTextureRevision((r) => r + 1);
  };

  const folderInputProps = { webkitdirectory: '', directory: '' } as Record<string, string>;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.72)' }}
    >
      <div className="mc-panel w-[920px] max-w-[96vw] h-[620px] max-h-[92vh] p-4 flex flex-col gap-3 text-[#222222]">
        {/* Header Bar */}
        <div className="flex items-center justify-between border-b-2 border-[#7f7f7f] pb-2">
          <div>
            <h2 className="text-base font-bold tracking-wide">SILENT CRAFT — Asset Gallery & Registry</h2>
            <p className="text-[11px] text-[#444]">
              Active Texture Pack: <span className="font-bold text-[#14532d]">{activePackName}</span>
            </p>
          </div>
          <button type="button" onClick={onClose} className="mc-btn px-3 py-1 text-xs font-bold">
            Close (Esc)
          </button>
        </div>

        {/* Navigation Tabs & Search */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'blocks', label: `Blocks (${allBlocks.length})` },
                { id: 'items', label: `Items & Gear (${allItems.length})` },
                { id: 'entities', label: `Mobs & Entities (${allEntities.length})` },
                { id: 'textures', label: `Texture Pack (${descriptors.length})` },
              ] as { id: GalleryTab; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className="mc-btn px-3 py-1.5 text-xs font-bold"
                style={
                  tab === t.id
                    ? { backgroundColor: '#599d34', color: '#ffffff' }
                    : undefined
                }
              >
                {t.label}
              </button>
            ))}
          </div>

          {(tab === 'blocks' || tab === 'items') && (
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ID or name..."
              className="bg-[#1e1e1e] text-white px-2.5 py-1 text-xs border border-[#555] w-52 focus:outline-none"
            />
          )}
        </div>

        {/* Tab 1: Blocks */}
        {tab === 'blocks' && (
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[310px_1fr] gap-3">
            <div className="bg-[#a8a8a8] border-2 border-[#555] p-1.5 overflow-y-auto flex flex-col gap-1">
              {filteredBlocks.map((b) => {
                const icon = getItemIcon(b.id);
                const active = b.id === selectedBlock.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBlockId(b.id)}
                    className="flex items-center gap-2.5 px-2 py-1.5 text-left border"
                    style={{
                      backgroundColor: active ? '#4a7c2b' : '#c6c6c6',
                      borderColor: active ? '#1f3d0f' : '#777',
                      color: active ? '#ffffff' : '#1f1f1f',
                    }}
                  >
                    <img src={icon} alt={b.name} className="w-7 h-7 pixelated shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold truncate">{b.name}</div>
                      <div className="text-[10px] opacity-85 truncate">
                        #{b.id} · {b.resourceId}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="bg-[#b6b6b6] border-2 border-[#555] p-3 overflow-y-auto flex flex-col gap-3">
              <div className="flex items-center gap-3 border-b border-[#777] pb-2">
                <img
                  src={getItemIcon(selectedBlock.id)}
                  alt={selectedBlock.name}
                  className="w-12 h-12 pixelated bg-[#8b8b8b] p-1 border border-[#555]"
                />
                <div>
                  <h3 className="text-sm font-bold">{selectedBlock.name}</h3>
                  <div className="text-[11px] font-mono text-[#333]">
                    ID: {selectedBlock.id} | Resource: {selectedBlock.resourceId}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                <div className="bg-[#d1d1d1] p-2 border border-[#777]">
                  <div className="font-bold text-[#555]">Hardness</div>
                  <div>{selectedBlock.hardness < 0 ? 'Unbreakable' : `${selectedBlock.hardness}s`}</div>
                </div>
                <div className="bg-[#d1d1d1] p-2 border border-[#777]">
                  <div className="font-bold text-[#555]">Tool Requirement</div>
                  <div>
                    {selectedBlock.requiresTool
                      ? `${selectedBlock.preferredTool} (Tier ${selectedBlock.minToolTier}+)`
                      : `Optional (${selectedBlock.preferredTool})`}
                  </div>
                </div>
                <div className="bg-[#d1d1d1] p-2 border border-[#777]">
                  <div className="font-bold text-[#555]">Collision / Opacity</div>
                  <div>
                    {selectedBlock.collision} · {selectedBlock.transparent ? 'Transparent' : 'Opaque'}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-bold mb-1">Drop Table</div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedBlock.drops.length === 0 ? (
                    <span className="text-[11px] text-[#555]">No drops</span>
                  ) : (
                    selectedBlock.drops.map((d, i) => (
                      <span
                        key={i}
                        className="bg-[#d1d1d1] border border-[#777] px-2 py-1 text-[11px]"
                      >
                        {ItemRegistry.getName(d.itemId)} x{d.count}
                        {d.chance !== undefined ? ` (${Math.round(d.chance * 100)}%)` : ''}
                      </span>
                    ))
                  )}
                </div>
              </div>

              <div>
                <div className="text-xs font-bold mb-1.5">6-Face Texture Mappings (Click Replace to override)</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {FACE_LABELS.map(({ key, label }) => {
                    const texKey = BlockRegistry.getFaceTextureKey(selectedBlock.id, key);
                    const preview = getTexturePreviewUrl(texKey);
                    void textureRevision;
                    return (
                      <div
                        key={key}
                        className="bg-[#d1d1d1] border border-[#666] p-2 flex items-center gap-2"
                      >
                        <img
                          src={preview}
                          alt={texKey}
                          className="w-10 h-10 pixelated border border-[#333] bg-[#222] shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-bold">{label}</div>
                          <div className="text-[10px] font-mono truncate text-[#333]" title={texKey}>
                            {texKey}
                          </div>
                          <label className="inline-block mt-1 mc-btn px-1.5 py-0.5 text-[10px] font-bold cursor-pointer">
                            Replace PNG
                            <input
                              type="file"
                              accept="image/png,image/webp"
                              className="hidden"
                              onChange={(e) => handleReplaceSingleTexture(texKey, e.target.files)}
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Items & Gear */}
        {tab === 'items' && (
          <div className="flex-1 min-h-0 flex flex-col gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'block', 'tool', 'weapon', 'armor', 'food', 'material'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setItemFilter(cat)}
                  className="mc-btn px-2.5 py-1 text-[11px] font-bold capitalize"
                  style={itemFilter === cat ? { backgroundColor: '#599d34', color: '#fff' } : undefined}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[310px_1fr] gap-3">
              <div className="bg-[#a8a8a8] border-2 border-[#555] p-1.5 overflow-y-auto flex flex-col gap-1">
                {filteredItems.map((item) => {
                  const active = item.id === selectedItem.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedItemId(item.id)}
                      className="flex items-center gap-2.5 px-2 py-1.5 text-left border"
                      style={{
                        backgroundColor: active ? '#4a7c2b' : '#c6c6c6',
                        borderColor: active ? '#1f3d0f' : '#777',
                        color: active ? '#ffffff' : '#1f1f1f',
                      }}
                    >
                      <img src={getItemIcon(item.id)} alt={item.name} className="w-7 h-7 pixelated shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold truncate">{item.name}</div>
                        <div className="text-[10px] opacity-85 truncate">
                          #{item.id} · {item.category}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="bg-[#b6b6b6] border-2 border-[#555] p-3 overflow-y-auto flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-[#777] pb-2">
                  <div className="flex items-center gap-3">
                    <img
                      src={getItemIcon(selectedItem.id)}
                      alt={selectedItem.name}
                      className="w-12 h-12 pixelated bg-[#8b8b8b] p-1 border border-[#555]"
                    />
                    <div>
                      <h3 className="text-sm font-bold">{selectedItem.name}</h3>
                      <div className="text-[11px] font-mono text-[#333]">
                        ID: {selectedItem.id} | {selectedItem.resourceId}
                      </div>
                    </div>
                  </div>
                  {selectedItem.category !== 'block' && (
                    <label className="mc-btn px-2.5 py-1 text-[11px] font-bold cursor-pointer">
                      Replace Icon PNG
                      <input
                        type="file"
                        accept="image/png,image/webp"
                        className="hidden"
                        onChange={(e) =>
                          handleReplaceSingleTexture(selectedItem.iconTextureKey, e.target.files)
                        }
                      />
                    </label>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="bg-[#d1d1d1] p-2 border border-[#777]">
                    <div className="font-bold text-[#555]">Category & Stack</div>
                    <div className="capitalize">
                      {selectedItem.category} · Max Stack {selectedItem.maxStack}
                    </div>
                  </div>
                  <div className="bg-[#d1d1d1] p-2 border border-[#777]">
                    <div className="font-bold text-[#555]">Texture Key</div>
                    <div className="font-mono truncate">{selectedItem.iconTextureKey}</div>
                  </div>
                  <div className="bg-[#d1d1d1] p-2 border border-[#777] col-span-2">
                    <div className="font-bold text-[#555]">Associated Asset File</div>
                    <div className="font-mono">{selectedItem.assetFile}</div>
                  </div>
                </div>

                {selectedItem.tool && (
                  <div className="bg-[#d1d1d1] p-2.5 border border-[#777] text-[11px]">
                    <div className="font-bold mb-1">Tool Properties</div>
                    <div>
                      Type: {selectedItem.tool.kind} | Tier: {selectedItem.tool.tier} | Mining Speed:{' '}
                      {selectedItem.tool.speedMultiplier}x | Durability: {selectedItem.tool.maxDurability} |
                      Attack: {selectedItem.tool.attackDamage}
                    </div>
                  </div>
                )}

                {selectedItem.weapon && (
                  <div className="bg-[#d1d1d1] p-2.5 border border-[#777] text-[11px]">
                    <div className="font-bold mb-1">Weapon Properties</div>
                    <div>
                      Attack Damage: {selectedItem.weapon.attackDamage} | Attack Speed:{' '}
                      {selectedItem.weapon.attackSpeed} | Durability: {selectedItem.weapon.maxDurability}
                    </div>
                  </div>
                )}

                {selectedItem.armor && (
                  <div className="bg-[#d1d1d1] p-2.5 border border-[#777] text-[11px]">
                    <div className="font-bold mb-1">Armor Properties</div>
                    <div>
                      Slot: {selectedItem.armor.slot} | Defense: +{selectedItem.armor.defense} | Durability:{' '}
                      {selectedItem.armor.maxDurability}
                    </div>
                  </div>
                )}

                {selectedItem.food && (
                  <div className="bg-[#d1d1d1] p-2.5 border border-[#777] text-[11px]">
                    <div className="font-bold mb-1">Consumable Nutrition</div>
                    <div>
                      Hunger Restore: +{selectedItem.food.hungerRestore} | Saturation:{' '}
                      {selectedItem.food.saturation}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Mobs & Entities */}
        {tab === 'entities' && (
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[260px_1fr] gap-3">
            <div className="bg-[#a8a8a8] border-2 border-[#555] p-1.5 overflow-y-auto flex flex-col gap-1">
              {allEntities.map((ent) => {
                const active = ent.id === selectedEntity.id;
                return (
                  <button
                    key={ent.id}
                    type="button"
                    onClick={() => setSelectedEntityId(ent.id)}
                    className="px-2.5 py-2 text-left border"
                    style={{
                      backgroundColor: active ? '#4a7c2b' : '#c6c6c6',
                      borderColor: active ? '#1f3d0f' : '#777',
                      color: active ? '#ffffff' : '#1f1f1f',
                    }}
                  >
                    <div className="text-xs font-bold">{ent.name}</div>
                    <div className="text-[10px] opacity-85">
                      {ent.category} · {ent.id}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="bg-[#b6b6b6] border-2 border-[#555] p-3 overflow-y-auto flex flex-col sm:flex-row gap-4">
              <div className="flex flex-col items-center gap-2 shrink-0">
                <div
                  ref={entityViewportRef}
                  className="w-[240px] h-[240px] bg-[#181c24] border-2 border-[#444] flex items-center justify-center"
                />
                <button
                  type="button"
                  onClick={() => setSpinModel((s) => !s)}
                  className="mc-btn px-3 py-1 text-[11px] font-bold w-full"
                >
                  3D Preview Spin: {spinModel ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="flex-1 flex flex-col gap-2.5 text-[11px]">
                <div className="border-b border-[#777] pb-2">
                  <h3 className="text-sm font-bold">{selectedEntity.name}</h3>
                  <div className="font-mono text-[#333]">{selectedEntity.id}</div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-[#d1d1d1] p-2 border border-[#777]">
                    <div className="font-bold text-[#555]">Category</div>
                    <div className="capitalize">{selectedEntity.category}</div>
                  </div>
                  <div className="bg-[#d1d1d1] p-2 border border-[#777]">
                    <div className="font-bold text-[#555]">Health & Speed</div>
                    <div>
                      {selectedEntity.maxHealth} HP · {selectedEntity.moveSpeed} m/s
                    </div>
                  </div>
                  <div className="bg-[#d1d1d1] p-2 border border-[#777]">
                    <div className="font-bold text-[#555]">Hitbox</div>
                    <div>
                      {selectedEntity.hitbox.width}w x {selectedEntity.hitbox.height}h
                    </div>
                  </div>
                  <div className="bg-[#d1d1d1] p-2 border border-[#777]">
                    <div className="font-bold text-[#555]">AI Behavior</div>
                    <div className="font-mono">{selectedEntity.aiBehavior}</div>
                  </div>
                </div>

                <div className="bg-[#d1d1d1] p-2 border border-[#777]">
                  <div className="font-bold text-[#555]">Model & Texture Reference</div>
                  <div className="font-mono">Model: {selectedEntity.modelId}</div>
                  <div className="font-mono">Texture: {selectedEntity.textureKey}</div>
                  <div className="font-mono">File: {selectedEntity.assetFile}</div>
                </div>

                <div className="bg-[#d1d1d1] p-2 border border-[#777]">
                  <div className="font-bold text-[#555]">Animation Clips</div>
                  <div className="font-mono">
                    Idle: {selectedEntity.animations.idle} | Walk: {selectedEntity.animations.walk}
                    {selectedEntity.animations.attack ? ` | Attack: ${selectedEntity.animations.attack}` : ''}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: Texture Pack Importer & Atlas */}
        {tab === 'textures' && (
          <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-1">
            <div className="bg-[#b6b6b6] border-2 border-[#555] p-3 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold">Import External Texture Pack</div>
                  <div className="text-[11px] text-[#333]">
                    Select multiple 16x16 PNG files (e.g. <code>stone.png</code>, <code>grass_top.png</code>,
                    optional <code>pack.json</code>) or select an entire folder. Vertical sprite strips (e.g.
                    16x64) auto-animate.
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <label className="mc-btn px-3 py-1.5 text-xs font-bold cursor-pointer">
                    Select PNG Files...
                    <input
                      type="file"
                      multiple
                      accept="image/png,image/webp,.json"
                      className="hidden"
                      onChange={(e) => handleBatchImport(e.target.files)}
                    />
                  </label>
                  <label className="mc-btn px-3 py-1.5 text-xs font-bold cursor-pointer">
                    Select Pack Folder...
                    <input
                      type="file"
                      multiple
                      {...folderInputProps}
                      className="hidden"
                      onChange={(e) => handleBatchImport(e.target.files)}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="mc-btn px-3 py-1.5 text-xs font-bold"
                  >
                    Reset Default
                  </button>
                </div>
              </div>

              {importReport && (
                <div className="bg-[#d1d1d1] border border-[#666] p-2 text-[11px]">
                  <div className="font-bold">
                    Imported {importReport.importedKeys.length} texture(s) into "{importReport.packName}"
                  </div>
                  {importReport.importedKeys.length > 0 && (
                    <div className="font-mono text-[#14532d] truncate">
                      Matched: {importReport.importedKeys.join(', ')}
                    </div>
                  )}
                  {importReport.unmatchedFiles.length > 0 && (
                    <div className="font-mono text-[#7f1d1d] truncate">
                      Unmatched: {importReport.unmatchedFiles.join(', ')}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {descriptors.map((desc) => {
                const src = desc.isMissingFallback
                  ? getMissingTextureUrl()
                  : getTexturePreviewUrl(desc.key);
                return (
                  <div
                    key={desc.key}
                    className="bg-[#b6b6b6] border border-[#555] p-2 flex items-center gap-2"
                  >
                    <img
                      src={src}
                      alt={desc.key}
                      className="w-9 h-9 pixelated border border-[#333] bg-[#1e1e1e] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold truncate" title={desc.key}>
                        {desc.key}
                      </div>
                      <div className="text-[10px] font-mono text-[#333] truncate" title={desc.assetPath}>
                        {desc.assetPath}
                      </div>
                      <div className="flex items-center gap-1 mt-0.5">
                        {desc.isCustom && (
                          <span className="bg-[#15803d] text-white px-1 text-[9px] font-bold">
                            CUSTOM
                          </span>
                        )}
                        {desc.animated && (
                          <span className="bg-[#1d4ed8] text-white px-1 text-[9px] font-bold">
                            {desc.frameCount}F ANIM
                          </span>
                        )}
                        {desc.isMissingFallback && (
                          <span className="bg-[#701a75] text-white px-1 text-[9px] font-bold">
                            FALLBACK
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
