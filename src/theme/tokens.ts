// Minimal design tokens for consistent spacing/typography across the app.

export const colors = {
  background: '#ffffff',
  surface: '#fafafa',
  text: '#111111',
  mutedText: '#6b6b6b',
  border: '#e8e8e8',
  accent: '#5b6bff',
  accentMuted: '#eef0ff',
  success: '#16a34a',
  successMuted: '#dcfce7',
  warning: '#d97706',
  warningMuted: '#fef3c7',
  danger: '#dc2626',
  dangerMuted: '#fee2e2',
  chipSelectedBg: '#f3f3f3',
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
} as const;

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
