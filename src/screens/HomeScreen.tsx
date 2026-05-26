import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { PrimaryButton } from '@/setup/PrimaryButton';
import { StatusCard } from '@/setup/StatusCard';
import { requestMicPermission, useStatus } from '@/setup/useStatus';
import { KeyboardSetup } from '@/native/KeyboardSetup';
import { colors, radii, spacing, typography } from '@/theme/tokens';
import type { RootStackParamList } from './types';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

type NextStep = {
  title: string;
  hint: string;
  ctaLabel: string;
  onPress: () => void;
};

export function HomeScreen({ navigation }: Props): React.ReactElement {
  const status = useStatus();
  const insets = useSafeAreaInsets();

  const allGreen = useMemo(
    () =>
      status.micGranted &&
      status.keyboardEnabled &&
      status.keyboardCurrent &&
      Boolean(status.config?.server_url),
    [status],
  );

  // Pick the single highest-priority incomplete step. The visual hierarchy
  // (one CTA, not a stack of buttons) keeps Home calm even when several
  // setup steps remain.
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

  return (
    <ScrollView
      contentContainerStyle={[
        styles.container,
        { paddingBottom: insets.bottom + spacing.xl },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.headerBar} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>WisprDroid</Text>
          <Text style={styles.subtitle}>
            A voice-to-type keyboard you can use in any app.
          </Text>
        </View>
        <Ionicons
          name="mic-circle"
          size={28}
          color={colors.accent}
          style={styles.headerIcon}
        />
      </View>

      <View style={styles.section}>
        <StatusCard
          label="Microphone permission"
          state={status.micGranted ? 'ok' : 'pending'}
          hint={
            status.micGranted
              ? 'Granted to this package; the keyboard can record audio.'
              : 'Required so the keyboard can capture your speech.'
          }
        />
        <StatusCard
          label="Keyboard enabled in system settings"
          state={status.keyboardEnabled ? 'ok' : 'pending'}
          hint={
            status.keyboardEnabled
              ? 'WisprDroid is in your list of enabled keyboards.'
              : 'Toggle it on in System → Languages & input.'
          }
        />
        <StatusCard
          label="WisprDroid is the active keyboard"
          state={status.keyboardCurrent ? 'ok' : 'pending'}
          hint={
            status.keyboardCurrent
              ? 'Currently selected.'
              : 'Pick it from the keyboard switcher.'
          }
        />
        <StatusCard
          label="Server URL"
          state={status.config?.server_url ? 'ok' : 'error'}
          hint={status.config?.server_url ?? 'Configure in Settings.'}
        />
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
        <PrimaryButton
          variant="secondary"
          label="Settings"
          onPress={() => navigation.navigate('Settings')}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    paddingTop: spacing.xxl,
    backgroundColor: colors.background,
    flexGrow: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: spacing.xl,
  },
  headerBar: {
    width: 4,
    alignSelf: 'stretch',
    borderRadius: 2,
    backgroundColor: colors.accent,
    marginRight: spacing.md,
  },
  headerIcon: {
    marginLeft: spacing.sm,
    marginTop: 2,
  },
  title: {
    ...typography.h1,
    color: colors.text,
    marginBottom: spacing.xxs,
  },
  subtitle: {
    ...typography.body,
    color: colors.mutedText,
  },
  section: { marginBottom: spacing.xl },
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
});
