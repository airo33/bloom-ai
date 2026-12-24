// In-app purchases via RevenueCat, wrapping StoreKit on iOS.
//
// Mode selection:
//   - If EXPO_PUBLIC_REVENUECAT_IOS_KEY is set, we use the real
//     react-native-purchases SDK against App Store billing.
//   - If not set, we run in MOCK mode that mirrors the previous behaviour
//     (tap "subscribe" -> tier is set locally) so the dev flow keeps
//     working until RevenueCat + App Store Connect are wired up.
//
// iOS only — Android/Google Play billing was removed (see git history,
// commit 31f1a34, for the dual-platform version) since the app ships on
// the App Store only.
//
// The public surface is the same in both modes so callers (Subscription
// screen, app startup) never branch on which mode is active.

import { Platform } from 'react-native';
import Constants from 'expo-constants';
import type { PaidTierId, TierData } from '../data/subscriptionTiers';
import { TIERS, TIER_ORDER } from '../data/subscriptionTiers';

// Lazily required so a missing native module (e.g. running the JS bundle
// on a build that doesn't have the RC native side baked in) doesn't crash
// the bundle parse. We catch and downgrade to mock.
type PurchasesModule = typeof import('react-native-purchases').default;
type Offering = import('react-native-purchases').PurchasesOffering;
type Package = import('react-native-purchases').PurchasesPackage;
type CustomerInfo = import('react-native-purchases').CustomerInfo;

function readKey(key: string): string | undefined {
  const fromEnv = process.env[`EXPO_PUBLIC_${key}`];
  if (fromEnv) return fromEnv;
  const extra = Constants.expoConfig?.extra as Record<string, string> | undefined;
  return extra?.[key];
}

const ENTITLEMENT_ID = 'pro';
const IOS_KEY = readKey('REVENUECAT_IOS_KEY');

let purchasesMod: PurchasesModule | null = null;
let mode: 'real' | 'mock' = 'mock';
let initialized = false;

function loadPurchases(): PurchasesModule | null {
  if (purchasesMod) return purchasesMod;
  try {
    // require so a missing native module doesn't break the JS bundle at parse
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    purchasesMod = require('react-native-purchases').default as PurchasesModule;
    return purchasesMod;
  } catch {
    return null;
  }
}

/** One-shot init at app startup. Idempotent. */
export async function setupIap(opts: { userId?: string | null }): Promise<void> {
  if (initialized) return;
  initialized = true;

  const purchases = loadPurchases();

  if (Platform.OS !== 'ios' || !IOS_KEY || !purchases) {
    mode = 'mock';
    // eslint-disable-next-line no-console
    console.log(
      `[iap] running in MOCK mode (${Platform.OS !== 'ios' ? 'non-iOS platform' : !IOS_KEY ? 'no RC API key' : 'native module missing'})`,
    );
    return;
  }

  try {
    await purchases.configure({
      apiKey: IOS_KEY,
      appUserID: opts.userId ?? null,
    });
    mode = 'real';
    // eslint-disable-next-line no-console
    console.log('[iap] RevenueCat configured');
  } catch (err) {
    mode = 'mock';
    // eslint-disable-next-line no-console
    console.warn('[iap] RevenueCat init failed, falling back to mock:', err);
  }
}

/** When the user logs in or out, RC needs to know so it scopes the
 *  customer info correctly. No-op in mock mode. */
export async function setIapUser(userId: string | null): Promise<void> {
  if (mode !== 'real') return;
  const purchases = loadPurchases();
  if (!purchases) return;
  try {
    if (userId) await purchases.logIn(userId);
    else await purchases.logOut();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[iap] setIapUser failed:', err);
  }
}

export interface OfferingPackage {
  /** Our internal tier id — used everywhere else in the app. */
  tierId: PaidTierId;
  /** RC package object (real mode) or null (mock). */
  rcPackage: Package | null;
  /** Localized price string ("$9.99") chosen by the App Store. */
  priceString: string;
  /** TierData for UI rendering. */
  tier: TierData;
}

/**
 * Get the offerings to render on the subscription screen.
 * In mock mode we hand back the hardcoded TIERS with their built-in
 * USD price strings.
 */
export async function getOfferings(): Promise<OfferingPackage[]> {
  if (mode !== 'real') {
    return mockOfferings();
  }

  const purchases = loadPurchases();
  if (!purchases) return mockOfferings();

  try {
    const offerings = await purchases.getOfferings();
    const current: Offering | null = offerings.current;
    if (!current) return mockOfferings();

    // Map RC packages back to our 3 known tiers by identifier convention:
    // product IDs configured in App Store Connect / RC dashboard, e.g.
    // "com.airo33.recova.monthly" / "...bimonthly" / "...semiannual".
    const mapped: OfferingPackage[] = [];
    for (const tierId of TIER_ORDER) {
      const tier = TIERS[tierId];
      const pkg = current.availablePackages.find((p) =>
        p.identifier.toLowerCase().includes(tierId) ||
        p.product.identifier.toLowerCase().includes(tierId),
      );
      mapped.push({
        tierId,
        rcPackage: pkg ?? null,
        priceString: pkg?.product.priceString ?? tier.price,
        tier,
      });
    }
    return mapped;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[iap] getOfferings failed, using mock:', err);
    return mockOfferings();
  }
}

function mockOfferings(): OfferingPackage[] {
  return TIER_ORDER.map((id) => ({
    tierId: id,
    rcPackage: null,
    priceString: TIERS[id].price,
    tier: TIERS[id],
  }));
}

export interface PurchaseResult {
  success: boolean;
  /** True iff the user has the "pro" entitlement active after the call. */
  entitlementActive: boolean;
  /** Set when the user cancelled the purchase dialog mid-flow. */
  userCancelled?: boolean;
  /** Raw error for diagnostic surfaces. */
  error?: string;
  /** Tier actually granted, derived from RevenueCat's own product id.
   *  Only meaningful when entitlementActive is true in real mode. */
  tier?: PaidTierId;
}

/**
 * Initiate purchase of a package. In mock mode this just returns success
 * — the caller writes the tier into the local store as before.
 */
export async function purchasePackage(item: OfferingPackage): Promise<PurchaseResult> {
  if (mode !== 'real') {
    // Mock: pretend it succeeded.
    return { success: true, entitlementActive: true };
  }

  if (!item.rcPackage) {
    // Real mode but no RC package matched this tier -- a product-id
    // mapping problem (App Store Connect / RC dashboard), never a
    // legitimate "nothing to purchase" state. Must fail loudly: falling
    // through to the mock "pretend success" path here would silently
    // grant a free entitlement with no payment ever taken.
    return {
      success: false,
      entitlementActive: false,
      error: 'This plan is not available for purchase right now.',
    };
  }

  const purchases = loadPurchases();
  if (!purchases) {
    return {
      success: false,
      entitlementActive: false,
      error: 'Purchases are temporarily unavailable. Please try again later.',
    };
  }

  try {
    const { customerInfo } = await purchases.purchasePackage(item.rcPackage);
    return {
      success: true,
      entitlementActive: hasProEntitlement(customerInfo),
    };
  } catch (err) {
    const e = err as { userCancelled?: boolean; message?: string };
    if (e?.userCancelled) {
      return { success: false, entitlementActive: false, userCancelled: true };
    }
    return {
      success: false,
      entitlementActive: false,
      error: e?.message ?? String(err),
    };
  }
}

/** Check the current entitlement state without a purchase attempt. */
export async function getEntitlementStatus(): Promise<{ active: boolean; tier: PaidTierId | null }> {
  if (mode !== 'real') return { active: false, tier: null };
  const purchases = loadPurchases();
  if (!purchases) return { active: false, tier: null };
  try {
    const customerInfo = await purchases.getCustomerInfo();
    const ent = customerInfo.entitlements.active[ENTITLEMENT_ID];
    if (!ent) return { active: false, tier: null };
    return { active: true, tier: tierFromProductId(ent.productIdentifier) };
  } catch {
    return { active: false, tier: null };
  }
}

/** "Restore purchases" button handler — re-syncs with the store. */
export async function restorePurchases(): Promise<PurchaseResult> {
  if (mode !== 'real') {
    return { success: true, entitlementActive: false };
  }
  const purchases = loadPurchases();
  if (!purchases) return { success: true, entitlementActive: false };
  try {
    const customerInfo = await purchases.restorePurchases();
    const active = hasProEntitlement(customerInfo);
    const ent = customerInfo.entitlements.active[ENTITLEMENT_ID];
    return {
      success: true,
      entitlementActive: active,
      tier: active && ent ? tierFromProductId(ent.productIdentifier) : undefined,
    };
  } catch (err) {
    return {
      success: false,
      entitlementActive: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function hasProEntitlement(info: CustomerInfo): boolean {
  return Boolean(info.entitlements.active[ENTITLEMENT_ID]);
}

function tierFromProductId(productId: string): PaidTierId {
  const id = productId.toLowerCase();
  if (id.includes('semiannual')) return 'semiannual';
  if (id.includes('bimonthly')) return 'bimonthly';
  return 'monthly';
}

/** Subscription screen hides the "Restore purchases" link when this is true. */
export function isIapMockMode(): boolean {
  return mode === 'mock';
}
