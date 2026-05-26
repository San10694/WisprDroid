// Minimal design tokens for consistent spacing/typography across the app.

import { Platform, type ViewStyle } from 'react-native';

export const colors = {
  background: '#ffffff',
  surface: '#fafafa',
  text: '#111111',
  mutedText: '#6b6b6b',
  border: '#e8e8e8',
  accent: '#5b6bff',
  accentMuted: '#eef0ff',
  accentSoft: '#f5f6ff',
  success: '#16a34a',
  successMuted: '#dcfce7',
  warning: '#d97706',
  warningMuted: '#fef3c7',
  danger: '#dc2626',
  dangerMuted: '#fee2e2',
  chipSelectedBg: '#f3f3f3',
  shadow: '#0f172a14',
} as const;

export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

// Cross-platform card elevation. iOS gets a soft shadow; Android gets a small
// material elevation so we don't have to draw shadows by hand on each surface.
export const shadows: { card: ViewStyle } = {
  card: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#0f172a',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 8,
    },
    android: { elevation: 2 },
    default: {},
  }) as ViewStyle,
};

export type TextVariant =
  | 'h1'
  | 'h2'
  | 'body'
  | 'bodyStrong'
  | 'caption'
  | 'button';

export const typography: Record<
  TextVariant,
  { fontSize: number; fontWeight: '400' | '500' | '600' | '700'; lineHeight: number }
> = {
  h1: { fontSize: 26, fontWeight: '700', lineHeight: 32 },
  h2: { fontSize: 20, fontWeight: '700', lineHeight: 26 },
  body: { fontSize: 15, fontWeight: '500', lineHeight: 22 },
  bodyStrong: { fontSize: 15, fontWeight: '700', lineHeight: 22 },
  caption: { fontSize: 12, fontWeight: '500', lineHeight: 16 },
  button: { fontSize: 16, fontWeight: '700', lineHeight: 20 },
};
