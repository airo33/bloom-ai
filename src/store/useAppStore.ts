// Global app state ported from the prototype's `S` object.
// Persisted to AsyncStorage via Zustand persist middleware.

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  RehabPlan,
  Exercise,
  JournalLog,
  SubscriptionTier,
  FitnessLevel,
  PlanPhase,
} from '../types/plan';
import { DEFAULT_REMINDER_TIMES, type ReminderTimes } from '../lib/notifications';

interface NotifPrefs {
  exercise: boolean;
  water: boolean;
  journal: boolean;
}

interface UserProfile {
  name: string;
  age: string;
  fitnessLevel: FitnessLevel | '';
  injury: string;
}

interface ProgressState {
  day: number;             // current recovery day (1-based)
  streak: number;          // consecutive log days
  doneExerciseIds: string[]; // ids completed *today*
  water: number;           // glasses today 0-8
  waterHistory: { date: string; glasses: number }[];
  selectedDayIndex: number;
  weekOffset: number;
  lastResetDate: string | null; // ISO yyyy-mm-dd of last daily reset
}

interface AppState {
  // Hydration / boot
  hydrated: boolean;
  /** Has the post-sign-in cloud pull finished at least once for the
   *  current session? Not persisted — resets to false on every sign-in
   *  so navigation can wait for the real subscriptionTier/plan to arrive
   *  instead of routing off whatever was last left in local state. */
  syncPulled: boolean;

  // Profile + injury
  profile: UserProfile;

  // Plan + exercises
  plan: RehabPlan | null;

  // Daily progress
  progress: ProgressState;

  // Logs
  logs: JournalLog[];

  // Subscription
  subscriptionTier: SubscriptionTier;

  // Chat history (ephemeral, but persisted so users can scroll back).
  // `imageUri` is a local device file path shown in the transcript when the
  // user attached an injury photo — the image bytes are never stored, only
  // this on-device reference for display.
  chatHistory: { role: 'user' | 'assistant'; content: string; ts: number; imageUri?: string }[];

  // Notifications
  notifications: NotifPrefs;

  // -- actions --
  setProfile: (patch: Partial<UserProfile>) => void;
  setPlan: (plan: RehabPlan | null) => void;
  setSubscription: (tier: SubscriptionTier) => void;
  toggleExerciseDone: (id: string) => void;
  setWater: (n: number) => void;
  addWaterGlass: () => void;
  addLog: (log: Omit<JournalLog, 'createdAt'>) => void;
  setNotificationPref: (key: keyof NotifPrefs, value: boolean) => void;
  setSelectedDay: (idx: number) => void;
  setWeekOffset: (off: number) => void;
  advanceDay: () => void;          // call once per calendar day
  /** Has the user finished the first-launch coach-marks tour? */
  onboardingTourCompleted: boolean;
  setOnboardingTourCompleted: (v: boolean) => void;
  /** Highest streak milestone (in days) the user has been congratulated for. */
  lastCelebratedStreak: number;
  celebrateStreak: (streak: number) => void;
  /** Recovery day on which we last fired the "all tasks done" celebration. */
  lastAllDoneCelebratedDay: number;
  celebrateAllDone: (day: number) => void;
  /** Recovery day on which we last fired the 8/8 hydration celebration. */
  lastHydrationCelebratedDay: number;
  celebrateHydration: (day: number) => void;
  /** Name of the plan phase the user has already been congratulated for entering. */
  lastSeenPhaseName: string | null;
  setLastSeenPhaseName: (name: string | null) => void;
  /** UI language. `null` = follow device locale (default). */
  language: string | null;
  setLanguage: (lang: string | null) => void;
  /** Has the user acknowledged the medical disclaimer? Shown once after
   *  first plan generation per App Store medical-app guidance. */
  medicalDisclaimerAccepted: boolean;
  acceptMedicalDisclaimer: () => void;
  /** Recovery day on which we last surfaced an adaptive-plan
   *  suggestion. Guarded so the same suggestion doesn't nag the user
   *  more than once per day. */
  lastAdaptationSuggestedDay: number;
  markAdaptationSuggested: (day: number) => void;
  /** User-customised reminder time bounds. See DEFAULT_REMINDER_TIMES
   *  in lib/notifications.ts for the seed values that match the v1.7
   *  hard-coded schedule (so existing users see no change). */
  reminderTimes: ReminderTimes;
  setReminderTimes: (times: ReminderTimes) => void;
  /** Has the user ever completed at least one exercise? Used to fire
   *  a one-time "you've begun" celebration on first completion — the
   *  psychological anchor for a new habit forming. */
  firstExerciseCompleted: boolean;
  markFirstExerciseCompleted: () => void;
  resetAll: () => void;
  clearUserData: () => void;       // sign-out cleanup
  appendChat: (role: 'user' | 'assistant', content: string, imageUri?: string) => void;
  clearChat: () => void;
}

// LOCAL calendar date, not UTC. toISOString() returns UTC which is
// wrong for day-rollover: a user in San Francisco who opens the app at
// 22:00 local (05:00 UTC next day) would get a phantom "new day" from
// a UTC-derived string, and a user in Tokyo at 06:00 local would not
// get their day advance until 09:00. Streak + Recovery Score depend on
// this being right.
const todayISO = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const initialProfile: UserProfile = {
  name: '',
  age: '',
  fitnessLevel: '',
  injury: '',
};

const initialProgress: ProgressState = {
  day: 1,
  streak: 1,
  doneExerciseIds: [],
  water: 0,
  waterHistory: [],
  selectedDayIndex: 0,
  weekOffset: 0,
  lastResetDate: null,
};

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      hydrated: false,
      syncPulled: false,
      profile: initialProfile,
      plan: null,
      progress: initialProgress,
      logs: [],
      subscriptionTier: null,
      chatHistory: [],
      notifications: { exercise: false, water: false, journal: false },
      onboardingTourCompleted: false,
      lastCelebratedStreak: 0,
      lastAllDoneCelebratedDay: 0,
      lastHydrationCelebratedDay: 0,
      lastSeenPhaseName: null,
      language: null,
      medicalDisclaimerAccepted: false,
      lastAdaptationSuggestedDay: 0,
      reminderTimes: DEFAULT_REMINDER_TIMES,
      firstExerciseCompleted: false,

      setProfile: (patch) => set((s) => ({ profile: { ...s.profile, ...patch } })),

      setPlan: (plan) => set({ plan }),

      setSubscription: (tier) =>
        set((s) => {
          // 'trial' is only the no-purchase fallback (Skip, or a stale
          // screen reached before the cloud tier has synced on sign-in).
          // Never let it downgrade an already-active paid subscription.
          if (tier === 'trial' && s.subscriptionTier && s.subscriptionTier !== 'trial') {
            return {};
          }
          // If the user already had a tier, this is an upgrade/change —
          // preserve recovery progress (day, streak, water, logs). The
          // initial-progress reset was always a no-op anyway because the
          // user is at day 1 on first subscribe, so we get the same
          // outcome without trampling later state.
          if (s.subscriptionTier) return { subscriptionTier: tier };
          return {
            subscriptionTier: tier,
            progress: { ...initialProgress, lastResetDate: todayISO() },
          };
        }),

      toggleExerciseDone: (id) =>
        set((s) => {
          const has = s.progress.doneExerciseIds.includes(id);
          return {
            progress: {
              ...s.progress,
              doneExerciseIds: has
                ? s.progress.doneExerciseIds.filter((x) => x !== id)
                : [...s.progress.doneExerciseIds, id],
            },
          };
        }),

      setWater: (n) =>
        set((s) => ({
          progress: { ...s.progress, water: Math.max(0, Math.min(8, n)) },
        })),

      addWaterGlass: () =>
        set((s) => ({
          progress: {
            ...s.progress,
            water: Math.min(8, s.progress.water + 1),
          },
        })),

      addLog: (log) =>
        set((s) => {
          // Dedupe by day: if the user hits Save twice on the same
          // recovery day (or edits and re-saves), we replace the
          // previous entry instead of appending. Otherwise Recovery
          // Score / plan-adaptation logic sees the same day counted
          // multiple times in their .slice(-N) windows.
          const withoutSameDay = s.logs.filter((l) => l.day !== log.day);
          return {
            logs: [
              ...withoutSameDay,
              { ...log, createdAt: new Date().toISOString() },
            ],
          };
        }),

      setNotificationPref: (key, value) =>
        set((s) => ({ notifications: { ...s.notifications, [key]: value } })),

      setSelectedDay: (idx) =>
        set((s) => ({ progress: { ...s.progress, selectedDayIndex: idx } })),

      setWeekOffset: (off) =>
        set((s) => ({ progress: { ...s.progress, weekOffset: off } })),

      advanceDay: () =>
        set((s) => {
          const today = todayISO();
          if (s.progress.lastResetDate === today) return s;
          const previousDate = s.progress.lastResetDate;

          // First-ever launch: there's no previous date to advance from,
          // so today IS day 1 (or whatever day they're on). Just stamp
          // the reset marker without incrementing.
          if (!previousDate) {
            return {
              progress: {
                ...s.progress,
                lastResetDate: today,
              },
            };
          }

          // Streak: +1 if the previous calendar day, otherwise reset to 1
          const prev = new Date(previousDate);
          const diff = Math.round(
            (Date.parse(today) - prev.getTime()) / 86400000,
          );
          const nextStreak = diff === 1 ? s.progress.streak + 1 : 1;

          // A user who paged forward to preview a future week/day
          // shouldn't still be parked there days later -- each new
          // calendar day brings the Schedule tab back to "today".
          // ScheduleScreen's week starts Monday, so convert JS's
          // Sunday=0..Saturday=6 to Monday=0..Sunday=6.
          const todayWeekdayIndex = (new Date().getDay() + 6) % 7;

          return {
            progress: {
              ...s.progress,
              day: s.progress.day + 1,
              streak: nextStreak,
              doneExerciseIds: [],
              water: 0,
              waterHistory: [
                ...s.progress.waterHistory.slice(-29),
                { date: previousDate, glasses: s.progress.water },
              ],
              lastResetDate: today,
              weekOffset: 0,
              selectedDayIndex: todayWeekdayIndex,
            },
          };
        }),

      setOnboardingTourCompleted: (v) => set({ onboardingTourCompleted: v }),

      celebrateStreak: (streak) => set({ lastCelebratedStreak: streak }),

      celebrateAllDone: (day) => set({ lastAllDoneCelebratedDay: day }),

      celebrateHydration: (day) => set({ lastHydrationCelebratedDay: day }),

      setLastSeenPhaseName: (name) => set({ lastSeenPhaseName: name }),

      setLanguage: (lang) => set({ language: lang }),

      acceptMedicalDisclaimer: () => set({ medicalDisclaimerAccepted: true }),

      markAdaptationSuggested: (day) => set({ lastAdaptationSuggestedDay: day }),

      setReminderTimes: (times) => set({ reminderTimes: times }),

      markFirstExerciseCompleted: () => set({ firstExerciseCompleted: true }),

      resetAll: () =>
        set({
          profile: initialProfile,
          plan: null,
          progress: initialProgress,
          logs: [],
          subscriptionTier: null,
          chatHistory: [],
          notifications: { exercise: false, water: false, journal: false },
          // Clear per-recovery-cycle memory so a fresh plan gets fresh
          // milestone celebrations. Without this, a user who reset at
          // streak=30 would never see the 30-day celebration again on
          // the new cycle.
          lastCelebratedStreak: 0,
          lastAllDoneCelebratedDay: 0,
          lastHydrationCelebratedDay: 0,
          lastSeenPhaseName: null,
          lastAdaptationSuggestedDay: 0,
        }),

      // Sign-out cleanup: drop everything that's user-specific so the next
      // user doesn't see the previous user's data while the cloud pull
      // runs. We keep notification PREFERENCE booleans alone since the
      // notification system is responsible for cancelling its own scheduled
      // entries on sign-out (see ProfileScreen).
      clearUserData: () =>
        set({
          profile: initialProfile,
          plan: null,
          progress: initialProgress,
          logs: [],
          subscriptionTier: null,
          chatHistory: [],
          // Same rationale as resetAll — celebration counters are
          // per-user, not per-device.
          lastCelebratedStreak: 0,
          lastAllDoneCelebratedDay: 0,
          lastHydrationCelebratedDay: 0,
          lastSeenPhaseName: null,
          lastAdaptationSuggestedDay: 0,
        }),

      appendChat: (role, content, imageUri) =>
        set((s) => ({
          chatHistory: [...s.chatHistory, { role, content, ts: Date.now(), imageUri }],
        })),

      clearChat: () => set({ chatHistory: [] }),
    }),
    {
      name: '@recova/app-state',
      storage: createJSONStorage(() => AsyncStorage),
      version: 1,
      partialize: (s) => ({
        profile: s.profile,
        plan: s.plan,
        progress: s.progress,
        logs: s.logs,
        subscriptionTier: s.subscriptionTier,
        chatHistory: s.chatHistory,
        notifications: s.notifications,
        onboardingTourCompleted: s.onboardingTourCompleted,
        lastCelebratedStreak: s.lastCelebratedStreak,
        lastAllDoneCelebratedDay: s.lastAllDoneCelebratedDay,
        lastHydrationCelebratedDay: s.lastHydrationCelebratedDay,
        lastSeenPhaseName: s.lastSeenPhaseName,
        language: s.language,
        medicalDisclaimerAccepted: s.medicalDisclaimerAccepted,
        lastAdaptationSuggestedDay: s.lastAdaptationSuggestedDay,
        reminderTimes: s.reminderTimes,
        firstExerciseCompleted: s.firstExerciseCompleted,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) state.hydrated = true;
      },
    },
  ),
);

// Convenience selectors

/**
 * Returns the phase that contains the user's current recovery day.
 * Used by HomeScreen to detect phase transitions and trigger celebration.
 */
export const selectCurrentPhase = (state: AppState): PlanPhase | null => {
  const { plan, progress } = state;
  if (!plan || !plan.phases?.length) return null;
  let acc = 0;
  for (let i = 0; i < plan.phases.length; i++) {
    const ph = plan.phases[i];
    const wn = ph.weekNumbers || ph.weeks || '1-2';
    const parts = wn.split('-');
    const w1 = parseInt(parts[0], 10) || 1;
    const w2 = parseInt(parts[1], 10) || w1 + 1;
    acc += (w2 - w1 + 1) * 7;
    if (progress.day <= acc) return ph;
  }
  return plan.phases[plan.phases.length - 1];
};

export const selectTodayExercises = (state: AppState): Exercise[] => {
  const { plan, progress } = state;
  if (!plan || !plan.phases?.length || !plan.exercises?.length) return [];
  // Find current phase by recovery day
  let acc = 0;
  let currentPhase = plan.phases[plan.phases.length - 1];
  for (let i = 0; i < plan.phases.length; i++) {
    const ph = plan.phases[i];
    const wn = ph.weekNumbers || ph.weeks || '1-2';
    const parts = wn.split('-');
    const w1 = parseInt(parts[0], 10) || 1;
    const w2 = parseInt(parts[1], 10) || w1 + 1;
    acc += (w2 - w1 + 1) * 7;
    if (progress.day <= acc) {
      currentPhase = ph;
      break;
    }
  }
  const days: Array<keyof typeof currentPhase.weekdays> = [
    'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat',
  ];
  const todayName = days[new Date().getDay()];
  const ids = currentPhase.weekdays?.[todayName] ?? [];
  return ids
    .map((id) => plan.exercises.find((e) => e.id === id))
    .filter((e): e is Exercise => Boolean(e));
};
