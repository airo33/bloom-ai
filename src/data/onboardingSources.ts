// "Where did you hear about us?" options shown during onboarding.
// Purely for attribution analytics — not sent to the AI or synced to Supabase.

import React from 'react';
import { FontAwesome6 } from '@expo/vector-icons';
import { Users, Ellipsis } from 'lucide-react-native';

export interface OnboardingSourceOption {
  id: string;
  labelKey: string;
  Icon: React.FC<{ size: number; color: string }>;
}

function brandIcon(name: string): React.FC<{ size: number; color: string }> {
  return ({ size, color }) =>
    React.createElement(FontAwesome6, { name, brand: true, size, color });
}

export const ONBOARDING_SOURCES: OnboardingSourceOption[] = [
  { id: 'tiktok', labelKey: 'onboarding.sourceTiktok', Icon: brandIcon('tiktok') },
  { id: 'instagram', labelKey: 'onboarding.sourceInstagram', Icon: brandIcon('instagram') },
  { id: 'youtube', labelKey: 'onboarding.sourceYoutube', Icon: brandIcon('youtube') },
  { id: 'app_store', labelKey: 'onboarding.sourceAppStore', Icon: brandIcon('app-store-ios') },
  { id: 'search', labelKey: 'onboarding.sourceSearch', Icon: brandIcon('google') },
  {
    id: 'friend',
    labelKey: 'onboarding.sourceFriend',
    Icon: ({ size, color }) => React.createElement(Users, { size, color, strokeWidth: 2 }),
  },
  {
    id: 'other',
    labelKey: 'onboarding.sourceOther',
    Icon: ({ size, color }) => React.createElement(Ellipsis, { size, color, strokeWidth: 2 }),
  },
];
