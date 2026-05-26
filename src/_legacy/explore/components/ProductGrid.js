import React from 'react';
import { FlatList, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { colors, spacing, typography } from '../../theme/tokens';

export function ProductGrid({ products }) {
  return (
    <FlatList
      data={products}
      scrollEnabled={false}
      numColumns={2}
      keyExtractor={(item) => item.id}
      contentContainerStyle={styles.container}
      columnWrapperStyle={styles.columnWrapper}
      renderItem={({ item }) => (
        <TouchableOpacity activeOpacity={0.85} style={styles.card} onPress={() => {}}>
          <Image source={{ uri: item.imageUrl }} style={styles.image} />
          <Text numberOfLines={2} style={styles.title}>
            {item.title}
          </Text>

          <View style={styles.priceRow}>
            <Text style={styles.price}>₹ {item.price}</Text>
            <Text style={styles.mrp}>₹ {item.mrp}</Text>
          </View>
        </TouchableOpacity>
      )}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xxl,
  },
  columnWrapper: {
    justifyContent: 'space-between',
    columnGap: spacing.sm,
  },
  card: {
    width: '48%',
    backgroundColor: colors.background,
  },
  image: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 10,
    backgroundColor: '#f2f2f2',
  },
  title: {
    marginTop: spacing.sm,
    ...typography.productTitle,
    color: colors.text,
  },
  priceRow: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.xs,
  },
  price: {
    ...typography.productPrice,
    color: colors.accent,
  },
  mrp: {
    ...typography.productMrp,
    textDecorationLine: 'line-through',
  },
});

