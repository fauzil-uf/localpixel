import { describe, expect, it } from 'vitest';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';

describe('supabase lazy config guard', () => {
  it('stays cleanly disabled with zero network client when env vars are unset', () => {
    expect(isSupabaseConfigured()).toBe(false);
    expect(getSupabaseClient()).toBeNull();
  });
});
