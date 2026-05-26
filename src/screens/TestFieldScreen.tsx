import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radii, spacing, typography } from '@/theme/tokens';

export function TestFieldScreen(): React.ReactElement {
  const [text, setText] = useState('');
  const [chat, setChat] = useState('');
  const [email, setEmail] = useState('');
  const [pwd, setPwd] = useState('');
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { paddingBottom: insets.bottom + spacing.xl },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.titleRow}>
          <Ionicons
            name="mic-circle-outline"
            size={26}
            color={colors.accent}
            style={styles.titleIcon}
          />
          <Text style={styles.title}>Test the keyboard</Text>
        </View>
        <Text style={styles.subtitle}>
          Tap a field and switch to WisprDroid (use the keyboard switcher in the
          status bar). Then tap the mic.
        </Text>

        <Field
          label="Multi-line note"
          hint="Capitalizes sentences automatically."
        >
          <TextInput
            multiline
            placeholder="Speak here…"
            placeholderTextColor={colors.mutedText}
            style={[styles.input, { minHeight: 120 }]}
            autoCapitalize="sentences"
            value={text}
            onChangeText={setText}
          />
        </Field>

        <Field
          label="Chat-style field"
          hint="The enter key advertises as Send."
        >
          <TextInput
            placeholder="Message…"
            placeholderTextColor={colors.mutedText}
            style={styles.input}
            returnKeyType="send"
            value={chat}
            onChangeText={setChat}
          />
        </Field>

        <Field label="Email" hint="No auto punctuation.">
          <TextInput
            placeholder="someone@example.com"
            placeholderTextColor={colors.mutedText}
            style={styles.input}
            keyboardType="email-address"
            autoCapitalize="none"
            value={email}
            onChangeText={setEmail}
          />
        </Field>

        <Field
          label="Password field"
          hint="The mic should be disabled — type, don't speak, secrets."
        >
          <TextInput
            placeholder="Type your password"
            placeholderTextColor={colors.mutedText}
            style={styles.input}
            secureTextEntry
            value={pwd}
            onChangeText={setPwd}
          />
        </Field>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <View style={{ marginBottom: spacing.lg }}>
      <Text style={styles.label}>{label}</Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    paddingTop: spacing.xl,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  titleIcon: {
    marginRight: spacing.xs,
  },
  title: { ...typography.h1, color: colors.text },
  subtitle: {
    ...typography.body,
    color: colors.mutedText,
    marginBottom: spacing.lg,
  },
  label: {
    ...typography.bodyStrong,
    color: colors.text,
    marginBottom: 2,
  },
  hint: {
    ...typography.caption,
    color: colors.mutedText,
    marginBottom: spacing.xs,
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
});
