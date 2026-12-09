import { Easing } from 'react-native-reanimated';

/** Design tokens copied from docs/design/prototype-v3.html. Light and dark follow the system. */
export const light = {
  bg: '#F5F6F7',
  elev: '#FFFFFF',
  label: '#101418',
  label2: 'rgba(30,36,44,0.6)',
  label3: 'rgba(30,36,44,0.32)',
  sep: 'rgba(30,36,44,0.12)',
  fill: 'rgba(120,124,132,0.12)',
  fill2: 'rgba(120,124,132,0.22)',
  bar: 'rgba(250,250,251,0.84)',
  scrim: 'rgba(8,12,14,0.42)',
  blurTint: 'light' as const,
};
export type Palette = typeof light;
export const dark: Palette = {
  bg: '#000000',
  elev: '#1B1D20',
  label: '#F4F5F6',
  label2: 'rgba(235,238,242,0.62)',
  label3: 'rgba(235,238,242,0.3)',
  sep: 'rgba(235,238,242,0.13)',
  fill: 'rgba(140,144,152,0.2)',
  fill2: 'rgba(140,144,152,0.3)',
  bar: 'rgba(20,21,23,0.82)',
  scrim: 'rgba(0,0,0,0.55)',
  blurTint: 'dark' as unknown as 'light',
};

export const brand = {
  warm1: '#F6A93B',
  warm2: '#E9573F',
  grad: ['#F6A93B', '#E9573F'] as const,
  tint: '#E9573F',
  ink: '#0E2420',
  ink2: '#163A33',
  leaf: '#3FB68B',
  green: '#2FB463',
  red: '#E5413A',
  blue: '#2F80ED',
  /** Live screens: deep backwater radial gradient. */
  liveGrad: ['#1D4A40', '#0B1C19', '#050B0A'] as const,
  audioTile: ['#2C6B5C', '#123A32', '#0A1F1B'] as const,
  chatTile: ['#FFB65A', '#F2793F', '#D8433A'] as const,
  promptGrad: ['rgba(23,58,51,0.92)', 'rgba(13,32,28,0.96)'] as const,
  stampLike: '#7CF0B6',
  stampPass: '#FF7A6E',
};

export const font = {
  display: 'BricolageGrotesque_700Bold',
  displayHeavy: 'BricolageGrotesque_800ExtraBold',
  body: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};

/** Type scale from the prototype CSS (.large, .hero, .title2, ...). */
export const type = {
  hero: { fontFamily: font.displayHeavy, fontSize: 40, letterSpacing: -1.2, lineHeight: 40 },
  large: { fontFamily: font.bold, fontSize: 34, letterSpacing: -0.34, lineHeight: 37 },
  title2: { fontFamily: font.bold, fontSize: 22, lineHeight: 26 },
  title3: { fontFamily: font.semibold, fontSize: 20, lineHeight: 25 },
  headline: { fontFamily: font.semibold, fontSize: 17, lineHeight: 22 },
  body: { fontFamily: font.body, fontSize: 17, lineHeight: 22 },
  sub: { fontFamily: font.body, fontSize: 15, lineHeight: 21 },
  foot: { fontFamily: font.body, fontSize: 13, lineHeight: 18 },
  cap: { fontFamily: font.body, fontSize: 12, lineHeight: 16 },
  sect: { fontFamily: font.body, fontSize: 13, letterSpacing: 0.4, textTransform: 'uppercase' as const },
};

export const radius = { card: 28, sheet: 20, group: 14, button: 16, input: 14, chip: 999, tile: 28, pill: 999 };
export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 22, xxl: 32 };

/** Motion (Emil Kowalski): transform/opacity only, strong ease-out. */
export const ease = {
  out: Easing.bezier(0.23, 1, 0.32, 1),
  inOut: Easing.bezier(0.77, 0, 0.175, 1),
  drawer: Easing.bezier(0.32, 0.72, 0, 1),
};
export const duration = { press: 160, fast: 220, base: 320, sheet: 440 };
