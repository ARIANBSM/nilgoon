import { createClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

/** True only when both public Supabase values are present at build time. */
export const isSupabaseConfigured = Boolean(url && anonKey && url.startsWith('https://'));

/**
 * Official Supabase client. Only the PUBLIC anon key is used here — never a
 * service-role key. Sessions are persisted by the SDK (autoRefreshToken), so
 * the user stays signed in across refreshes until they log out.
 */
export const supabase = isSupabaseConfigured
  ? createClient(url!, anonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    })
  : null;
