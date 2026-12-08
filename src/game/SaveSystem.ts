import { GameSettings, SaveData } from './types';
import { migrateSaveData } from './WorldMigration';

const SAVE_KEY = 'silent_craft_world_save_v1';
const SETTINGS_KEY = 'silent_craft_settings_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  renderDistance: 5,
  fov: 75,
  sensitivity: 1.0,
  volume: 0.6,
  muted: false,
  showCoords: false,
};

export class SaveSystem {
  static hasSave(): boolean {
    try {
      return localStorage.getItem(SAVE_KEY) !== null;
    } catch {
      return false;
    }
  }

  static saveWorld(data: SaveData): boolean {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      return true;
    } catch (err) {
      console.warn('Failed to save world to localStorage:', err);
      return false;
    }
  }

  static loadWorld(): SaveData | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SaveData;
      if (!parsed || typeof parsed.seed !== 'number' || !parsed.player) return null;
      return migrateSaveData(parsed);
    } catch {
      return null;
    }
  }

  static clearSave(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // ignore
    }
  }

  static saveSettings(settings: GameSettings): void {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }

  static loadSettings(): GameSettings {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }
}
