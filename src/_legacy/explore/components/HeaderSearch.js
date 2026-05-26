import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { colors, spacing, typography } from '../../theme/tokens';

export function HeaderSearch({ brandLabel, searchPlaceholder, searchQuery, onChangeSearchQuery }) {
  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <Text style={styles.brandText}>{brandLabel}</Text>

        <View style={styles.topIconsRow}>
          <Ionicons name="location-outline" size={18} color={colors.text} />
          <Ionicons name="heart-outline" size={18} color={colors.text} />
          <Ionicons name="bag-outline" size={18} color={colors.text} />
        </View>
      </View>

      <View style={styles.searchBar}>
        <Ionicons name="search" size={18} color={colors.mutedText} />

        <TextInput
          value={searchQuery}
          onChangeText={onChangeSearchQuery}
          placeholder={searchPlaceholder}
          placeholderTextColor={colors.mutedText}
          style={styles.searchInput}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandText: {
    fontSize: typography.h1.fontSize,
    fontWeight: typography.h1.fontWeight,
    color: colors.accent,
  },
  topIconsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: '#f6f6f6',
    borderRadius: 22,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 6,
    fontSize: typography.body.fontSize,
    fontWeight: typography.body.fontWeight,
    color: colors.text,
  },
});

