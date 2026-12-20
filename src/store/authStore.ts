import type { User } from '@supabase/supabase-js';
import { create } from 'zustand';
import {
  clearCloudHistory,
  createCloudPreset,
  deleteAllCloudAccountData,
  deleteCloudPreset,
  deleteSavedFile,
  extendSavedFile,
  fetchCloudHistory,
  fetchCloudPresets,
  fetchSavedFiles,
  insertCloudHistoryBatch,
  saveBlobToLibrary,
  type CloudSavedFile,
  type SaveFileOutcome,
} from '../lib/cloudLibrary';
import type { ToolId } from '../lib/localStore';
import {
  getSupabaseClient,
  hasSupabaseSessionHint,
  isSupabaseConfigured,
} from '../lib/supabase';
import { useAppStore } from './appStore';

const CONSENT_KEY = 'localpixel-cloud-consent-v1';

function loadConsent(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) === 'accepted';
  } catch {
    return false;
  }
}

export interface PendingLibrarySave {
  blob: Blob;
  fileName: string;
}

interface AuthStoreState {
  configured: boolean;
  initialized: boolean;
  loading: boolean;
  user: User | null;
  authDialogOpen: boolean;
  consentAccepted: boolean;
  pendingSave: PendingLibrarySave | null;
  savedFiles: CloudSavedFile[];
  libraryLoading: boolean;

  setAuthDialogOpen: (open: boolean) => void;
  requestSaveToLibrary: (blob: Blob, fileName: string) => void;
  cancelPendingSave: () => void;
  confirmConsentAndSave: () => Promise<SaveFileOutcome | null>;

  initAuthIfHinted: () => Promise<void>;
  ensureAuthInitialized: () => Promise<void>;
  signInWithMagicLink: (email: string) => Promise<{ ok: boolean; error?: string }>;
  signInWithGoogle: () => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;

  refreshCloudData: () => Promise<void>;
  syncAddPreset: (tool: ToolId, name: string, settings: Record<string, unknown>) => Promise<boolean>;
  syncDeletePreset: (id: string) => Promise<void>;
  syncRecordHistory: (
    entries: Array<{ tool: ToolId; fileLabel: string; bytesBefore: number; bytesAfter: number }>,
  ) => Promise<void>;
  syncClearHistory: () => Promise<void>;

  extendFile: (id: string) => Promise<boolean>;
  removeSavedFile: (id: string, path: string) => Promise<boolean>;
  deleteEverything: () => Promise<{ ok: boolean; error?: string }>;
}

let authListenerAttached = false;

export const useAuthStore = create<AuthStoreState>((set, get) => ({
  configured: isSupabaseConfigured(),
  initialized: false,
  loading: false,
  user: null,
  authDialogOpen: false,
  consentAccepted: loadConsent(),
  pendingSave: null,
  savedFiles: [],
  libraryLoading: false,

  setAuthDialogOpen: (open) => {
    set({ authDialogOpen: open });
    if (open) void get().ensureAuthInitialized();
  },

  requestSaveToLibrary: (blob, fileName) => {
    const { user, configured, consentAccepted } = get();
    if (!configured) {
      set({ authDialogOpen: true });
      return;
    }
    if (!user) {
      set({ pendingSave: { blob, fileName }, authDialogOpen: true });
      return;
    }
    set({ pendingSave: { blob, fileName } });
    if (consentAccepted) {
      void get().confirmConsentAndSave();
    }
  },

  cancelPendingSave: () => set({ pendingSave: null }),

  confirmConsentAndSave: async () => {
    const { user, pendingSave } = get();
    if (!user || !pendingSave) return null;

    try {
      localStorage.setItem(CONSENT_KEY, 'accepted');
    } catch {
      // ignore
    }
    set({ consentAccepted: true });

    const { blob, fileName } = pendingSave;
    set({ pendingSave: null });

    const outcome = await saveBlobToLibrary(user.id, blob, fileName);
    const pushToast = useAppStore.getState().pushToast;

    if (outcome.status === 'saved') {
      set((state) => ({
        savedFiles: [
          outcome.file,
          ...state.savedFiles.filter((f) => f.id !== outcome.file.id),
        ],
      }));
      pushToast({
        message: outcome.deduplicated
          ? `"${fileName}" already in library — expiry extended 7 days.`
          : `Saved "${fileName}" to your library (expires in 7 days).`,
        variant: 'success',
      });
    } else {
      const msg =
        outcome.code === 'QUOTA_EXCEEDED'
          ? 'Your library is full (25 MB). Delete a saved file in Account to make space.'
          : outcome.code === 'TOO_LARGE'
            ? 'Files saved to library must be 5 MB or smaller. Compress it first.'
            : outcome.code === 'OFFLINE'
              ? 'You are offline. Saving to your library needs an internet connection.'
              : outcome.message;
      pushToast({ message: msg, variant: 'error' });
    }
    return outcome;
  },

  initAuthIfHinted: async () => {
    if (!isSupabaseConfigured()) return;
    if (!hasSupabaseSessionHint()) return;
    await get().ensureAuthInitialized();
  },

  ensureAuthInitialized: async () => {
    if (get().initialized || !isSupabaseConfigured()) return;
    const sb = getSupabaseClient();
    if (!sb) return;

    set({ loading: true });
    try {
      const {
        data: { session },
      } = await sb.auth.getSession();
      const currentUser = session?.user ?? null;
      set({ user: currentUser, initialized: true, loading: false });

      if (!authListenerAttached) {
        authListenerAttached = true;
        sb.auth.onAuthStateChange((_event, nextSession) => {
          const nextUser = nextSession?.user ?? null;
          set({ user: nextUser });
          if (nextUser) {
            void get().refreshCloudData();
          } else {
            set({ savedFiles: [] });
          }
        });
      }

      if (currentUser) {
        await get().refreshCloudData();
      }
    } catch {
      set({ initialized: true, loading: false });
    }
  },

  signInWithMagicLink: async (email) => {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, error: 'Supabase is not configured in .env.local yet.' };
    await get().ensureAuthInitialized();
    const redirectTo =
      typeof window !== 'undefined' && window.location.origin !== 'null'
        ? `${window.location.origin}/account`
        : undefined;
    const { error } = await sb.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectTo },
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  },

  signInWithGoogle: async () => {
    const sb = getSupabaseClient();
    if (!sb) return { ok: false, error: 'Supabase is not configured in .env.local yet.' };
    await get().ensureAuthInitialized();
    const redirectTo =
      typeof window !== 'undefined' && window.location.origin !== 'null'
        ? `${window.location.origin}/account`
        : undefined;
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  },

  signOut: async () => {
    const sb = getSupabaseClient();
    if (sb) await sb.auth.signOut();
    set({ user: null, savedFiles: [], pendingSave: null });
  },

  refreshCloudData: async () => {
    const user = get().user;
    if (!user) return;
    set({ libraryLoading: true });
    try {
      const [cloudPresets, cloudHistory, savedFiles] = await Promise.all([
        fetchCloudPresets(),
        fetchCloudHistory(),
        fetchSavedFiles(),
      ]);
      useAppStore.getState().hydrateFromCloud(cloudPresets, cloudHistory);
      set({ savedFiles });
    } finally {
      set({ libraryLoading: false });
    }
  },

  syncAddPreset: async (tool, name, settings) => {
    const user = get().user;
    if (!user) {
      return useAppStore.getState().addPreset(tool, name, settings);
    }
    const created = await createCloudPreset(user.id, tool, name, settings);
    if (!created) return false;
    useAppStore.getState().replacePresets([created, ...useAppStore.getState().presets]);
    return true;
  },

  syncDeletePreset: async (id) => {
    useAppStore.getState().deletePreset(id);
    if (get().user) {
      await deleteCloudPreset(id);
    }
  },

  syncRecordHistory: async (entries) => {
    useAppStore.getState().recordHistory(entries);
    const user = get().user;
    if (user && entries.length > 0) {
      await insertCloudHistoryBatch(user.id, entries);
    }
  },

  syncClearHistory: async () => {
    useAppStore.getState().clearHistory();
    const user = get().user;
    if (user) {
      await clearCloudHistory(user.id);
    }
  },

  extendFile: async (id) => {
    const nextExpiry = await extendSavedFile(id);
    if (!nextExpiry) return false;
    set((state) => ({
      savedFiles: state.savedFiles.map((f) =>
        f.id === id ? { ...f, expiresAt: nextExpiry } : f,
      ),
    }));
    return true;
  },

  removeSavedFile: async (id, path) => {
    const ok = await deleteSavedFile(id, path);
    if (ok) {
      set((state) => ({ savedFiles: state.savedFiles.filter((f) => f.id !== id) }));
    }
    return ok;
  },

  deleteEverything: async () => {
    const res = await deleteAllCloudAccountData();
    if (res.ok) {
      useAppStore.getState().replacePresets([]);
      useAppStore.getState().clearHistory();
      set({ user: null, savedFiles: [], pendingSave: null });
    }
    return res;
  },
}));
