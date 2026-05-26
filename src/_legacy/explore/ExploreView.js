import React from 'react';
import { SafeAreaView, ScrollView, StyleSheet, View } from 'react-native';

import { colors, spacing } from '../theme/tokens';

import { useExploreViewModel } from './ExploreViewModel';
import { HeaderSearch } from './components/HeaderSearch';
import { CategoryChips } from './components/CategoryChips';
import { PromoBanners } from './components/PromoBanners';
import { ProductGrid } from './components/ProductGrid';
import { BottomNav } from './components/BottomNav';

export default function ExploreView() {
  const { ui, actions } = useExploreViewModel();

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <HeaderSearch
            brandLabel={ui.header.brandLabel}
            searchPlaceholder={ui.header.searchPlaceholder}
            searchQuery={ui.searchQuery}
            onChangeSearchQuery={actions.onChangeSearchQuery}
          />

          <CategoryChips
            chips={ui.chips}
            selectedChipId={ui.selectedChipId}
            onSelectChip={actions.onSelectChip}
          />

          <PromoBanners promo={ui.promo} />

          <ProductGrid products={ui.filteredProducts} />
        </ScrollView>
      </SafeAreaView>

      <BottomNav
        items={ui.bottomNav}
        selectedId={ui.selectedBottomNavId}
        onSelect={actions.onSelectBottomNav}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    paddingBottom: 100,
  },
});

