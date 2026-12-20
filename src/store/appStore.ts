import { create } from 'zustand';
import {
  loadLocalHistory,
  loadLocalPresets,
  saveLocalHistory,
  saveLocalPresets,
  type LocalHistoryItem,
  type LocalPreset,
  type ToolId,
} from '../lib/localStore';

export interface ToastItem {
  id: string;
  message: string;
  variant: 'info' | 'success' | 'warning' | 'error';
  actionLabel?: string;
  onAction?: () => void;
  persist?: boolean;
}

interface AppStoreState {
  // In-memory handoff for Smart Dropzone & tool-to-tool chaining
  pendingFiles: File[];
  setPendingFiles: (files: File[]) => void;
  consumePendingFiles: () => File[];

  // Live screen-reader announcer
  announcement: string;
  announce: (msg: string) => void;

  // Toasts (max 3 stacked)
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => string;
  dismissToast: (id: string) => void;

  // Local presets & history
  presets: LocalPreset[];
  addPreset: (tool: ToolId, name: string, settings: Record<string, unknown>) => boolean;
  deletePreset: (id: string) => void;
  replacePresets: (presets: LocalPreset[]) => void;

  history: LocalHistoryItem[];
  recordHistory: (entries: Array<Omit<LocalHistoryItem, 'id' | 'createdAt'>>) => void;
  clearHistory: () => void;
  hydrateFromCloud: (presets: LocalPreset[], history: LocalHistoryItem[]) => void;
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  pendingFiles: [],
  setPendingFiles: (files) => set({ pendingFiles: files }),
  consumePendingFiles: () => {
    const files = get().pendingFiles;
    if (files.length > 0) set({ pendingFiles: [] });
    return files;
  },

  announcement: '',
  announce: (msg) => set({ announcement: msg }),

  toasts: [],
  pushToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-2), { ...toast, id }],
    }));
    if (!toast.persist && toast.variant !== 'error') {
      window.setTimeout(() => {
        get().dismissToast(id);
      }, 5000);
    }
    return id;
  },
  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),

  presets: loadLocalPresets(),
  addPreset: (tool, name, settings) => {
    const trimmed = name.trim().slice(0, 40);
    if (!trimmed) return false;
    const existing = get().presets;
    if (existing.length >= 20) return false;
    const next: LocalPreset[] = [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tool,
        name: trimmed,
        settings,
        createdAt: new Date().toISOString(),
      },
      ...existing,
    ];
    saveLocalPresets(next);
    set({ presets: next });
    return true;
  },
  deletePreset: (id) => {
    const next = get().presets.filter((p) => p.id !== id);
    saveLocalPresets(next);
    set({ presets: next });
  },
  replacePresets: (presets) => {
    const trimmed = presets.slice(0, 20);
    saveLocalPresets(trimmed);
    set({ presets: trimmed });
  },

  history: loadLocalHistory(),
  recordHistory: (entries) => {
    if (entries.length === 0) return;
    const now = new Date().toISOString();
    const mapped: LocalHistoryItem[] = entries.map((e) => ({
      ...e,
      fileLabel: e.fileLabel.slice(0, 80),
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: now,
    }));
    const next = [...mapped, ...get().history].slice(0, 50);
    saveLocalHistory(next);
    set({ history: next });
  },
  clearHistory: () => {
    saveLocalHistory([]);
    set({ history: [] });
  },
  hydrateFromCloud: (cloudPresets, cloudHistory) => {
    if (cloudPresets.length > 0) {
      saveLocalPresets(cloudPresets);
      set({ presets: cloudPresets.slice(0, 20) });
    }
    if (cloudHistory.length > 0) {
      saveLocalHistory(cloudHistory);
      set({ history: cloudHistory.slice(0, 50) });
    }
  },
}));
