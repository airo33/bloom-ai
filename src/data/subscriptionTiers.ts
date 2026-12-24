// Subscription tier metadata — ported from prototype's `PD` object.
// Used by SubscriptionScreen and the badge on Home.
//
// Pricing math (v1.3.0):
//   Monthly    $9.99/mo   (baseline)
//   2 Months   $14.99     ≈ $7.50/mo effective (25% off monthly)
//   6 Months   $29.99     ≈ $5.00/mo effective (50% off monthly)
//
// Trial lengths scale with commitment to nudge users toward 6 Months:
// 3d monthly, 7d 2-months, 14d 6-months.

import type { SubscriptionTier } from '../types/plan';

export type PaidTierId = Exclude<SubscriptionTier, null | 'trial'>;

export interface TierData {
  id: PaidTierId;
  name: string;
  price: string;
  per: string;
  cta: string;
  note: string;
  badgeLabel: string;
  badgeBg: string;
  badgeFg: string;
  features: string[];
  popular?: boolean;
  bestValue?: boolean;
}

export const TIERS: Record<PaidTierId, TierData> = {
  monthly: {
    id: 'monthly',
    name: 'Monthly',
    price: '$9.99',
    per: '/month',
    cta: '🚀 Start 3-Day Trial',
    note: '3 days free, then $9.99/month. Cancel anytime.',
    badgeLabel: '3-day trial',
    badgeBg: '#E3F2FD',
    badgeFg: '#0044AA',
    features: [
      'Full AI clinical plan',
      'Weekly schedule',
      'Daily tracker',
      'Pain journal',
      'AI Recovery Chat',
      'Hydration tracker',
    ],
  },
  bimonthly: {
    id: 'bimonthly',
    name: '2 Months',
    price: '$14.99',
    per: '/2 months',
    cta: '🚀 Start 7-Day Trial',
    note: '7 days free, then $14.99 every 2 months — $7.50/month effective. Cancel anytime.',
    badgeLabel: 'Most Popular',
    badgeBg: '#EEE9FF',
    badgeFg: '#5248C8',
    features: [
      'Everything in Monthly',
      'Progress analytics',
      'Priority support',
      '25% cheaper than monthly',
    ],
    popular: true,
  },
  semiannual: {
    id: 'semiannual',
    name: '6 Months',
    price: '$29.99',
    per: '/6 months',
    cta: '🏆 Start 14-Day Trial',
    note: '14 days free, then $29.99 every 6 months — $5.00/month effective. Cancel anytime.',
    badgeLabel: 'Save 50%',
    badgeBg: '#FFF0D4',
    badgeFg: '#8A4A00',
    features: [
      'Everything in 2 Months',
      '14-day free trial',
      '$5.00/month effective',
      'Best value over a recovery cycle',
    ],
    bestValue: true,
  },
};

export const TIER_ORDER: PaidTierId[] = ['monthly', 'bimonthly', 'semiannual'];
