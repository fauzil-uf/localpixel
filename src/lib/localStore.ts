export type ToolId =
  | 'pdf_compress'
  | 'image_compress'
  | 'image_background'
  | 'image_resize'
  | 'image_convert'
  | 'image_to_pdf'
  | 'pdf_to_image'
  | 'pdf_merge';

export interface LocalPreset {
  id: string;
  tool: ToolId;
  name: string;
  settings: Record<string, unknown>;
  createdAt: string;
}

export interface LocalHistoryItem {
  id: string;
  tool: ToolId;
  fileLabel: string;
  bytesBefore: number;
  bytesAfter: number;
  createdAt: string;
}

const PRESETS_KEY = 'localpixel-presets-v1';
const HISTORY_KEY = 'localpixel-history-v1';
const MAX_PRESETS = 20;
const MAX_HISTORY = 50;

export function loadLocalPresets(): LocalPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalPresets(presets: LocalPreset[]): void {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(presets.slice(0, MAX_PRESETS)));
  } catch {
    // ignore quota errors
  }
}

export function loadLocalHistory(): LocalHistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalHistory(items: LocalHistoryItem[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, MAX_HISTORY)));
  } catch {
    // ignore quota errors
  }
}
