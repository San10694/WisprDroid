import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { PrimaryButton } from '@/setup/PrimaryButton';
import { StatusCard } from '@/setup/StatusCard';
import { requestMicPermission, useStatus } from '@/setup/useStatus';
import { KeyboardSetup } from '@/native/KeyboardSetup';
import { colors, spacing, typography } from '@/theme/tokens';
import type { RootStackParamList } from './types';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

export function HomeScreen({ navigation }: Props): React.ReactElement {
  const status = useStatus();

  const allGreen = useMemo(
    () =>
      status.micGranted &&
      status.keyboardEnabled &&
      status.keyboardCurrent &&
      Boolean(status.config?.server_url),
    [status],
  );

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>WisprDroid</Text>
      <Text style={styles.subtitle}>
        A voice-to-type keyboard you can use in any app.
      </Text>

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
        {!status.micGranted && (
          <PrimaryButton
            label="Grant microphone permission"
            onPress={async () => {
              await requestMicPermission();
              status.refresh();
            }}
          />
        )}
        {!status.keyboardEnabled && (
          <PrimaryButton
            label="Open keyboard settings"
            onPress={() => KeyboardSetup.openImeSettings()}
          />
        )}
        {status.keyboardEnabled && !status.keyboardCurrent && (
          <PrimaryButton
            label="Switch to WisprDroid"
            onPress={() => KeyboardSetup.showImePicker()}
          />
        )}
        <PrimaryButton
          variant="secondary"
          label="Try the keyboard"
          onPress={() => navigation.navigate('TestField')}
        />
        <PrimaryButton
          variant="secondary"
          label="Settings"
          onPress={() => navigation.navigate('Settings')}
        />
      </View>

      {allGreen ? (
        <Text style={styles.ready}>
          You&apos;re all set — open any app, focus a text field, switch to
          WisprDroid, and tap the mic.
        </Text>
      ) : (
        <Text style={styles.note}>
          Finish the steps above, then come back to this screen to verify.
        </Text>
      )}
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
  title: { ...typography.h1, color: colors.text, marginBottom: spacing.xs },
  subtitle: {
    ...typography.body,
    color: colors.mutedText,
    marginBottom: spacing.xl,
  },
  section: { marginBottom: spacing.xl },
  ready: {
    ...typography.body,
    color: colors.success,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  note: {
    ...typography.body,
    color: colors.mutedText,
    textAlign: 'center',
    marginTop: spacing.md,
  },
});
