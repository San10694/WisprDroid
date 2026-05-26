import React from 'react';
import { StyleSheet, ScrollView, Text, TouchableOpacity, View } from 'react-native';

import { colors, spacing, typography } from '../../theme/tokens';

export function CategoryChips({ chips, selectedChipId, onSelectChip }) {
  return (
    <View style={styles.container}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {chips.map((chip) => {
          const selected = chip.id === selectedChipId;
          return (
            <TouchableOpacity
              key={chip.id}
              activeOpacity={0.7}
              style={[styles.chip, selected ? styles.chipSelected : null]}
              onPress={() => onSelectChip(chip.id)}
            >
              <Text style={[styles.chipText, selected ? styles.chipTextSelected : null]}>{chip.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: spacing.sm,
  },
  scroll: {
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    alignItems: 'center',
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 18,
  },
  chipSelected: {
    backgroundColor: colors.chipSelectedBg,
    borderColor: colors.chipSelectedBg,
  },
  chipText: {
    ...typography.chip,
    color: colors.text,
  },
  chipTextSelected: {
    color: colors.text,
  },
});

