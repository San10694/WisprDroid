import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { colors, spacing, typography } from '../../theme/tokens';

export function BottomNav({ items, selectedId, onSelect }) {
  return (
    <View style={styles.container}>
      {items.map((item) => {
        const selected = item.id === selectedId;
        return (
          <TouchableOpacity
            key={item.id}
            activeOpacity={0.85}
            style={styles.item}
            onPress={() => onSelect(item.id)}
          >
            <Ionicons
              name={item.iconName}
              size={20}
              color={selected ? colors.accent : colors.text}
            />
            <Text style={[styles.label, selected ? styles.labelSelected : null]}>{item.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 78,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingBottom: spacing.xs,
    paddingTop: spacing.sm,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  label: {
    ...typography.nav,
    color: colors.text,
  },
  labelSelected: {
    color: colors.accent,
  },
});

