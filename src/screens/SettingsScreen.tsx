import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { PrimaryButton } from '@/setup/PrimaryButton';
import { KeyboardSetup, type WisprConfig } from '@/native/KeyboardSetup';
import { colors, radii, spacing, typography } from '@/theme/tokens';

export function SettingsScreen(): React.ReactElement {
  const [config, setConfig] = useState<WisprConfig | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  useEffect(() => {
    KeyboardSetup.getConfig().then(setConfig).catch(() => undefined);
  }, []);

  const update = (patch: Partial<WisprConfig>): void => {
    setConfig((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const save = async (): Promise<void> => {
    if (!config) return;
    await KeyboardSetup.setConfig(config);
    setSavedAt(Date.now());
  };

  if (!config) {
    return (
      <View style={styles.center}>
        <Text style={{ color: colors.mutedText }}>Loading…</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Settings</Text>
      <Text style={styles.subtitle}>
        These values are shared with the keyboard process via SharedPreferences.
      </Text>

      <Field label="Server URL">
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          value={config.server_url}
          onChangeText={(v) => update({ server_url: v })}
          placeholder="ws://10.0.2.2:8787/v1/stream"
          placeholderTextColor={colors.mutedText}
        />
        <Text style={styles.hint}>
          Use ws://10.0.2.2:8787/v1/stream for the Android emulator. On a USB
          device, run `adb reverse tcp:8787 tcp:8787` and use
          ws://localhost:8787/v1/stream. Over Wi-Fi, use your laptop&apos;s LAN
          IP.
        </Text>
      </Field>

      <Field label="Language">
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          value={config.language}
          onChangeText={(v) => update({ language: v })}
          placeholder="en-US"
          placeholderTextColor={colors.mutedText}
        />
      </Field>

      <ToggleField
        label="Show latency overlay inside the keyboard"
        value={config.dev_overlay}
        onChange={(v) => update({ dev_overlay: v })}
      />

      <ToggleField
        label="Auto-send on final transcript in chat fields"
        value={config.auto_send_on_final}
        onChange={(v) => update({ auto_send_on_final: v })}
      />

      <PrimaryButton label="Save settings" onPress={save} />
      {savedAt ? (
        <Text style={styles.saved}>
          Saved · keyboard will use new values on the next session.
        </Text>
      ) : null}
    </ScrollView>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <View style={{ marginBottom: spacing.lg }}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

function ToggleField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}): React.ReactElement {
  return (
    <View style={styles.toggleRow}>
      <Text style={[styles.label, { flex: 1 }]}>{label}</Text>
      <Switch value={value} onValueChange={onChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.lg, paddingTop: spacing.xl },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  title: { ...typography.h1, color: colors.text, marginBottom: spacing.xs },
  subtitle: {
    ...typography.body,
    color: colors.mutedText,
    marginBottom: spacing.xl,
  },
  label: {
    ...typography.bodyStrong,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  hint: {
    ...typography.caption,
    color: colors.mutedText,
    marginTop: spacing.xs,
  },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    color: colors.text,
    ...typography.body,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  saved: {
    ...typography.body,
    color: colors.success,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
});
