// Supabase client — session persistence uses LargeSecureStore (below):
// the Keychain-backed encryption key plus an AsyncStorage-held ciphertext.
// URL and anon key come from EXPO_PUBLIC_ env vars (set in .env).
//
// Defensive note: this module is loaded at app start. Anything that throws
// here would crash the app before any UI renders. We wrap initialization
// in a try/catch and fall back to a no-op placeholder client. Any code
// that actually uses Supabase (auth/sync) will then fail at call time
// with a clear error — much easier to debug than a generic launch crash.

import 'react-native-url-polyfill/auto';
import 'react-native-get-random-values';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as aesjs from 'aes-js';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';

const FETCH_TIMEOUT_MS = 25_000;

// IMPORTANT: must use LITERAL property access on process.env, not
// dynamic indexing. Metro's babel transform only inlines literal lookups
// at build time — `process.env[`EXPO_PUBLIC_${key}`]` stays in the
// bundle and resolves to `undefined` at runtime because React Native
// has no real process.env.
const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL ??
  (Constants.expoConfig?.extra as Record<string, string> | undefined)?.SUPABASE_URL;
const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
  (Constants.expoConfig?.extra as Record<string, string> | undefined)?.SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  // eslint-disable-next-line no-console
  console.warn(
    '[supabase] EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY missing.',
  );
}

// Supabase's session blob (access + refresh token, user metadata) can
// exceed iOS Keychain's per-item size limit, so we can't just hand
// expo-secure-store the raw session the way we do with AsyncStorage.
// This is Supabase's own documented pattern for Expo: encrypt the blob
// with a random per-key AES key, keep the (small) key in the Keychain,
// and store only the (unbounded-size) ciphertext in AsyncStorage.
class LargeSecureStore {
  private async encrypt(key: string, value: string): Promise<string> {
    const encryptionKey = crypto.getRandomValues(new Uint8Array(32));
    const cipher = new aesjs.ModeOfOperation.ctr(encryptionKey, new aesjs.Counter(1));
    const encryptedBytes = cipher.encrypt(aesjs.utils.utf8.toBytes(value));
    await SecureStore.setItemAsync(key, aesjs.utils.hex.fromBytes(encryptionKey));
    return aesjs.utils.hex.fromBytes(encryptedBytes);
  }

  private async decrypt(key: string, value: string): Promise<string | null> {
    const encryptionKeyHex = await SecureStore.getItemAsync(key);
    if (!encryptionKeyHex) return null;
    const cipher = new aesjs.ModeOfOperation.ctr(
      aesjs.utils.hex.toBytes(encryptionKeyHex),
      new aesjs.Counter(1),
    );
    const decryptedBytes = cipher.decrypt(aesjs.utils.hex.toBytes(value));
    return aesjs.utils.utf8.fromBytes(decryptedBytes);
  }

  async getItem(key: string): Promise<string | null> {
    const encrypted = await AsyncStorage.getItem(key);
    if (!encrypted) return null;
    try {
      return await this.decrypt(key, encrypted);
    } catch (err) {
      // Encryption key missing/corrupt (e.g. Keychain cleared independently
      // of AsyncStorage) -- treat as no session rather than crash. Supabase
      // will just require a fresh sign-in.
      // eslint-disable-next-line no-console
      console.warn('[supabase] session decrypt failed, clearing:', err);
      await this.removeItem(key);
      return null;
    }
  }

  async removeItem(key: string): Promise<void> {
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(key);
  }

  async setItem(key: string, value: string): Promise<void> {
    const encrypted = await this.encrypt(key, value);
    await AsyncStorage.setItem(key, encrypted);
  }
}

const fetchWithTimeout: typeof fetch = (input, init) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  return fetch(input, { ...init, signal: controller.signal })
    .catch((err: unknown) => {
      if (
        err &&
        typeof err === 'object' &&
        'name' in err &&
        (err as { name: string }).name === 'AbortError'
      ) {
        const e = new Error(
          `Request timed out after ${FETCH_TIMEOUT_MS / 1000}s — network is slow or unreachable`,
        );
        (e as Error & { code?: string }).code = 'TIMEOUT';
        throw e;
      }
      throw err;
    })
    .finally(() => clearTimeout(timer));
};

// Create the client lazily inside a try/catch. If createClient itself
// throws at import time (e.g. a polyfill issue on certain Android ROMs),
// we still keep the module exports defined so consumers don't blow up.
let _supabase: SupabaseClient;
try {
  _supabase = createClient(
    SUPABASE_URL ?? 'https://placeholder.supabase.co',
    SUPABASE_ANON_KEY ?? 'placeholder',
    {
      auth: {
        storage: new LargeSecureStore(),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
      global: {
        fetch: fetchWithTimeout,
      },
    },
  );
} catch (err) {
  // eslint-disable-next-line no-console
  console.error('[supabase] createClient failed:', err);
  // Minimum-viable stub so module-level imports don't crash. Any real
  // call (auth/getSession etc.) will throw and be caught by useAuth or
  // the api wrappers.
  _supabase = createClient('https://placeholder.supabase.co', 'placeholder') as SupabaseClient;
}

export const supabase = _supabase;
export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
export { SUPABASE_URL };
