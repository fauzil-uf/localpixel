/**
 * Daily cleanup script for expired saved_files (> 7 days).
 * Run with Node.js 22+:
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/purge-expired.ts
 *
 * Uses the Storage API (never direct SQL delete on storage.objects) so underlying files are reclaimed.
 */
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceRoleKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.');
  process.exit(1);
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

interface ExpiredRow {
  id: string;
  path: string;
  size_bytes: number;
}

async function main(): Promise<void> {
  const nowIso = new Date().toISOString();

  const { data: expired, error: queryErr } = await supabase
    .from('saved_files')
    .select('id, path, size_bytes')
    .lt('expires_at', nowIso)
    .limit(500);

  if (queryErr) {
    throw new Error(`Failed to query expired files: ${queryErr.message}`);
  }

  const rows = (expired ?? []) as ExpiredRow[];
  if (rows.length === 0) {
    console.log(`[purge-expired] No expired files found at ${nowIso}.`);
    return;
  }

  const paths = rows.map((r) => r.path);
  const { error: storageErr } = await supabase.storage.from('results').remove(paths);
  if (storageErr) {
    throw new Error(`Failed to remove objects from Storage: ${storageErr.message}`);
  }

  const ids = rows.map((r) => r.id);
  const { error: deleteErr } = await supabase.from('saved_files').delete().in('id', ids);
  if (deleteErr) {
    throw new Error(`Failed to delete expired rows: ${deleteErr.message}`);
  }

  const reclaimedBytes = rows.reduce((sum, r) => sum + Number(r.size_bytes || 0), 0);
  console.log(
    `[purge-expired] Removed ${rows.length} expired file(s), reclaimed ${(reclaimedBytes / (1024 * 1024)).toFixed(2)} MB.`,
  );
}

main().catch((err) => {
  console.error('[purge-expired] Error:', err);
  process.exit(1);
});
