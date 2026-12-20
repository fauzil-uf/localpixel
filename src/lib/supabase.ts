import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;

function readEnv(): { url: string; anonKey: string } {
  const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = readEnv();
  return (
    url.startsWith('https://') &&
    !url.includes('YOUR_PROJECT_REF') &&
    anonKey.length > 20 &&
    !anonKey.includes('YOUR_SUPABASE_ANON_KEY')
  );
}

/**
 * Checks whether the browser already has a Supabase auth token or is returning from an OAuth/Magic-Link redirect.
 * Guests who never signed in skip Supabase initialization completely (zero network requests).
 */
export function hasSupabaseSessionHint(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const href = window.location.href;
    if (
      href.includes('access_token=') ||
      href.includes('code=') ||
      href.includes('type=magiclink')
    ) {
      return true;
    }
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
        return true;
      }
    }
  } catch {
    // Sandboxed iframe without localStorage access
  }
  return false;
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (cachedClient) return cachedClient;
  const { url, anonKey } = readEnv();
  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return cachedClient;
}
