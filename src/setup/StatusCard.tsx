import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radii, spacing, typography } from '@/theme/tokens';

type Props = {
  label: string;
  state: 'ok' | 'pending' | 'error';
  hint?: string;
};

export function StatusCard({ label, state, hint }: Props): React.ReactElement {
  const dotColor =
    state === 'ok'
      ? colors.success
      : state === 'error'
      ? colors.danger
      : colors.warning;
  return (
    <View style={styles.row}>
      <View style={[styles.dot, { backgroundColor: dotColor }]} />
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: spacing.md,
  },
  label: { ...typography.bodyStrong, color: colors.text },
  hint: { ...typography.caption, color: colors.mutedText, marginTop: 2 },
});
