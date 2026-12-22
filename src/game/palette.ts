import type { RoomLayout, TimeOfDay, MoodType } from '../../shared/types';

export type ResolvedTimeOfDay = 'morning' | 'afternoon' | 'evening' | 'night';
export type FloorThemeId = RoomLayout['floorTheme'];
export type WallThemeId = RoomLayout['wallTheme'];

export interface FloorPalette {
  id: FloorThemeId;
  name: string;
  swatch: string;
  base: string;
  light: string;
  specular: string;
  mid: string;
  dark: string;
  groove: string;
  accent: string;
}

export interface WallPalette {
  id: WallThemeId;
  name: string;
  swatch: string;
  crown: string;
  crownHighlight: string;
  upper: string;
  stripe: string;
  pattern: string;
  wainscot: string;
  wainscotLight: string;
  wainscotTrim: string;
  wainscotShadow: string;
  baseboard: string;
  baseboardLight: string;
  baseboardDark: string;
}

export interface TimeLighting {
  id: ResolvedTimeOfDay;
  label: string;
  /** Ambient screen overlay rgba tint */
  tintColor: string;
  /** Optional upper-room cool/warm split-tone wash for DS atmosphere */
  splitTopTint: string;
  /** Optional lower-room warm bounce wash */
  splitBottomTint: string;
  /** Window sky colors */
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  celestialColor: string;
  celestialHalo: string;
  cloudColor: string;
  cloudShadow: string;
  hillColor: string;
  hillFarColor: string;
  /** Volumetric window light shaft styling */
  windowBeamColor: string;
  windowBeamCore: string;
  windowBeamSkew: number;
  windowBeamReach: number;
  /** Multiplier for lamp glow intensity (0..1) */
  lampGlowStrength: number;
  /** Multiplier for PC monitor glow (0..1) */
  screenGlowStrength: number;
  /** Edge vignette strength (0..1) */
  vignetteAlpha: number;
  vignetteColor: string;
  isDark: boolean;
}

/**
 * Gen 4 DS colored outline tokens — rich deep slate/umber/forest tones
 * instead of flat pure black, giving HeartGold/SoulSilver warmth & depth.
 */
export const DS_OUTLINES = {
  ink: '#24293d',
  wood: '#3d251b',
  woodDark: '#2c1912',
  slate: '#212d42',
  foliage: '#1d3b2b',
  fabric: '#3b2434',
  ceramic: '#353e52',
  gold: '#5c4119',
  aoFloor: 'rgba(22, 26, 48, 0.24)',
  aoSoft: 'rgba(22, 26, 48, 0.12)',
} as const;

/**
 * Pokémon Platinum / HGSS DS UI palette (pearl-white & cool slate-indigo bevels)
 */
export const DS_UI = {
  navyBorder: '#1f2c40',
  slateOuter: '#2d3f59',
  bevelLight: '#e9f2fa',
  bevelShadow: '#8ca4c2',
  pearlTop: '#fafdff',
  pearlBottom: '#ebf1f8',
  headerTop: '#324a6e',
  headerBottom: '#233552',
  cyanAccent: '#48b8c9',
  goldAccent: '#f0be54',
  ink: '#21293b',
  inkMuted: '#586780',
} as const;

/** Retained for backwards compatibility, harmonized with Gen 4 DS tones */
export const GBA_UI = {
  ink: DS_UI.ink,
  inkSoft: DS_UI.inkMuted,
  cream: DS_UI.pearlTop,
  creamDark: DS_UI.pearlBottom,
  frameOuter: DS_UI.navyBorder,
  frameInner: DS_UI.bevelShadow,
  gold: DS_UI.goldAccent,
  coral: '#df6557',
  emerald: '#43a376',
  sky: '#5ca9de',
} as const;

export const FLOOR_THEMES: Record<FloorThemeId, FloorPalette> = {
  oak: {
    id: 'oak',
    name: 'Walnut Honey Oak',
    swatch: '#c98e54',
    base: '#c98e54',
    light: '#dda76c',
    specular: '#ecc28d',
    mid: '#b67a44',
    dark: '#965e30',
    groove: '#663c1e',
    accent: '#f0cfa0',
  },
  tatami: {
    id: 'tatami',
    name: 'Johto Tatami',
    swatch: '#bfc993',
    base: '#c2cc98',
    light: '#d5deb0',
    specular: '#e4ebc5',
    mid: '#acb781',
    dark: '#909d67',
    groove: '#395a42',
    accent: '#598261',
  },
  slate: {
    id: 'slate',
    name: 'Sinnoh Flagstone',
    swatch: '#57647a',
    base: '#5a687f',
    light: '#72829c',
    specular: '#92a3bd',
    mid: '#4b576b',
    dark: '#3b4557',
    groove: '#262e3d',
    accent: '#a2b2cc',
  },
  cream: {
    id: 'cream',
    name: 'Sunlit Parquet',
    swatch: '#e8d7b9',
    base: '#e8d8bc',
    light: '#f4e8d1',
    specular: '#fdf6e7',
    mid: '#d7c29f',
    dark: '#bfa680',
    groove: '#947b59',
    accent: '#faf0dc',
  },
};

export const WALL_THEMES: Record<WallThemeId, WallPalette> = {
  sage: {
    id: 'sage',
    name: 'Ecruteak Sage',
    swatch: '#93b39a',
    crown: '#5c7c66',
    crownHighlight: '#7ea188',
    upper: '#99b89f',
    stripe: '#8cab93',
    pattern: '#a6c4ac',
    wainscot: '#efe8d5',
    wainscotLight: '#faf5e8',
    wainscotTrim: '#d0c4a8',
    wainscotShadow: '#b8aa8d',
    baseboard: '#8a5b38',
    baseboardLight: '#ad784e',
    baseboardDark: '#59371e',
  },
  cream: {
    id: 'cream',
    name: 'New Bark Cream',
    swatch: '#efe1c2',
    crown: '#b59262',
    crownHighlight: '#d4b281',
    upper: '#f2e5c9',
    stripe: '#e6d6b4',
    pattern: '#faf0db',
    wainscot: '#e3cfa9',
    wainscotLight: '#f2e2c2',
    wainscotTrim: '#c4a878',
    wainscotShadow: '#a68959',
    baseboard: '#8f5d35',
    baseboardLight: '#b37a4b',
    baseboardDark: '#5c381d',
  },
  sky: {
    id: 'sky',
    name: 'Sky Blue',
    swatch: '#8bc4f0',
    crown: '#5287b8',
    crownHighlight: '#79addc',
    upper: '#8dc5f0',
    stripe: '#7cb7e8',
    pattern: '#aad7fa',
    wainscot: '#f0f6fc',
    wainscotLight: '#ffffff',
    wainscotTrim: '#bfd4eb',
    wainscotShadow: '#95b2d4',
    baseboard: '#557599',
    baseboardLight: '#7698bd',
    baseboardDark: '#344c69',
  },
  warm_wood: {
    id: 'warm_wood',
    name: 'Goldenrod Cedar',
    swatch: '#b0794d',
    crown: '#633c23',
    crownHighlight: '#855535',
    upper: '#b57e52',
    stripe: '#a16b42',
    pattern: '#c48d60',
    wainscot: '#875634',
    wainscotLight: '#a16b44',
    wainscotTrim: '#663e22',
    wainscotShadow: '#4d2d17',
    baseboard: '#4f2f1a',
    baseboardLight: '#6e4428',
    baseboardDark: '#331d0f',
  },
};

export const TIME_OF_DAY_LIGHTING: Record<ResolvedTimeOfDay, TimeLighting> = {
  morning: {
    id: 'morning',
    label: 'Morning',
    tintColor: 'rgba(255, 224, 174, 0.11)',
    splitTopTint: 'rgba(255, 212, 168, 0.08)',
    splitBottomTint: 'rgba(255, 240, 198, 0.06)',
    skyTop: '#69b3e6',
    skyMid: '#b5dff5',
    skyBottom: '#ffe0b3',
    celestialColor: '#fff2ad',
    celestialHalo: 'rgba(255, 232, 150, 0.42)',
    cloudColor: '#fffaf0',
    cloudShadow: '#e0cfc0',
    hillColor: '#569168',
    hillFarColor: '#78ab96',
    windowBeamColor: 'rgba(255, 226, 162, 0.24)',
    windowBeamCore: 'rgba(255, 246, 206, 0.28)',
    windowBeamSkew: 1.05,
    windowBeamReach: 2.75,
    lampGlowStrength: 0.24,
    screenGlowStrength: 0.24,
    vignetteAlpha: 0.08,
    vignetteColor: 'rgba(66, 48, 42, 0.18)',
    isDark: false,
  },
  afternoon: {
    id: 'afternoon',
    label: 'Afternoon',
    tintColor: 'rgba(255, 248, 228, 0.04)',
    splitTopTint: 'rgba(210, 238, 255, 0.04)',
    splitBottomTint: 'rgba(255, 246, 214, 0.05)',
    skyTop: '#4a98de',
    skyMid: '#82c2f2',
    skyBottom: '#cce9fc',
    celestialColor: '#fff8c4',
    celestialHalo: 'rgba(255, 248, 196, 0.36)',
    cloudColor: '#ffffff',
    cloudShadow: '#c2d8eb',
    hillColor: '#48885c',
    hillFarColor: '#6ea894',
    windowBeamColor: 'rgba(255, 247, 214, 0.20)',
    windowBeamCore: 'rgba(255, 253, 232, 0.24)',
    windowBeamSkew: 0.42,
    windowBeamReach: 2.15,
    lampGlowStrength: 0.18,
    screenGlowStrength: 0.22,
    vignetteAlpha: 0.06,
    vignetteColor: 'rgba(30, 42, 66, 0.16)',
    isDark: false,
  },
  evening: {
    id: 'evening',
    label: 'Evening',
    tintColor: 'rgba(214, 110, 74, 0.18)',
    splitTopTint: 'rgba(92, 66, 148, 0.16)',
    splitBottomTint: 'rgba(248, 152, 82, 0.14)',
    skyTop: '#4b4385',
    skyMid: '#c4687a',
    skyBottom: '#f7b26b',
    celestialColor: '#ffd478',
    celestialHalo: 'rgba(255, 180, 102, 0.48)',
    cloudColor: '#f8c39b',
    cloudShadow: '#8f5273',
    hillColor: '#3f525c',
    hillFarColor: '#6d5c78',
    windowBeamColor: 'rgba(255, 156, 86, 0.26)',
    windowBeamCore: 'rgba(255, 206, 134, 0.30)',
    windowBeamSkew: -0.98,
    windowBeamReach: 3.05,
    lampGlowStrength: 0.78,
    screenGlowStrength: 0.58,
    vignetteAlpha: 0.22,
    vignetteColor: 'rgba(42, 22, 54, 0.38)',
    isDark: false,
  },
  night: {
    id: 'night',
    label: 'Night',
    tintColor: 'rgba(18, 28, 72, 0.45)',
    splitTopTint: 'rgba(14, 22, 64, 0.24)',
    splitBottomTint: 'rgba(28, 38, 86, 0.14)',
    skyTop: '#121a3d',
    skyMid: '#1f2e61',
    skyBottom: '#324882',
    celestialColor: '#f7f1c8',
    celestialHalo: 'rgba(190, 214, 255, 0.32)',
    cloudColor: '#44578a',
    cloudShadow: '#26345e',
    hillColor: '#1a2a47',
    hillFarColor: '#283d63',
    windowBeamColor: 'rgba(126, 168, 240, 0.17)',
    windowBeamCore: 'rgba(182, 212, 255, 0.18)',
    windowBeamSkew: -0.52,
    windowBeamReach: 2.45,
    lampGlowStrength: 1.0,
    screenGlowStrength: 0.88,
    vignetteAlpha: 0.36,
    vignetteColor: 'rgba(10, 14, 36, 0.54)',
    isDark: true,
  },
};

export const RAIN_ATMOSPHERE = {
  tintOverlay: 'rgba(58, 84, 118, 0.16)',
  windowBeamColor: 'rgba(164, 198, 232, 0.12)',
  windowBeamCore: 'rgba(198, 222, 245, 0.10)',
  mistColor: 'rgba(196, 220, 245, 0.14)',
} as const;

export const MOOD_PORTRAIT_BACKDROPS: Record<
  MoodType,
  { bgTop: string; bgMid: string; bgBottom: string; accent: string; badge: string }
> = {
  energized: {
    bgTop: '#ffe99e',
    bgMid: '#fccd74',
    bgBottom: '#f2a452',
    accent: '#e0721d',
    badge: '#f5a623',
  },
  cozy: {
    bgTop: '#f8dec2',
    bgMid: '#ebc19d',
    bgBottom: '#d99e77',
    accent: '#bd5f3a',
    badge: '#d98156',
  },
  focused: {
    bgTop: '#c4efe8',
    bgMid: '#94d6cf',
    bgBottom: '#65b5b0',
    accent: '#236e69',
    badge: '#39968e',
  },
  tired: {
    bgTop: '#d0cef0',
    bgMid: '#aba8d6',
    bgBottom: '#827fb5',
    accent: '#4a467a',
    badge: '#6b67a3',
  },
  reflective: {
    bgTop: '#c4ddf7',
    bgMid: '#96bee6',
    bgBottom: '#6997cc',
    accent: '#345c8c',
    badge: '#4c79b0',
  },
  happy: {
    bgTop: '#ffe4cf',
    bgMid: '#fabfa7',
    bgBottom: '#ed9582',
    accent: '#cf4e52',
    badge: '#e86f68',
  },
};

/**
 * Resolves `'auto'` time-of-day into `'morning' | 'afternoon' | 'evening' | 'night'`
 * using local wall-clock time.
 */
export function resolveTimeOfDay(mode: TimeOfDay, now: Date = new Date()): ResolvedTimeOfDay {
  if (mode !== 'auto') {
    return mode;
  }
  const hour = now.getHours();
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  if (full.length !== 6) return null;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return null;
  return [(num >> 16) & 0xff, (num >> 8) & 0xff, num & 0xff];
}

function rgbToHex(r: number, g: number, b: number): string {
  const cr = Math.max(0, Math.min(255, Math.round(r)));
  const cg = Math.max(0, Math.min(255, Math.round(g)));
  const cb = Math.max(0, Math.min(255, Math.round(b)));
  return `#${((1 << 24) | (cr << 16) | (cg << 8) | cb).toString(16).slice(1)}`;
}

/**
 * Lightens (>0) or darkens (<0) a hex color by a percentage (-100..100).
 */
export function shadeHex(hex: string, percent: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;
  const [r, g, b] = rgb;
  const amt = (255 * percent) / 100;
  return rgbToHex(r + amt, g + amt, b + amt);
}

/**
 * Computes a rich Gen 4 DS colored outline tone from a base hex color:
 * darker and subtly cooled toward indigo-slate so sprites have crisp depth
 * without harsh flat black edges.
 */
export function coloredOutline(hex: string, factor = 0.36): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return DS_OUTLINES.ink;
  const [r, g, b] = rgb;
  return rgbToHex(r * factor + 10, g * factor + 10, b * factor + 18);
}

/**
 * Computes a cool DS-style shadow tint shifted slightly toward indigo-plum.
 */
export function coolShadowHex(hex: string, amount = 0.24): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;
  const [r, g, b] = rgb;
  const inv = 1 - amount;
  return rgbToHex(r * inv + 26 * amount, g * inv + 24 * amount, b * inv + 52 * amount);
}

/**
 * Computes a warm DS-style specular highlight shifted subtly toward cream-gold.
 */
export function warmHighlightHex(hex: string, amount = 0.28): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;
  const [r, g, b] = rgb;
  const inv = 1 - amount;
  return rgbToHex(r * inv + 255 * amount, g * inv + 248 * amount, b * inv + 224 * amount);
}
