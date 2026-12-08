import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ServiceUnavailableError } from '@/lib/db/errors';

let cachedServiceClient: SupabaseClient | null = null;
let cachedConfigKey = '';

function isPlaceholder(value: string | undefined, markers: string[]): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return markers.some((m) => trimmed.includes(m));
}

export function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return (
    !isPlaceholder(url, ['your-project-id']) &&
    !isPlaceholder(serviceKey, ['your-supabase-service-role-key'])
  );
}

/**
 * Returns a server-only Supabase client authenticated with `SUPABASE_SERVICE_ROLE_KEY`.
 * - Never exposes or reads `SUPABASE_SERVICE_ROLE_KEY` on the client.
 * - In production, fails loudly instead of silently falling back to local JSON storage.
 */
export function getServerSupabaseClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  const urlMissing = isPlaceholder(url, ['your-project-id']);
  const serviceKeyMissing = isPlaceholder(serviceKey, ['your-supabase-service-role-key']);

  if (urlMissing || serviceKeyMissing) {
    if (isProductionRuntime()) {
      throw new ServiceUnavailableError(
        'Supabase server configuration is incomplete. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.',
        'SUPABASE_NOT_CONFIGURED'
      );
    }
    return null;
  }

  const key = `${url}::${serviceKey}`;
  if (!cachedServiceClient || cachedConfigKey !== key) {
    cachedServiceClient = createClient(url!, serviceKey!, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    cachedConfigKey = key;
  }

  return cachedServiceClient;
}
