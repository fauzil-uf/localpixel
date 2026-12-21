import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';

describe('supabase lazy config guard', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('stays cleanly disabled with zero network client when env vars are unset', () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    expect(isSupabaseConfigured()).toBe(false);
    expect(getSupabaseClient()).toBeNull();
  });
});
