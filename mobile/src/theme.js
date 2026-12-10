/**
 * Design tokens:
 *
 *   One light and one dark palette with the same keys, plus spacing, radius
 *   and type sizes. Screens read colours through `useTheme()` (context/theme.js)
 *   and never hard-code a colour, so switching appearance restyles everything.
 */

export const palettes = {
  light: {
    background: '#F6F7F9',
    surface: '#FFFFFF',
    surfaceAlt: '#EEF0F3',
    border: '#E3E6EA',
    text: '#0F172A',
    textMuted: '#64748B',
    textFaint: '#94A3B8',
    primary: '#0F766E',
    primaryText: '#FFFFFF',
    primarySoft: '#CCFBF1',
    danger: '#DC2626',
    dangerSoft: '#FEE2E2',
    overlay: 'rgba(15, 23, 42, 0.4)',
  },
  dark: {
    background: '#0B0F14',
    surface: '#151A21',
    surfaceAlt: '#1E252E',
    border: '#252D37',
    text: '#F1F5F9',
    textMuted: '#94A3B8',
    textFaint: '#64748B',
    primary: '#2DD4BF',
    primaryText: '#04201D',
    primarySoft: '#123B37',
    danger: '#F87171',
    dangerSoft: '#3B1717',
    overlay: 'rgba(0, 0, 0, 0.6)',
  },
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };

export const font = {
  caption: 12,
  small: 13,
  body: 15,
  title: 17,
  heading: 22,
  display: 32,
};
