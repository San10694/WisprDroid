import { useMemo, useState } from 'react';
import { exploreStaticData } from './exploreStaticData';

export function useExploreViewModel() {
  const [selectedChipId, setSelectedChipId] = useState(exploreStaticData.chips[0].id);
  const [selectedBottomNavId, setSelectedBottomNavId] = useState(exploreStaticData.bottomNav[0].id);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredProducts = useMemo(() => {
    // For now, "search" doesn't filter results: keep the view stable and screenshot-like.
    // If you later want search to work, this is where it can be applied.
    return exploreStaticData.products.filter((p) => p.chipId === selectedChipId);
  }, [selectedChipId]);

  return {
    ui: {
      ...exploreStaticData,
      selectedChipId,
      selectedBottomNavId,
      searchQuery,
      filteredProducts,
    },
    actions: {
      onSelectChip: (chipId) => setSelectedChipId(chipId),
      onSelectBottomNav: (navId) => setSelectedBottomNavId(navId),
      onChangeSearchQuery: (q) => setSearchQuery(q),
    },
  };
}

