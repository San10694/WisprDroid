import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';

import { colors, radii, spacing, typography } from '@/theme/tokens';

type Props = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function PrimaryButton({
  label,
  onPress,
  variant = 'primary',
  disabled,
  style,
}: Props): React.ReactElement {
  const isPrimary = variant === 'primary';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btn,
        isPrimary ? styles.primary : styles.secondary,
        disabled ? styles.disabled : null,
        pressed ? { opacity: 0.85 } : null,
        style,
      ]}
    >
      <View style={styles.inner}>
        <Text
          style={[
            typography.button,
            { color: isPrimary ? '#ffffff' : colors.accent },
          ]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    borderRadius: radii.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginVertical: spacing.xs,
  },
  primary: { backgroundColor: colors.accent },
  secondary: {
    backgroundColor: colors.accentMuted,
  },
  disabled: { opacity: 0.5 },
  inner: { alignItems: 'center', justifyContent: 'center' },
});
