import React, { useEffect } from 'react';
import {
  LayoutAnimation,
  Platform,
  StyleSheet,
  Text,
  UIManager,
  View,
} from 'react-native';

import { colors, radii, spacing, typography } from '@/theme/tokens';

type Props = {
  completed: number;
  total: number;
};

if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export function SetupProgress({ completed, total }: Props): React.ReactElement {
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  const allDone = completed >= total && total > 0;

  useEffect(() => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  }, [completed]);

  return (
    <View style={styles.container}>
      <View style={styles.headRow}>
        <Text style={styles.kicker}>Setup progress</Text>
        <Text style={[styles.count, allDone && { color: colors.success }]}>
          {completed} of {total} complete
        </Text>
      </View>
      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            {
              width: `${pct}%`,
              backgroundColor: allDone ? colors.success : colors.accent,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.md,
  },
  headRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  kicker: {
    ...typography.caption,
    color: colors.mutedText,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  count: {
    ...typography.caption,
    color: colors.text,
    fontWeight: '700',
  },
  track: {
    height: 6,
    backgroundColor: colors.border,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radii.pill,
  },
});
