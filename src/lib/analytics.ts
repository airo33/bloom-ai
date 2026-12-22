// Lightweight PostHog wrapper that gracefully no-ops when the API key
// isn't configured yet. Same auto-detect pattern as iap.ts — once the
// user creates a PostHog project and sets EXPO_PUBLIC_POSTHOG_KEY in
// EAS env vars (and rebuilds), every track() call starts shipping
// real events without code changes.
//
// We lazy-require so a missing native module never crashes the bundle.

import { Platform } from 'react-native';

const POSTHOG_KEY = process.env.EXPO_PUBLIC_POSTHOG_KEY;
const POSTHOG_HOST = process.env.EXPO_PUBLIC_POSTHOG_HOST ?? 'https://us.i.posthog.com';

type PostHogInstance = {
  identify: (id: string, props?: Record<string, unknown>) => void;
  capture: (event: string, props?: Record<string, unknown>) => void;
  reset: () => void;
  screen: (name: string, props?: Record<string, unknown>) => void;
  logger: Record<
    'info' | 'warn' | 'error',
    (body: string, attributes?: Record<string, unknown>) => void
  >;
};

let instance: PostHogInstance | null = null;
let initialized = false;

function loadSdk(): unknown {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('posthog-react-native');
  } catch {
    return null;
  }
}

export async function setupAnalytics(): Promise<void> {
  if (initialized) return;
  initialized = true;

  if (!POSTHOG_KEY) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.error(
        'EXPO_PUBLIC_POSTHOG_KEY variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once EXPO_PUBLIC_POSTHOG_KEY is configured',
      );
    }
    return;
  }
  const sdk = loadSdk();
  if (!sdk) return;

  try {
    const PostHogCtor = (sdk as { PostHog?: new (...args: unknown[]) => PostHogInstance }).PostHog;
    if (!PostHogCtor) return;
    instance = new PostHogCtor(POSTHOG_KEY, {
      host: POSTHOG_HOST,
      enableSessionReplay: false,
      defaultOptIn: true,
      // Global error tracking: uncaught JS exceptions and unhandled promise
      // rejections are captured by the SDK's own handlers.
      errorTracking: {
        autocapture: {
          uncaughtExceptions: true,
          unhandledRejections: true,
        },
      },
      // Log capture: only lines emitted through log() below are sent.
      logs: {
        serviceName: 'bloom-ai',
        environment: __DEV__ ? 'development' : 'production',
      },
    });
    log('info', 'analytics ready', { platform: Platform.OS });
    // eslint-disable-next-line no-console
    console.log('[analytics] PostHog ready');
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[analytics] init failed:', err);
  }
}

/** Tie subsequent events to a user. Pass null on sign-out to reset. */
export function identify(userId: string | null, props?: Record<string, unknown>): void {
  if (!instance) return;
  try {
    if (userId) instance.identify(userId, { platform: Platform.OS, ...props });
    else instance.reset();
  } catch {
    // ignore
  }
}

/** Record an event. No-op if analytics not configured. */
export function track(event: string, props?: Record<string, unknown>): void {
  if (!instance) return;
  try {
    instance.capture(event, props);
  } catch {
    // ignore
  }
}

/**
 * Send a structured log line to PostHog Logs. Uses a dedicated path: the
 * app's own console output is NOT exported. Never pass secrets, request
 * bodies or user data in attributes. No-op if analytics not configured.
 */
export function log(
  level: 'info' | 'warn' | 'error',
  body: string,
  attributes?: Record<string, unknown>,
): void {
  if (!instance) return;
  try {
    instance.logger[level](body, attributes);
  } catch {
    // ignore
  }
}

/** Record a screen view. */
export function trackScreen(name: string, props?: Record<string, unknown>): void {
  if (!instance) return;
  try {
    instance.screen(name, props);
  } catch {
    // ignore
  }
}
