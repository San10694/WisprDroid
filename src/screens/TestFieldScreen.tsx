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

import { colors, radii, spacing, typography } from '@/theme/tokens';

export function TestFieldScreen(): React.ReactElement {
  const [text, setText] = useState('');
  const [chat, setChat] = useState('');
  const [email, setEmail] = useState('');
  const [pwd, setPwd] = useState('');

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>Test the keyboard</Text>
        <Text style={styles.subtitle}>
          Tap a field and switch to WisprDroid (use the keyboard switcher in the
          status bar). Then tap the mic.
        </Text>

        <Field label="Multi-line note (capitalizes sentences)">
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

        <Field label="Chat-style field (enter acts as Send)">
          <TextInput
            placeholder="Message…"
            placeholderTextColor={colors.mutedText}
            style={styles.input}
            returnKeyType="send"
            value={chat}
            onChangeText={setChat}
          />
        </Field>

        <Field label="Email (no auto punctuation)">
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

        <Field label="Password field (mic should be disabled)">
          <TextInput
            placeholder="Type, don't speak, your password"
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

const styles = StyleSheet.create({
  container: {
    padding: spacing.lg,
    paddingTop: spacing.xl,
  },
  title: { ...typography.h1, color: colors.text, marginBottom: spacing.xs },
  subtitle: {
    ...typography.body,
    color: colors.mutedText,
    marginBottom: spacing.lg,
  },
  label: {
    ...typography.bodyStrong,
    color: colors.text,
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
