import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { colors, radii, spacing, typography } from '@/theme/tokens';

type Props = {
  label: string;
  state: 'ok' | 'pending' | 'error';
  hint?: string;
};

type Visual = {
  iconName: React.ComponentProps<typeof Ionicons>['name'];
  fg: string;
  bg: string;
  border: string;
};

const VISUALS: Record<Props['state'], Visual> = {
  ok: {
    iconName: 'checkmark',
    fg: colors.success,
    bg: colors.successMuted,
    border: colors.success,
  },
  error: {
    iconName: 'alert',
    fg: colors.danger,
    bg: colors.dangerMuted,
    border: colors.danger,
  },
  pending: {
    iconName: 'ellipsis-horizontal',
    fg: colors.warning,
    bg: colors.warningMuted,
    border: colors.warning,
  },
};

export function StatusCard({ label, state, hint }: Props): React.ReactElement {
  const v = VISUALS[state];
  return (
    <View
      style={[
        styles.row,
        {
          borderColor: hexWithAlpha(v.border, 0.35),
        },
      ]}
    >
      <View style={[styles.badge, { backgroundColor: v.bg }]}>
        <Ionicons name={v.iconName} size={14} color={v.fg} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
    </View>
  );
}

// Append an alpha channel to a 6-digit hex color. The card border picks up the
// state's color at low alpha so non-default states feel intentional without
// shouting.
function hexWithAlpha(hex: string, alpha: number): string {
  if (!hex.startsWith('#') || hex.length !== 7) return hex;
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex}${a}`;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginBottom: spacing.sm,
  },
  badge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  label: { ...typography.bodyStrong, color: colors.text },
  hint: { ...typography.caption, color: colors.mutedText, marginTop: 2 },
});
