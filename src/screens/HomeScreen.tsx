import React, { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { PrimaryButton } from '@/setup/PrimaryButton';
import { SetupProgress } from '@/setup/SetupProgress';
import { StatusCard } from '@/setup/StatusCard';
import { requestMicPermission, useStatus } from '@/setup/useStatus';
import { KeyboardSetup } from '@/native/KeyboardSetup';
import { colors, radii, shadows, spacing, typography } from '@/theme/tokens';
import type { RootStackParamList } from './types';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

type NextStep = {
  title: string;
  hint: string;
  ctaLabel: string;
  onPress: () => void;
};

const APP_VERSION = '0.1.0';

export function HomeScreen({ navigation }: Props): React.ReactElement {
  const status = useStatus();
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);

  const steps = useMemo(() => {
    const micOk = status.micGranted;
    const enabledOk = status.keyboardEnabled;
    const currentOk = status.keyboardCurrent;
    const serverOk = Boolean(status.config?.server_url);
    return [
      {
        key: 'mic',
        label: 'Microphone permission',
        state: (micOk ? 'ok' : 'pending') as 'ok' | 'pending' | 'error',
        hint: micOk
          ? 'Granted to this package; the keyboard can record audio.'
          : 'Required so the keyboard can capture your speech.',
        onPress: micOk
          ? undefined
          : async () => {
              await requestMicPermission();
              status.refresh();
            },
      },
      {
        key: 'enabled',
        label: 'Keyboard enabled in system settings',
        state: (enabledOk ? 'ok' : 'pending') as 'ok' | 'pending' | 'error',
        hint: enabledOk
          ? 'WisprDroid is in your list of enabled keyboards.'
          : 'Toggle it on in System → Languages & input.',
        onPress: enabledOk ? undefined : () => KeyboardSetup.openImeSettings(),
      },
      {
        key: 'current',
        label: 'WisprDroid is the active keyboard',
        state: (currentOk ? 'ok' : 'pending') as 'ok' | 'pending' | 'error',
        hint: currentOk
          ? 'Currently selected.'
          : 'Pick it from the keyboard switcher.',
        onPress: currentOk ? undefined : () => KeyboardSetup.showImePicker(),
      },
      {
        key: 'server',
        label: 'Server URL',
        state: (serverOk ? 'ok' : 'error') as 'ok' | 'pending' | 'error',
        hint: status.config?.server_url ?? 'Configure in Settings.',
        onPress: serverOk ? undefined : () => navigation.navigate('Settings'),
      },
    ];
  }, [status, navigation]);

  const completed = steps.filter((s) => s.state === 'ok').length;
  const allGreen = completed === steps.length;

  const nextStep: NextStep | null = useMemo(() => {
    if (!status.micGranted) {
      return {
        title: 'Grant microphone permission',
        hint: 'The keyboard needs mic access to capture your voice.',
        ctaLabel: 'Grant microphone',
        onPress: async () => {
          await requestMicPermission();
          status.refresh();
        },
      };
    }
    if (!status.keyboardEnabled) {
      return {
        title: 'Enable WisprDroid in keyboards',
        hint: 'Toggle it on in System → Languages & input.',
        ctaLabel: 'Open keyboard settings',
        onPress: () => KeyboardSetup.openImeSettings(),
      };
    }
    if (!status.keyboardCurrent) {
      return {
        title: 'Make WisprDroid the active keyboard',
        hint: 'Pick it from the keyboard switcher.',
        ctaLabel: 'Switch to WisprDroid',
        onPress: () => KeyboardSetup.showImePicker(),
      };
    }
    if (!status.config?.server_url) {
      return {
        title: 'Set the server URL',
        hint: 'The keyboard talks to your backend over this URL.',
        ctaLabel: 'Open Settings',
        onPress: () => navigation.navigate('Settings'),
      };
    }
    return null;
  }, [status, navigation]);

  const onRefresh = useCallback(async () => {
    setManualRefreshing(true);
    try {
      await status.refresh();
    } finally {
      setManualRefreshing(false);
    }
  }, [status]);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        {
          paddingTop: insets.top + spacing.lg,
          paddingBottom: insets.bottom + spacing.xl,
        },
      ]}
      refreshControl={
        <RefreshControl
          refreshing={manualRefreshing}
          onRefresh={onRefresh}
          tintColor={colors.accent}
          colors={[colors.accent]}
        />
      }
    >
      <Hero
        allGreen={allGreen}
        onSettings={() => navigation.navigate('Settings')}
      />

      <View style={styles.section}>
        <SetupProgress completed={completed} total={steps.length} />

        {allGreen ? (
          <ReadyCollapsedRow
            expanded={expanded}
            onToggle={() => setExpanded((v) => !v)}
          />
        ) : null}

        {(!allGreen || expanded) &&
          steps.map((s) => (
            <StatusCard
              key={s.key}
              label={s.label}
              state={s.state}
              hint={s.hint}
              onPress={s.onPress}
            />
          ))}
      </View>

      <View style={styles.section}>
        {nextStep ? (
          <View style={styles.nextStepCard}>
            <View style={styles.nextStepHead}>
              <Ionicons
                name="arrow-forward-circle"
                size={22}
                color={colors.accent}
              />
              <Text style={styles.nextStepKicker}>Next step</Text>
            </View>
            <Text style={styles.nextStepTitle}>{nextStep.title}</Text>
            <Text style={styles.nextStepHint}>{nextStep.hint}</Text>
            <PrimaryButton
              label={nextStep.ctaLabel}
              onPress={nextStep.onPress}
            />
          </View>
        ) : (
          <View style={styles.successBanner}>
            <View style={styles.successHead}>
              <Ionicons
                name="checkmark-circle"
                size={22}
                color={colors.success}
              />
              <Text style={styles.successKicker}>You&apos;re all set</Text>
            </View>
            <Text style={styles.successBody}>
              Open any app, focus a text field, switch to WisprDroid, and tap
              the mic.
            </Text>
          </View>
        )}
        <PrimaryButton
          variant={allGreen ? 'primary' : 'secondary'}
          label="Try the keyboard"
          onPress={() => navigation.navigate('TestField')}
        />
      </View>

      <Footer />
    </ScrollView>
  );
}

function Hero({
  allGreen,
  onSettings,
}: {
  allGreen: boolean;
  onSettings: () => void;
}): React.ReactElement {
  return (
    <View style={styles.hero}>
      <View style={styles.heroTopRow}>
        <View style={styles.brandGlyphWrap}>
          <View style={styles.brandGlyph}>
            <Ionicons name="mic" size={28} color="#ffffff" />
          </View>
        </View>
        <Pressable
          onPress={onSettings}
          style={({ pressed }) => [
            styles.iconBtn,
            pressed && { backgroundColor: colors.accentMuted },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Settings"
          hitSlop={8}
        >
          <Ionicons name="settings-outline" size={20} color={colors.text} />
        </Pressable>
      </View>
      <Text style={styles.brandWordmark}>WisprDroid</Text>
      <Text style={styles.brandTagline}>
        A voice-to-type keyboard you can use in any app.
      </Text>
      <View
        style={[
          styles.pill,
          allGreen ? styles.pillReady : styles.pillSetup,
        ]}
      >
        <View
          style={[
            styles.pillDot,
            { backgroundColor: allGreen ? colors.success : colors.warning },
          ]}
        />
        <Text
          style={[
            styles.pillLabel,
            { color: allGreen ? colors.success : colors.warning },
          ]}
        >
          {allGreen ? 'Ready' : 'Setup in progress'}
        </Text>
      </View>
    </View>
  );
}

function ReadyCollapsedRow({
  expanded,
  onToggle,
}: {
  expanded: boolean;
  onToggle: () => void;
}): React.ReactElement {
  return (
    <Pressable
      onPress={onToggle}
      style={({ pressed }) => [
        styles.readyRow,
        pressed && { backgroundColor: colors.accentSoft },
      ]}
      accessibilityRole="button"
      accessibilityLabel={expanded ? 'Hide setup details' : 'Show setup details'}
    >
      <View style={[styles.badgeSuccess]}>
        <Ionicons name="checkmark" size={14} color={colors.success} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.readyTitle}>All setup steps complete</Text>
        <Text style={styles.readyHint}>
          {expanded ? 'Tap to hide details' : 'Tap to review each step'}
        </Text>
      </View>
      <Ionicons
        name={expanded ? 'chevron-up' : 'chevron-down'}
        size={18}
        color={colors.mutedText}
      />
    </Pressable>
  );
}

function Footer(): React.ReactElement {
  return (
    <View style={styles.footer}>
      <Text style={styles.footerText}>WisprDroid · v{APP_VERSION}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.background,
    flexGrow: 1,
  },
  hero: {
    backgroundColor: colors.accentSoft,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    marginBottom: spacing.xl,
    ...shadows.card,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  brandGlyphWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ffffff',
    ...shadows.card,
  },
  brandGlyph: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandWordmark: {
    fontSize: 28,
    fontWeight: '700',
    lineHeight: 34,
    color: colors.text,
    marginBottom: spacing.xxs,
  },
  brandTagline: {
    ...typography.body,
    color: colors.mutedText,
    marginBottom: spacing.md,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  pillReady: {
    backgroundColor: colors.successMuted,
    borderColor: colors.success + '40',
  },
  pillSetup: {
    backgroundColor: colors.warningMuted,
    borderColor: colors.warning + '40',
  },
  pillDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: spacing.xs,
  },
  pillLabel: {
    ...typography.caption,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  section: { marginBottom: spacing.xl },
  readyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.successMuted,
    borderColor: colors.success + '40',
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginBottom: spacing.sm,
  },
  badgeSuccess: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
    backgroundColor: '#ffffff',
  },
  readyTitle: { ...typography.bodyStrong, color: colors.text },
  readyHint: {
    ...typography.caption,
    color: colors.mutedText,
    marginTop: 2,
  },
  nextStepCard: {
    backgroundColor: colors.accentMuted,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.accent + '40',
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  nextStepHead: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  nextStepKicker: {
    ...typography.caption,
    color: colors.accent,
    marginLeft: spacing.xs,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  nextStepTitle: {
    ...typography.bodyStrong,
    color: colors.text,
    marginBottom: spacing.xxs,
  },
  nextStepHint: {
    ...typography.caption,
    color: colors.mutedText,
    marginBottom: spacing.md,
  },
  successBanner: {
    backgroundColor: colors.successMuted,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.success + '40',
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  successHead: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  successKicker: {
    ...typography.bodyStrong,
    color: colors.success,
    marginLeft: spacing.xs,
  },
  successBody: {
    ...typography.body,
    color: colors.text,
    marginBottom: spacing.md,
  },
  footer: {
    alignItems: 'center',
    paddingTop: spacing.md,
  },
  footerText: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.mutedText,
    letterSpacing: 0.3,
  },
});
