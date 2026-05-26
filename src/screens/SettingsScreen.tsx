import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/setup/PrimaryButton';
import { KeyboardSetup, type WisprConfig } from '@/native/KeyboardSetup';
import { colors, radii, spacing, typography } from '@/theme/tokens';

export function SettingsScreen(): React.ReactElement {
  const [config, setConfig] = useState<WisprConfig | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const insets = useSafeAreaInsets();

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
    <ScrollView
      contentContainerStyle={[
        styles.container,
        // Keep the Save button clear of the gesture-nav / 3-button nav bar
        // by reserving the bottom system inset (plus a little breathing room).
        { paddingBottom: insets.bottom + spacing.xl },
      ]}
    >
      <Text style={styles.title}>Settings</Text>
      <Text style={styles.subtitle}>
        These values are shared with the keyboard process via SharedPreferences.
      </Text>

      <SectionCard
        icon="cloud-outline"
        title="Server"
        description="Where the keyboard sends audio."
      >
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
            ws://localhost:8787/v1/stream. Over Wi-Fi, use your laptop&apos;s
            LAN IP.
          </Text>
        </Field>

        <Field label="Language" last>
          <TextInput
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            value={config.language}
            onChangeText={(v) => update({ language: v })}
            placeholder="en-US"
            placeholderTextColor={colors.mutedText}
          />
          <Text style={styles.hint}>
            BCP-47 tag passed to the STT provider as a hint.
          </Text>
        </Field>
      </SectionCard>

      <SectionCard
        icon="options-outline"
        title="Behavior"
        description="Small tweaks to how the keyboard feels."
      >
        <ToggleField
          label="Show latency overlay inside the keyboard"
          value={config.dev_overlay}
          onChange={(v) => update({ dev_overlay: v })}
        />
        <ToggleField
          label="Auto-send on final transcript in chat fields"
          value={config.auto_send_on_final}
          onChange={(v) => update({ auto_send_on_final: v })}
          last
        />
      </SectionCard>

      <PrimaryButton label="Save settings" onPress={save} />
      {savedAt ? (
        <View style={styles.savedRow}>
          <Ionicons name="checkmark-circle" size={16} color={colors.success} />
          <Text style={styles.saved}>
            Saved · keyboard will use new values on the next session.
          </Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

function SectionCard({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  description?: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Ionicons name={icon} size={18} color={colors.accent} />
        <Text style={styles.cardTitle}>{title}</Text>
      </View>
      {description ? (
        <Text style={styles.cardDescription}>{description}</Text>
      ) : null}
      <View>{children}</View>
    </View>
  );
}

function Field({
  label,
  children,
  last,
}: {
  label: string;
  children: React.ReactNode;
  last?: boolean;
}): React.ReactElement {
  return (
    <View style={{ marginBottom: last ? 0 : spacing.md }}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

function ToggleField({
  label,
  value,
  onChange,
  last,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  last?: boolean;
}): React.ReactElement {
  return (
    <View
      style={[
        styles.toggleRow,
        last ? { marginBottom: 0, borderBottomWidth: 0 } : null,
      ]}
    >
      <Text style={[styles.label, { flex: 1, marginBottom: 0 }]}>{label}</Text>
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
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xxs,
  },
  cardTitle: {
    ...typography.bodyStrong,
    color: colors.text,
    marginLeft: spacing.xs,
  },
  cardDescription: {
    ...typography.caption,
    color: colors.mutedText,
    marginBottom: spacing.md,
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
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.text,
    ...typography.body,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.xs,
    marginBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  savedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
  },
  saved: {
    ...typography.body,
    color: colors.success,
    marginLeft: spacing.xs,
  },
});
