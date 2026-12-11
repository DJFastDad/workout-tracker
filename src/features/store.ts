import { create } from 'zustand';
import { settingsRepo } from '../data/repo';
import type { Settings } from '../data/types';
import type { StorageStatus } from '../data/storage';

interface AppState {
  settings: Settings | null;
  storage: StorageStatus;
  setSettings: (s: Settings) => void;
  setStorage: (s: StorageStatus) => void;
  patchSettings: (p: Partial<Settings>) => Promise<void>;
}

export const useApp = create<AppState>((set) => ({
  settings: null,
  storage: 'unsupported',
  setSettings: (settings) => set({ settings }),
  setStorage: (storage) => set({ storage }),
  patchSettings: async (p) => {
    const next = await settingsRepo.update(p);
    set({ settings: next });
  },
}));
