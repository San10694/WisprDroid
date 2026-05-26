import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { colors, spacing, typography } from '../../theme/tokens';

export function PromoBanners({ promo }) {
  return (
    <View style={styles.container}>
      <View style={styles.timerRow}>
        <Text style={styles.timerTitle}>{promo.timerTitle}</Text>
        <Text style={styles.timerText}>{promo.timer}</Text>
      </View>

      <View style={styles.orangeDivider} />

      <View style={styles.bannersWrap}>
        <View style={styles.bannerCard}>
          <Image source={{ uri: promo.banners[0].imageUrl }} style={styles.bannerImage} />
          <View style={styles.bannerOverlayLeft}>
            <Text style={styles.bannerCta}>{promo.ctaLeft}</Text>
          </View>
        </View>

        <View style={styles.orangeDividerThin} />

        <View style={styles.bannerCard}>
          <Image source={{ uri: promo.banners[1].imageUrl }} style={styles.bannerImage} />
          <View style={styles.bannerOverlayRight}>
            <Text style={styles.bannerCta}>{promo.ctaRight}</Text>
          </View>
          <View style={styles.bannerFooterLeft}>
            <Text style={styles.bannerFooterText}>{promo.footerLeft}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: spacing.md,
  },
  timerRow: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  timerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.xs,
  },
  timerText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accent,
  },
  orangeDivider: {
    height: 8,
    backgroundColor: colors.bannerOrange,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
  },
  orangeDividerThin: {
    height: 4,
    backgroundColor: colors.bannerOrange,
  },
  bannersWrap: {
    paddingHorizontal: spacing.md,
  },
  bannerCard: {
    borderRadius: 0,
    overflow: 'hidden',
  },
  bannerImage: {
    width: '100%',
    height: 150,
  },
  bannerOverlayLeft: {
    position: 'absolute',
    left: spacing.sm,
    top: spacing.sm,
    backgroundColor: 'rgba(255, 122, 0, 0.95)',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 14,
  },
  bannerOverlayRight: {
    position: 'absolute',
    right: spacing.sm,
    top: spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 14,
  },
  bannerCta: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 14,
  },
  bannerFooterLeft: {
    position: 'absolute',
    left: spacing.sm,
    bottom: spacing.sm,
  },
  bannerFooterText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
    backgroundColor: 'rgba(255, 122, 0, 0.95)',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 14,
  },
});

