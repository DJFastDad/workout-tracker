import { create } from 'zustand';
import { settingsRepo } from '../data/repo';
import type { Settings } from '../data/types';
import type { StorageStatus } from '../data/storage';

interface AppState {
  toast: string | null;
  showToast: (message: string) => void;
  settings: Settings | null;
  storage: StorageStatus;
  setSettings: (s: Settings) => void;
  setStorage: (s: StorageStatus) => void;
  patchSettings: (p: Partial<Settings>) => Promise<void>;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useApp = create<AppState>((set) => ({
  toast: null,
  showToast: (message) => {
    clearTimeout(toastTimer);
    set({ toast: message });
    toastTimer = setTimeout(() => set({ toast: null }), 3500);
  },
  settings: null,
  storage: 'unsupported',
  setSettings: (settings) => set({ settings }),
  setStorage: (storage) => set({ storage }),
  patchSettings: async (p) => {
    const next = await settingsRepo.update(p);
    set({ settings: next });
  },
}));

export const useUnit = (): 'kg' | 'lb' => useApp((s) => s.settings?.unit ?? 'kg');
