import React from 'react';
import { View, ActivityIndicator } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { RootStackParamList } from './types';
import { useTheme } from '../theme';
import { useAppStore } from '../store/useAppStore';
import { useAuth } from '../lib/auth';

import AuthScreen from '../screens/AuthScreen';
import WelcomeScreen from '../screens/WelcomeScreen';
import OnboardingSourceScreen from '../screens/OnboardingSourceScreen';
import Onboarding1Screen from '../screens/Onboarding1Screen';
import Onboarding2Screen from '../screens/Onboarding2Screen';
import OnboardingStatsScreen from '../screens/OnboardingStatsScreen';
import LoadingScreen from '../screens/LoadingScreen';
import PlanScreen from '../screens/PlanScreen';
import SubscriptionScreen from '../screens/SubscriptionScreen';
import ExerciseScreen from '../screens/ExerciseScreen';
import JournalScreen from '../screens/JournalScreen';
import ChatScreen from '../screens/ChatScreen';
import LegalScreen from '../screens/LegalScreen';
import FeedbackScreen from '../screens/FeedbackScreen';
import PlanHistoryScreen from '../screens/PlanHistoryScreen';
import LanguageScreen from '../screens/LanguageScreen';
import MainTabs from './MainTabs';

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function RootNavigator() {
  const theme = useTheme();
  const hydrated = useAppStore((s) => s.hydrated);
  const syncPulled = useAppStore((s) => s.syncPulled);
  const plan = useAppStore((s) => s.plan);
  const tier = useAppStore((s) => s.subscriptionTier);
  const auth = useAuth();
  const isAuthenticated = !!auth.user;

  // Wait for Zustand hydration, the initial auth lookup, AND (once signed
  // in) the post-sign-in cloud pull. Without that last wait, an existing
  // subscriber's local subscriptionTier can still be null/stale the instant
  // auth.user flips — the stack below mounts off that stale tier and never
  // re-routes once the real one arrives, stranding a paying subscriber on
  // the paywall.
  if (!hydrated || auth.loading || (isAuthenticated && !syncPulled)) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: theme.colors.bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator color={theme.colors.pu} />
      </View>
    );
  }

  // Onboarding (quiz + AI plan generation + the plan reveal) runs before an
  // account exists, so it doesn't depend on isAuthenticated at all — only
  // the gate in front of it does:
  //   no plan yet            -> Welcome (run onboarding)
  //   plan, not signed in    -> Plan    (resume at the reveal; its CTA leads to Auth)
  //   plan, signed in, no tier -> Subscription
  //   else                   -> Main
  const initialRoute: keyof RootStackParamList = !plan
    ? 'Welcome'
    : !isAuthenticated
      ? 'Plan'
      : !tier
        ? 'Subscription'
        : 'Main';

  return (
    <NavigationContainer
      theme={{
        ...(theme.scheme === 'dark' ? DarkTheme : DefaultTheme),
        colors: {
          ...(theme.scheme === 'dark' ? DarkTheme.colors : DefaultTheme.colors),
          background: theme.colors.bg,
          card: theme.colors.card,
          text: theme.colors.th,
          border: theme.colors.bo,
          primary: theme.colors.pu,
        },
      }}
    >
      <Stack.Navigator
        // Force a fresh navigator on auth transitions. Without this, React
        // Navigation can keep stale routes when we swap Stack.Groups, and
        // the new initialRouteName silently doesn't apply since it's only
        // honoured at mount time.
        key={auth.user?.id ?? 'anon'}
        initialRouteName={initialRoute}
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.bg },
        }}
      >
        {/* Quiz -> AI plan generation -> plan reveal. Always registered,
            regardless of auth, since it runs before an account exists and
            is also how an already-signed-in user re-runs onboarding
            (Profile -> Reset). None of these screens touch synced data. */}
        <Stack.Group key="onboarding">
          <Stack.Screen name="Welcome" component={WelcomeScreen} />
          <Stack.Screen name="OnboardingSource" component={OnboardingSourceScreen} />
          <Stack.Screen name="Onboarding1" component={Onboarding1Screen} />
          <Stack.Screen name="Onboarding2" component={Onboarding2Screen} />
          <Stack.Screen name="OnboardingStats" component={OnboardingStatsScreen} />
          <Stack.Screen
            name="Loading"
            component={LoadingScreen}
            options={{ gestureEnabled: false }}
          />
          <Stack.Screen name="Plan" component={PlanScreen} />
        </Stack.Group>

        {isAuthenticated ? (
          // Protected app — requires a real account, since these screens
          // read/write synced cloud data.
          <Stack.Group key="authed">
            <Stack.Screen name="Subscription" component={SubscriptionScreen} />
            <Stack.Screen
              name="Main"
              component={MainTabs}
              options={{ gestureEnabled: false }}
            />
            <Stack.Screen name="Exercise" component={ExerciseScreen} />
            <Stack.Screen
              name="Journal"
              component={JournalScreen}
              options={{ presentation: 'modal' }}
            />
            <Stack.Screen name="Chat" component={ChatScreen} />
            <Stack.Screen name="Legal" component={LegalScreen} />
            <Stack.Screen name="Feedback" component={FeedbackScreen} />
            <Stack.Screen name="PlanHistory" component={PlanHistoryScreen} />
            <Stack.Screen name="Language" component={LanguageScreen} />
          </Stack.Group>
        ) : (
          // Account-creation gate, reached from the Plan reveal's CTA.
          <Stack.Group key="auth">
            <Stack.Screen name="Auth" component={AuthScreen} />
          </Stack.Group>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
