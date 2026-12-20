import { triggerBlobDownload } from './download';
import { sanitizeFileName, splitFileName } from './format';
import type { LocalHistoryItem, LocalPreset, ToolId } from './localStore';
import { getSupabaseClient } from './supabase';

export const CLOUD_LIMITS = {
  MAX_FILE_BYTES: 5 * 1024 * 1024, // 5 MB per saved file
  MAX_USER_BYTES: 25 * 1024 * 1024, // 25 MB total library per user
  EXPIRY_DAYS: 7,
} as const;

export interface CloudSavedFile {
  id: string;
  fileName: string;
  mimeType: string;
  path: string;
  sizeBytes: number;
  sha256: string;
  expiresAt: string;
  createdAt: string;
}

export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(hashBuffer);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function fetchCloudPresets(): Promise<LocalPreset[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('presets')
    .select('id, tool, name, settings, created_at')
    .order('created_at', { ascending: false })
    .limit(20);
  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id as string,
    tool: row.tool as ToolId,
    name: row.name as string,
    settings: (row.settings ?? {}) as Record<string, unknown>,
    createdAt: row.created_at as string,
  }));
}

export async function createCloudPreset(
  userId: string,
  tool: ToolId,
  name: string,
  settings: Record<string, unknown>,
): Promise<LocalPreset | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data, error } = await sb
    .from('presets')
    .insert({ user_id: userId, tool, name: name.trim().slice(0, 40), settings })
    .select('id, tool, name, settings, created_at')
    .single();
  if (error || !data) return null;
  return {
    id: data.id as string,
    tool: data.tool as ToolId,
    name: data.name as string,
    settings: (data.settings ?? {}) as Record<string, unknown>,
    createdAt: data.created_at as string,
  };
}

export async function deleteCloudPreset(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  await sb.from('presets').delete().eq('id', id);
}

export async function fetchCloudHistory(): Promise<LocalHistoryItem[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('history')
    .select('id, tool, file_label, bytes_before, bytes_after, created_at')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id as string,
    tool: row.tool as ToolId,
    fileLabel: row.file_label as string,
    bytesBefore: Number(row.bytes_before),
    bytesAfter: Number(row.bytes_after),
    createdAt: row.created_at as string,
  }));
}

export async function insertCloudHistoryBatch(
  userId: string,
  entries: Array<{ tool: ToolId; fileLabel: string; bytesBefore: number; bytesAfter: number }>,
): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb || entries.length === 0) return;
  await sb.from('history').insert(
    entries.map((e) => ({
      user_id: userId,
      tool: e.tool,
      file_label: e.fileLabel.slice(0, 80),
      bytes_before: e.bytesBefore,
      bytes_after: e.bytesAfter,
    })),
  );
}

export async function clearCloudHistory(userId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  await sb.from('history').delete().eq('user_id', userId);
}

export async function fetchSavedFiles(): Promise<CloudSavedFile[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('saved_files')
    .select('id, file_name, mime_type, path, size_bytes, sha256, expires_at, created_at')
    .order('created_at', { ascending: false });
  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id as string,
    fileName: row.file_name as string,
    mimeType: row.mime_type as string,
    path: row.path as string,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256 as string,
    expiresAt: row.expires_at as string,
    createdAt: row.created_at as string,
  }));
}

export type SaveFileOutcome =
  | { status: 'saved'; file: CloudSavedFile; deduplicated: boolean }
  | { status: 'error'; code: 'OFFLINE' | 'TOO_LARGE' | 'QUOTA_EXCEEDED' | 'NOT_CONFIGURED' | 'UNKNOWN'; message: string };

export async function saveBlobToLibrary(
  userId: string,
  blob: Blob,
  rawName: string,
): Promise<SaveFileOutcome> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { status: 'error', code: 'OFFLINE', message: 'Offline' };
  }
  const sb = getSupabaseClient();
  if (!sb) {
    return { status: 'error', code: 'NOT_CONFIGURED', message: 'Supabase not configured' };
  }
  if (blob.size <= 0 || blob.size > CLOUD_LIMITS.MAX_FILE_BYTES) {
    return { status: 'error', code: 'TOO_LARGE', message: 'Max 5 MB per saved file' };
  }

  const fileName = sanitizeFileName(rawName);
  const { ext } = splitFileName(fileName);
  const safeExt = ext || 'bin';
  const buf = await blob.arrayBuffer();
  const sha256 = await sha256Hex(buf);
  const nextExpiry = new Date(Date.now() + CLOUD_LIMITS.EXPIRY_DAYS * 86_400_000).toISOString();

  // 1. Dedup check: if (user_id, sha256) already exists, extend expiry instead of re-uploading
  const { data: existing } = await sb
    .from('saved_files')
    .select('id, file_name, mime_type, path, size_bytes, sha256, expires_at, created_at')
    .eq('user_id', userId)
    .eq('sha256', sha256)
    .maybeSingle();

  if (existing) {
    const { data: updated } = await sb
      .from('saved_files')
      .update({ expires_at: nextExpiry })
      .eq('id', existing.id)
      .select('id, file_name, mime_type, path, size_bytes, sha256, expires_at, created_at')
      .single();
    const row = updated ?? existing;
    return {
      status: 'saved',
      deduplicated: true,
      file: {
        id: row.id as string,
        fileName: row.file_name as string,
        mimeType: row.mime_type as string,
        path: row.path as string,
        sizeBytes: Number(row.size_bytes),
        sha256: row.sha256 as string,
        expiresAt: row.expires_at as string,
        createdAt: row.created_at as string,
      },
    };
  }

  // 2. Reserve row first so database trigger enforces 25 MB quota before upload
  const objectPath = `${userId}/${sha256}.${safeExt}`;
  const { data: reserved, error: reserveErr } = await sb
    .from('saved_files')
    .insert({
      user_id: userId,
      file_name: fileName,
      mime_type: blob.type || 'application/octet-stream',
      path: objectPath,
      size_bytes: blob.size,
      sha256,
      expires_at: nextExpiry,
    })
    .select('id, file_name, mime_type, path, size_bytes, sha256, expires_at, created_at')
    .single();

  if (reserveErr || !reserved) {
    const msg = reserveErr?.message ?? 'Reserve failed';
    if (msg.includes('QUOTA_EXCEEDED')) {
      return { status: 'error', code: 'QUOTA_EXCEEDED', message: msg };
    }
    return { status: 'error', code: 'UNKNOWN', message: msg };
  }

  // 3. Upload bytes to private Storage bucket `results`
  const { error: uploadErr } = await sb.storage
    .from('results')
    .upload(objectPath, blob, {
      contentType: blob.type || 'application/octet-stream',
      upsert: true,
    });

  if (uploadErr) {
    // Roll back reserved row on upload failure
    await sb.from('saved_files').delete().eq('id', reserved.id);
    return { status: 'error', code: 'UNKNOWN', message: uploadErr.message };
  }

  return {
    status: 'saved',
    deduplicated: false,
    file: {
      id: reserved.id as string,
      fileName: reserved.file_name as string,
      mimeType: reserved.mime_type as string,
      path: reserved.path as string,
      sizeBytes: Number(reserved.size_bytes),
      sha256: reserved.sha256 as string,
      expiresAt: reserved.expires_at as string,
      createdAt: reserved.created_at as string,
    },
  };
}

export async function extendSavedFile(id: string): Promise<string | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const nextExpiry = new Date(Date.now() + CLOUD_LIMITS.EXPIRY_DAYS * 86_400_000).toISOString();
  const { error } = await sb
    .from('saved_files')
    .update({ expires_at: nextExpiry })
    .eq('id', id);
  return error ? null : nextExpiry;
}

export async function downloadSavedFile(path: string, fileName: string): Promise<boolean> {
  const sb = getSupabaseClient();
  if (!sb) return false;
  // 60-second signed URL per PRD egress discipline
  const { data, error } = await sb.storage.from('results').createSignedUrl(path, 60);
  if (error || !data?.signedUrl) return false;
  const res = await fetch(data.signedUrl);
  if (!res.ok) return false;
  const blob = await res.blob();
  triggerBlobDownload(blob, fileName);
  return true;
}

export async function deleteSavedFile(id: string, path: string): Promise<boolean> {
  const sb = getSupabaseClient();
  if (!sb) return false;
  await sb.storage.from('results').remove([path]);
  const { error } = await sb.from('saved_files').delete().eq('id', id);
  return !error;
}

export async function deleteAllCloudAccountData(): Promise<{ ok: boolean; error?: string }> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, error: 'Supabase not configured' };

  const { error } = await sb.functions.invoke('delete-account', { method: 'POST' });
  if (error) {
    return { ok: false, error: error.message };
  }
  await sb.auth.signOut();
  return { ok: true };
}
