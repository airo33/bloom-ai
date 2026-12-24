import React, { useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import Button from '../components/Button';
import ProgressBar from '../components/ProgressBar';
import { useTheme, font } from '../theme';
import { ONBOARDING_SOURCES } from '../data/onboardingSources';
import { track } from '../lib/analytics';
import type { RootStackScreenProps } from '../navigation/types';

export default function OnboardingSourceScreen({
  navigation,
}: RootStackScreenProps<'OnboardingSource'>) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string | null>(null);
  const onPrimary = theme.scheme === 'dark' ? '#0A0A0A' : '#FFFFFF';

  const onContinue = () => {
    if (selected) track('onboarding_source_selected', { source: selected });
    navigation.navigate('Onboarding1');
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.bg }} edges={['top', 'bottom']}>
      <View style={{ paddingHorizontal: 22, paddingTop: 12, paddingBottom: 18, flex: 1 }}>
        <ProgressBar steps={[true, false, false, false]} />
        <Text
          style={{
            fontSize: 11,
            color: theme.colors.pu,
            fontWeight: '700',
            letterSpacing: 0.8,
            textTransform: 'uppercase',
            marginBottom: 4,
          }}
        >
          {t('onboarding.stepLabelSource')}
        </Text>
        <Text
          style={{
            fontSize: 28,
            fontFamily: font.serif,
            color: theme.colors.th,
            marginBottom: 4,
            letterSpacing: -0.5,
          }}
        >
          {t('onboarding.sourceTitle')}
        </Text>
        <Text style={{ fontSize: 14, color: theme.colors.tm, marginBottom: 20 }}>
          {t('onboarding.sourceSub')}
        </Text>

        <ScrollView contentContainerStyle={{ gap: 10 }} showsVerticalScrollIndicator={false}>
          {ONBOARDING_SOURCES.map((opt) => {
            const isSelected = selected === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => setSelected(opt.id)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  borderRadius: 14,
                  borderWidth: isSelected ? 2 : 1,
                  borderColor: isSelected ? theme.colors.pu : theme.colors.bo,
                  backgroundColor: isSelected ? theme.colors.pl : theme.colors.card,
                }}
              >
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    backgroundColor: isSelected ? theme.colors.pu : theme.colors.card2,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <opt.Icon
                    size={18}
                    color={isSelected ? (theme.scheme === 'dark' ? '#0A0A0A' : '#FFFFFF') : theme.colors.tb}
                  />
                </View>
                <Text
                  style={{
                    flex: 1,
                    fontSize: 15,
                    fontWeight: '600',
                    color: isSelected ? theme.colors.pt : theme.colors.th,
                  }}
                >
                  {t(opt.labelKey)}
                </Text>
                {isSelected && <Check size={18} color={theme.colors.pu} strokeWidth={2.5} />}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={{ paddingHorizontal: 22, paddingBottom: 20, flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 0.42 }}>
          <Button
            title={t('onboarding.back')}
            variant="secondary"
            onPress={() => navigation.goBack()}
            icon={<ArrowLeft size={16} color={theme.colors.th} strokeWidth={2.2} />}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            title={t('common.continue')}
            onPress={onContinue}
            disabled={!selected}
            icon={<ArrowRight size={18} color={onPrimary} strokeWidth={2.5} />}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}
