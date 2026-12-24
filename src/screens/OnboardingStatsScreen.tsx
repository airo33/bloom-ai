import React from 'react';
import { View, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { ArrowRight, TrendingUp } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import Button from '../components/Button';
import ProgressBar from '../components/ProgressBar';
import { useTheme, font } from '../theme';
import type { RootStackScreenProps } from '../navigation/types';

const STAT_PERCENT = 76;
const RING_SIZE = 180;
const STROKE_WIDTH = 16;
const RADIUS = (RING_SIZE - STROKE_WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function StatRing({ percent, color, trackColor }: { percent: number; color: string; trackColor: string }) {
  const filled = (percent / 100) * CIRCUMFERENCE;
  return (
    <View style={{ width: RING_SIZE, height: RING_SIZE, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={RING_SIZE} height={RING_SIZE}>
        <Circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RADIUS}
          stroke={trackColor}
          strokeWidth={STROKE_WIDTH}
          fill="none"
        />
        <Circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RADIUS}
          stroke={color}
          strokeWidth={STROKE_WIDTH}
          strokeLinecap="round"
          strokeDasharray={`${filled}, ${CIRCUMFERENCE}`}
          // Start at 12 o'clock instead of 3 o'clock.
          rotation={-90}
          originX={RING_SIZE / 2}
          originY={RING_SIZE / 2}
          fill="none"
        />
      </Svg>
      <View style={{ position: 'absolute', alignItems: 'center' }}>
        <Text style={{ fontSize: 40, fontFamily: font.serif, color }}>{percent}%</Text>
      </View>
    </View>
  );
}

export default function OnboardingStatsScreen({
  navigation,
}: RootStackScreenProps<'OnboardingStats'>) {
  const theme = useTheme();
  const { t } = useTranslation();
  const onPrimary = theme.scheme === 'dark' ? '#0A0A0A' : '#FFFFFF';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.bg }} edges={['top', 'bottom']}>
      <View style={{ paddingHorizontal: 22, paddingTop: 12, flex: 1 }}>
        <ProgressBar steps={[true, true, true, true]} />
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
          {t('onboarding.stepLabelStats')}
        </Text>
        <Text
          style={{
            fontSize: 28,
            fontFamily: font.serif,
            color: theme.colors.th,
            marginBottom: 24,
            letterSpacing: -0.5,
          }}
        >
          {t('onboarding.statsTitle')}
        </Text>

        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <StatRing percent={STAT_PERCENT} color={theme.colors.pu} trackColor={theme.colors.bo} />

          <Text
            style={{
              fontSize: 15,
              color: theme.colors.th,
              textAlign: 'center',
              lineHeight: 22,
              marginTop: 20,
              paddingHorizontal: 10,
            }}
          >
            {t('onboarding.statsBody')}
          </Text>
          <Text
            style={{
              fontSize: 11,
              color: theme.colors.tl,
              textAlign: 'center',
              marginTop: 8,
            }}
          >
            {t('onboarding.statsSource')}
          </Text>

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: 10,
              backgroundColor: theme.colors.pl,
              borderColor: theme.colors.pb,
              borderWidth: 1,
              borderRadius: 16,
              paddingHorizontal: 14,
              paddingVertical: 14,
              marginTop: 24,
            }}
          >
            <TrendingUp size={18} color={theme.colors.pu} strokeWidth={2} />
            <Text style={{ flex: 1, fontSize: 13, color: theme.colors.pt, fontWeight: '600', lineHeight: 19 }}>
              {t('onboarding.statsFooter')}
            </Text>
          </View>
        </View>
      </View>

      <View style={{ paddingHorizontal: 22, paddingBottom: 20 }}>
        <Button
          title={t('common.continue')}
          onPress={() => navigation.navigate('Loading')}
          icon={<ArrowRight size={18} color={onPrimary} strokeWidth={2.5} />}
        />
      </View>
    </SafeAreaView>
  );
}
