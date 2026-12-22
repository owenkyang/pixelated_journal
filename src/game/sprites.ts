import type {
  AmbientState,
  CharacterAppearance,
  FurnitureItem,
  MoodType,
  RoomLayout,
} from '../../shared/types';
import {
  DS_OUTLINES,
  FLOOR_THEMES,
  MOOD_PORTRAIT_BACKDROPS,
  TIME_OF_DAY_LIGHTING,
  WALL_THEMES,
  coloredOutline,
  coolShadowHex,
  shadeHex,
  warmHighlightHex,
  type FloorThemeId,
  type ResolvedTimeOfDay,
  type WallThemeId,
} from './palette';

import type { RoomRotation } from './rotation';

export const TILE_SIZE = 32;
export type Direction = 'down' | 'up' | 'left' | 'right';

const SHADOW_AO = DS_OUTLINES.aoFloor;
const SHADOW_SOFT = DS_OUTLINES.aoSoft;

// Offscreen canvas caches for crisp zero-allocation 60fps rendering
const tileCache = new Map<string, HTMLCanvasElement>();
const staticSpriteCache = new Map<string, HTMLCanvasElement>();
let charScratchCanvas: HTMLCanvasElement | null = null;
let portraitScratchCanvas: HTMLCanvasElement | null = null;

function createOffscreen(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function get2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context');
  }
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), 1, 1);
}

function rect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
}

function outlinedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  outline: string = DS_OUTLINES.ink
): void {
  rect(ctx, x, y, w, h, outline);
  if (w > 2 && h > 2) {
    rect(ctx, x + 1, y + 1, w - 2, h - 2, fill);
  }
}

function roundedOutlinedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  outline: string = DS_OUTLINES.ink
): void {
  if (w < 4 || h < 4) {
    outlinedRect(ctx, x, y, w, h, fill, outline);
    return;
  }
  rect(ctx, x + 1, y, w - 2, h, outline);
  rect(ctx, x, y + 1, w, h - 2, outline);
  rect(ctx, x + 1, y + 1, w - 2, h - 2, fill);
}

function fillOval(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string
): void {
  ctx.fillStyle = color;
  for (let dy = -ry; dy <= ry; dy++) {
    const t = dy / Math.max(1, ry);
    const halfW = Math.round(rx * Math.sqrt(Math.max(0, 1 - t * t)));
    if (halfW > 0) {
      ctx.fillRect(Math.floor(cx - halfW), Math.floor(cy + dy), halfW * 2, 1);
    }
  }
}

// ============================================================================
// 32x32 GEN 4 DS FLOOR & WALL TILES
// ============================================================================

function getFloorTile(theme: FloorThemeId, variant: number): HTMLCanvasElement {
  const key = `ds-floor:${theme}:${variant}`;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const p = FLOOR_THEMES[theme] ?? FLOOR_THEMES.oak;
  const c = createOffscreen(TILE_SIZE, TILE_SIZE);
  const ctx = get2d(c);

  if (theme === 'tatami') {
    const horiz = variant % 2 === 0;
    rect(ctx, 0, 0, 32, 32, p.base);

    if (horiz) {
      // Fine woven straw reeds
      for (let y = 3; y < 29; y += 2) {
        rect(ctx, 1, y, 30, 1, y % 4 === 1 ? p.light : p.mid);
      }
      // Subtle diagonal reed gleam & flecks
      for (let i = 0; i < 6; i++) {
        rect(ctx, 4 + i * 4, 5 + ((i * 5) % 20), 2, 1, i % 2 === 0 ? p.specular : p.dark);
      }
      // Lush emerald-forest brocade borders top & bottom
      rect(ctx, 0, 0, 32, 3, p.groove);
      rect(ctx, 0, 1, 32, 1, p.accent);
      rect(ctx, 0, 29, 32, 3, p.groove);
      rect(ctx, 0, 30, 32, 1, p.accent);
      // Tiny golden brocade thread stitches
      for (let x = 2; x < 31; x += 6) {
        px(ctx, x, 1, '#9ab58a');
        px(ctx, x + 3, 30, '#9ab58a');
      }
      rect(ctx, 0, 3, 1, 26, p.dark);
      rect(ctx, 31, 3, 1, 26, p.light);
    } else {
      for (let x = 3; x < 29; x += 2) {
        rect(ctx, x, 1, 1, 30, x % 4 === 1 ? p.light : p.mid);
      }
      for (let i = 0; i < 6; i++) {
        rect(ctx, 5 + ((i * 5) % 20), 4 + i * 4, 1, 2, i % 2 === 0 ? p.specular : p.dark);
      }
      rect(ctx, 0, 0, 3, 32, p.groove);
      rect(ctx, 1, 0, 1, 32, p.accent);
      rect(ctx, 29, 0, 3, 32, p.groove);
      rect(ctx, 30, 0, 1, 32, p.accent);
      for (let y = 2; y < 31; y += 6) {
        px(ctx, 1, y, '#9ab58a');
        px(ctx, 30, y + 3, '#9ab58a');
      }
      rect(ctx, 3, 0, 26, 1, p.dark);
      rect(ctx, 3, 31, 26, 1, p.light);
    }
  } else if (theme === 'slate') {
    // 2x2 chamfered Sinnoh stone flagstones per 32x32 tile
    rect(ctx, 0, 0, 32, 32, p.groove);
    for (let gy = 0; gy < 2; gy++) {
      for (let gx = 0; gx < 2; gx++) {
        const sx = gx * 16;
        const sy = gy * 16;
        const alt = (gx + gy + variant) % 2 === 0;
        rect(ctx, sx + 1, sy + 1, 14, 14, alt ? p.base : p.mid);
        // Chamfered top-left light bevel
        rect(ctx, sx + 1, sy + 1, 14, 1, p.light);
        rect(ctx, sx + 1, sy + 1, 1, 14, p.light);
        px(ctx, sx + 2, sy + 2, p.specular);
        // Bottom-right shadow bevel
        rect(ctx, sx + 1, sy + 14, 14, 1, p.dark);
        rect(ctx, sx + 14, sy + 1, 1, 14, p.dark);
        // Subtle mineral texture
        px(ctx, sx + 5 + (alt ? 2 : 0), sy + 6, p.dark);
        rect(ctx, sx + 9, sy + 10, 2, 1, p.light);
        px(ctx, sx + 4, sy + 11, p.accent);
      }
    }
  } else if (theme === 'cream') {
    // Sunlit ceramic/parquet tiles with subtle checker sheen
    rect(ctx, 0, 0, 32, 32, p.groove);
    for (let gy = 0; gy < 2; gy++) {
      for (let gx = 0; gx < 2; gx++) {
        const sx = gx * 16;
        const sy = gy * 16;
        const alt = (gx + gy + variant) % 2 === 0;
        rect(ctx, sx + 1, sy + 1, 14, 14, alt ? p.light : p.base);
        rect(ctx, sx + 1, sy + 1, 14, 1, p.specular);
        rect(ctx, sx + 1, sy + 1, 1, 14, p.specular);
        rect(ctx, sx + 1, sy + 14, 14, 1, p.mid);
        rect(ctx, sx + 14, sy + 1, 1, 14, p.mid);
        // Subtle diagonal glossy sheen
        rect(ctx, sx + 3, sy + 3, 4, 1, p.specular);
        rect(ctx, sx + 3, sy + 4, 2, 1, p.specular);
        rect(ctx, sx + 10, sy + 11, 2, 1, p.dark);
      }
    }
  } else {
    // Rich Gen 4 Walnut-Honey Oak floorboards (4 planks of 8px each)
    rect(ctx, 0, 0, 32, 32, p.base);
    const joints = variant % 2 === 0 ? [9, 23, 4, 18] : [20, 7, 26, 12];
    for (let row = 0; row < 4; row++) {
      const y = row * 8;
      const toneShift = (row + variant) % 2 === 0;
      // Top bevel highlight
      rect(ctx, 0, y, 32, 1, toneShift ? p.specular : p.light);
      // Plank body
      rect(ctx, 0, y + 1, 32, 2, toneShift ? p.light : p.base);
      rect(ctx, 0, y + 3, 32, 2, toneShift ? p.base : p.mid);
      rect(ctx, 0, y + 5, 32, 2, p.dark);
      // Deep plank groove
      rect(ctx, 0, y + 7, 32, 1, p.groove);

      // Wood grain streaks
      const g1 = (joints[row] + 6) % 24;
      const g2 = (joints[row] + 15) % 26;
      rect(ctx, g1, y + 2, 6, 1, p.mid);
      rect(ctx, g1 + 2, y + 4, 4, 1, p.light);
      rect(ctx, g2, y + 5, 5, 1, p.mid);

      // Vertical plank joint seam + subtle nail dots
      const jx = joints[row];
      rect(ctx, jx, y, 1, 7, p.groove);
      rect(ctx, (jx + 1) % 32, y + 1, 1, 5, p.specular);
      px(ctx, (jx + 3) % 32, y + 2, p.groove);
      px(ctx, (jx + 3) % 32, y + 5, p.groove);
    }
  }

  tileCache.set(key, c);
  return c;
}

function getWallTile(theme: WallThemeId, row: 0 | 1): HTMLCanvasElement {
  const key = `ds-wall:${theme}:${row}`;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const p = WALL_THEMES[theme] ?? WALL_THEMES.sage;
  const c = createOffscreen(TILE_SIZE, TILE_SIZE);
  const ctx = get2d(c);

  if (row === 0) {
    // Upper wall: sculpted crown molding + fine patterned DS wallpaper
    rect(ctx, 0, 0, 32, 32, p.upper);
    // Vertical wallpaper striping
    for (let x = 0; x < 32; x += 8) {
      rect(ctx, x, 6, 4, 26, p.stripe);
    }
    // Delicate wallpaper motif (diamond/botanical texture)
    for (let y = 10; y < 30; y += 8) {
      for (let x = 2; x < 32; x += 8) {
        const ox = ((y - 10) / 8) % 2 === 0 ? 0 : 4;
        const pxX = (x + ox) % 32;
        px(ctx, pxX, y, p.pattern);
        px(ctx, (pxX + 1) % 32, y + 1, p.pattern);
        px(ctx, pxX, y + 2, p.pattern);
        px(ctx, (pxX + 31) % 32, y + 1, p.pattern);
      }
    }
    // Sculpted 3-tier crown molding along ceiling
    rect(ctx, 0, 0, 32, 1, DS_OUTLINES.slate);
    rect(ctx, 0, 1, 32, 1, p.crownHighlight);
    rect(ctx, 0, 2, 32, 2, p.crown);
    rect(ctx, 0, 4, 32, 1, coolShadowHex(p.crown, 0.3));
    // Soft cast shadow under crown molding
    rect(ctx, 0, 5, 32, 2, 'rgba(24, 28, 48, 0.14)');
  } else {
    // Lower wall: wallpaper -> sculpted chair rail -> paneled wainscoting -> baseboard
    rect(ctx, 0, 0, 32, 12, p.upper);
    for (let x = 0; x < 32; x += 8) {
      rect(ctx, x, 0, 4, 11, p.stripe);
    }
    for (let x = 2; x < 32; x += 8) {
      px(ctx, x, 4, p.pattern);
      px(ctx, (x + 1) % 32, 5, p.pattern);
      px(ctx, x, 6, p.pattern);
      px(ctx, (x + 31) % 32, 5, p.pattern);
    }

    // Beveled chair rail
    rect(ctx, 0, 10, 32, 1, p.wainscotShadow);
    rect(ctx, 0, 11, 32, 1, p.wainscotLight);
    rect(ctx, 0, 12, 32, 1, p.wainscotTrim);
    rect(ctx, 0, 13, 32, 1, 'rgba(24, 28, 48, 0.16)');

    // Wainscoting panels (2 recessed beveled panels per 32px tile)
    rect(ctx, 0, 14, 32, 12, p.wainscot);
    for (let panel = 0; panel < 2; panel++) {
      const px0 = panel * 16 + 2;
      rect(ctx, px0, 15, 12, 9, p.wainscotShadow);
      rect(ctx, px0 + 1, 16, 11, 8, p.wainscotLight);
      rect(ctx, px0 + 1, 16, 10, 7, p.wainscot);
      rect(ctx, px0 + 2, 17, 8, 5, shadeHex(p.wainscot, -5));
      rect(ctx, px0 + 3, 18, 6, 3, p.wainscot);
    }

    // Rich wooden baseboard with top highlight & dark contact line
    rect(ctx, 0, 25, 32, 1, p.baseboardDark);
    rect(ctx, 0, 26, 32, 1, p.baseboardLight);
    rect(ctx, 0, 27, 32, 3, p.baseboard);
    rect(ctx, 0, 30, 32, 1, p.baseboardDark);
    rect(ctx, 0, 31, 32, 1, DS_OUTLINES.woodDark);
  }

  tileCache.set(key, c);
  return c;
}

export function renderRoomBackdrop(
  ctx: CanvasRenderingContext2D,
  room: RoomLayout,
  tileSize = TILE_SIZE
): void {
  const wallTop = getWallTile(room.wallTheme, 0);
  const wallBottom = getWallTile(room.wallTheme, 1);
  const floorA = getFloorTile(room.floorTheme, 0);
  const floorB = getFloorTile(room.floorTheme, 1);

  const w = room.width;
  const h = room.height;

  // Back wall rows (y = 0, y = 1)
  for (let x = 0; x < w; x++) {
    ctx.drawImage(wallTop, x * tileSize, 0, tileSize, tileSize);
    ctx.drawImage(wallBottom, x * tileSize, tileSize, tileSize, tileSize);
  }

  // Floor rows (y = 2 .. h-1)
  for (let y = 2; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tile = (x + y) % 2 === 0 ? floorA : floorB;
      ctx.drawImage(tile, x * tileSize, y * tileSize, tileSize, tileSize);
    }
  }

  // Soft multi-step DS ambient occlusion shadow cast along base of back wall onto y = 2
  const aoBands: Array<{ hFrac: number; alpha: number }> = [
    { hFrac: 0.1, alpha: 0.24 },
    { hFrac: 0.12, alpha: 0.14 },
    { hFrac: 0.12, alpha: 0.07 },
  ];
  let aoY = 2 * tileSize;
  for (const band of aoBands) {
    const bh = Math.max(2, Math.round(tileSize * band.hFrac));
    ctx.fillStyle = `rgba(18, 22, 42, ${band.alpha})`;
    ctx.fillRect(0, aoY, w * tileSize, bh);
    aoY += bh;
  }

  // Subtle side-wall corner ambient occlusion & sculpted border trim
  const wallP = WALL_THEMES[room.wallTheme] ?? WALL_THEMES.sage;
  const borderW = Math.max(3, Math.round(tileSize * 0.08));
  ctx.fillStyle = 'rgba(18, 22, 42, 0.14)';
  ctx.fillRect(borderW, 0, borderW * 2, h * tileSize);
  ctx.fillRect(w * tileSize - borderW * 3, 0, borderW * 2, h * tileSize);

  ctx.fillStyle = wallP.baseboardDark;
  ctx.fillRect(0, 0, borderW, h * tileSize);
  ctx.fillRect(w * tileSize - borderW, 0, borderW, h * tileSize);
  ctx.fillRect(0, h * tileSize - borderW, w * tileSize, borderW);
}

function getBathroomFloorTile(variant: number): HTMLCanvasElement {
  const key = `ds-bath-floor:${variant}`;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const c = createOffscreen(TILE_SIZE, TILE_SIZE);
  const ctx = get2d(c);

  // Crisp cool-white & pale-slate ceramic checkerboard bathroom floor (2x2 16px tiles per 32x32 tile)
  const grout = '#b4c0cf';
  rect(ctx, 0, 0, 32, 32, grout);

  for (let gy = 0; gy < 2; gy++) {
    for (let gx = 0; gx < 2; gx++) {
      const sx = gx * 16;
      const sy = gy * 16;
      const isWhite = (gx + gy + variant) % 2 === 0;
      const base = isWhite ? '#eef3f8' : '#d2dce8';
      const hi = isWhite ? '#ffffff' : '#e4ecf5';
      const shade = isWhite ? '#dce4ee' : '#bdc9d9';

      rect(ctx, sx + 1, sy + 1, 14, 14, base);
      // Chamfered ceramic specular top-left bevel
      rect(ctx, sx + 1, sy + 1, 14, 1, hi);
      rect(ctx, sx + 1, sy + 1, 1, 14, hi);
      // Soft lower-right ceramic depth bevel
      rect(ctx, sx + 1, sy + 14, 14, 1, shade);
      rect(ctx, sx + 14, sy + 1, 1, 14, shade);
      // Subtle glossy ceramic diagonal glint
      rect(ctx, sx + 3, sy + 3, 4, 1, hi);
      rect(ctx, sx + 3, sy + 4, 2, 1, hi);
    }
  }

  tileCache.set(key, c);
  return c;
}

function getBathroomWallTile(theme: WallThemeId, row: 0 | 1): HTMLCanvasElement {
  const key = `ds-bath-wall:${theme}:${row}`;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const p = WALL_THEMES[theme] ?? WALL_THEMES.sky;
  const c = createOffscreen(TILE_SIZE, TILE_SIZE);
  const ctx = get2d(c);

  if (row === 0) {
    // Crisp sky-blue matte bathroom upper wall with white crown molding
    rect(ctx, 0, 0, 32, 32, p.upper);
    for (let x = 0; x < 32; x += 8) {
      rect(ctx, x, 6, 4, 26, p.stripe);
    }
    rect(ctx, 0, 0, 32, 1, DS_OUTLINES.slate);
    rect(ctx, 0, 1, 32, 1, '#ffffff');
    rect(ctx, 0, 2, 32, 2, '#e6eef7');
    rect(ctx, 0, 4, 32, 1, '#9fb0c4');
    rect(ctx, 0, 5, 32, 2, 'rgba(24, 32, 52, 0.14)');
  } else {
    // Upper paint seam + glossy white ceramic subway tile wainscoting + slate trim
    rect(ctx, 0, 0, 32, 7, p.upper);
    for (let x = 0; x < 32; x += 8) {
      rect(ctx, x, 0, 4, 7, p.stripe);
    }
    // Bullnose ceramic cap rail
    rect(ctx, 0, 6, 32, 1, '#96a7bd');
    rect(ctx, 0, 7, 32, 2, '#ffffff');
    rect(ctx, 0, 9, 32, 1, '#c3d0e0');

    // Glossy white subway tiles (3 staggered rows)
    rect(ctx, 0, 10, 32, 16, '#c4d0de');
    for (let tr = 0; tr < 3; tr++) {
      const ty = 10 + tr * 5;
      const stagger = tr % 2 === 0 ? 0 : 8;
      for (let tx = -8; tx < 32; tx += 16) {
        const bx = tx + stagger;
        rect(ctx, Math.max(0, bx + 1), ty + 1, 14, 4, '#f5f9fd');
        rect(ctx, Math.max(0, bx + 1), ty + 1, 14, 1, '#ffffff');
        rect(ctx, Math.max(0, bx + 1), ty + 4, 14, 1, '#e1eaf4');
      }
    }

    // Crisp cool-slate ceramic cove baseboard
    rect(ctx, 0, 26, 32, 1, '#8596ad');
    rect(ctx, 0, 27, 32, 1, '#d8e3f0');
    rect(ctx, 0, 28, 32, 2, '#62738a');
    rect(ctx, 0, 30, 32, 1, '#3c485c');
    rect(ctx, 0, 31, 32, 1, DS_OUTLINES.slate);
  }

  tileCache.set(key, c);
  return c;
}

/**
 * Renders Owen's cool white & pale-slate ceramic checkerboard bathroom floor
 * and glossy white subway-tile bathroom wainscoting (distinct from the oak bedroom).
 */
export function renderBathroomBackdrop(
  ctx: CanvasRenderingContext2D,
  room: RoomLayout,
  tileSize = TILE_SIZE
): void {
  const wallTop = getBathroomWallTile(room.wallTheme, 0);
  const wallBottom = getBathroomWallTile(room.wallTheme, 1);
  const floorA = getBathroomFloorTile(0);
  const floorB = getBathroomFloorTile(1);

  const w = room.width;
  const h = room.height;

  for (let x = 0; x < w; x++) {
    ctx.drawImage(wallTop, x * tileSize, 0, tileSize, tileSize);
    ctx.drawImage(wallBottom, x * tileSize, tileSize, tileSize, tileSize);
  }

  for (let y = 2; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tile = (x + y) % 2 === 0 ? floorA : floorB;
      ctx.drawImage(tile, x * tileSize, y * tileSize, tileSize, tileSize);
    }
  }

  // Soft DS ambient occlusion along base of back wall
  const aoBands: Array<{ hFrac: number; alpha: number }> = [
    { hFrac: 0.09, alpha: 0.2 },
    { hFrac: 0.11, alpha: 0.11 },
    { hFrac: 0.11, alpha: 0.05 },
  ];
  let aoY = 2 * tileSize;
  for (const band of aoBands) {
    const bh = Math.max(2, Math.round(tileSize * band.hFrac));
    ctx.fillStyle = `rgba(18, 26, 44, ${band.alpha})`;
    ctx.fillRect(0, aoY, w * tileSize, bh);
    aoY += bh;
  }

  // Clean architectural side-wall frame borders
  const borderW = Math.max(3, Math.round(tileSize * 0.08));
  ctx.fillStyle = 'rgba(18, 26, 44, 0.14)';
  ctx.fillRect(borderW, 0, borderW * 2, h * tileSize);
  ctx.fillRect(w * tileSize - borderW * 3, 0, borderW * 2, h * tileSize);

  ctx.fillStyle = '#3c485c';
  ctx.fillRect(0, 0, borderW, h * tileSize);
  ctx.fillRect(w * tileSize - borderW, 0, borderW, h * tileSize);
  ctx.fillRect(0, h * tileSize - borderW, w * tileSize, borderW);
}

/**
 * Renders tasteful architectural details on the visible back wall for non-North camera angles:
 * - `rot = 1` (East): minimalist white light switch plate + subtle wall outlet
 * - `rot = 2` (South): classic white 6-panel bedroom door with brass doorknob & molded trim
 * - `rot = 3` (West): clean minimalist wall cable-concealer trim framing the TV area
 */
export function renderWallDetails(
  ctx: CanvasRenderingContext2D,
  viewWidth: number,
  _wallTheme: WallThemeId,
  rotation: RoomRotation,
  tileSize = TILE_SIZE
): void {
  if (rotation === 0) return;

  const cacheKey = `ds-wall-detail:rot${rotation}:w${viewWidth}`;
  let overlay = staticSpriteCache.get(cacheKey);
  const wPx = viewWidth * TILE_SIZE;
  const hPx = 2 * TILE_SIZE;

  if (!overlay) {
    overlay = createOffscreen(wPx, hPx);
    const sctx = get2d(overlay);

    if (rotation === 1) {
      // East wall: clean minimalist white light-switch plate & subtle baseboard outlet
      const sx = Math.min(wPx - 20, Math.max(12, Math.floor(wPx * 0.84)));
      // Light switch plate on lower wallpaper / chair-rail area
      rect(sctx, sx + 1, 29, 7, 10, SHADOW_SOFT);
      outlinedRect(sctx, sx, 28, 7, 10, '#f5f8fc', '#52647d');
      rect(sctx, sx + 1, 29, 5, 1, '#ffffff');
      outlinedRect(sctx, sx + 2, 31, 3, 4, '#dfe6f0', '#6d7f99'); // toggle rocker
      px(sctx, sx + 3, 32, '#ffffff');

      // Subtle dual wall outlet near baseboard
      const ox = Math.max(10, Math.floor(wPx * 0.14));
      outlinedRect(sctx, ox, 50, 6, 8, '#f0f4fa', '#52647d');
      px(sctx, ox + 2, 52, '#3c495e');
      px(sctx, ox + 3, 52, '#3c495e');
      px(sctx, ox + 2, 55, '#3c495e');
      px(sctx, ox + 3, 55, '#3c495e');
    } else if (rotation === 2) {
      // South wall: classic white 6-panel bedroom door (inspired by Owen's video background!)
      const doorW = 34;
      const doorH = 54;
      const dx = Math.max(16, Math.floor(wPx * 0.18));
      const dy = hPx - doorH; // flush down to baseboard/floor line (y = 64)

      // Subtle door casing shadow
      rect(sctx, dx - 3, dy, doorW + 7, doorH, SHADOW_SOFT);
      // Molded white outer door casing frame
      outlinedRect(sctx, dx - 3, dy - 1, doorW + 6, doorH + 1, '#f4f7fb', '#47576e');
      rect(sctx, dx - 2, dy, doorW + 4, 2, '#ffffff');
      // Crisp pearl-white door slab
      outlinedRect(sctx, dx, dy + 2, doorW, doorH - 2, '#ffffff', '#687991');
      rect(sctx, dx + 1, dy + 3, doorW - 2, 2, '#ffffff');
      rect(sctx, dx + 1, dy + doorH - 3, doorW - 2, 2, '#dce4f0');

      // 6 sculpted recessed beveled door panels (2 columns x 3 rows)
      const panelRows: Array<[number, number]> = [
        [dy + 6, 10],
        [dy + 19, 15],
        [dy + 37, 13],
      ];
      for (const [py, ph] of panelRows) {
        for (const px0 of [dx + 4, dx + 18]) {
          rect(sctx, px0, py, 12, ph, '#c2cedf');
          rect(sctx, px0 + 1, py + 1, 11, ph - 1, '#ffffff');
          rect(sctx, px0 + 1, py + 1, 10, ph - 2, '#f0f4fa');
          rect(sctx, px0 + 2, py + 2, 8, ph - 4, '#f8fbff');
        }
      }

      // Warm brass/champagne doorknob + rosette plate on right stile
      outlinedRect(sctx, dx + doorW - 7, dy + 27, 5, 5, '#e6be5a', DS_OUTLINES.gold);
      rect(sctx, dx + doorW - 6, dy + 28, 2, 2, '#fff5bd');
      // Subtle wall light switch next to door
      outlinedRect(sctx, dx + doorW + 7, dy + 22, 6, 9, '#f5f8fc', '#52647d');
      rect(sctx, dx + doorW + 9, dy + 25, 2, 3, '#d6dfeb');
    } else if (rotation === 3) {
      // West wall: clean minimalist vertical wall cord cover & subtle outlet behind TV cabinet
      const tx = Math.floor(wPx * 0.42);
      rect(sctx, tx, 42, 4, 21, '#dbe6f2');
      rect(sctx, tx + 1, 42, 2, 21, '#f4f8fc');
      // Subtle minimalist wall shelf / framed art accent high on right of West wall
      const ax = Math.max(tx + 20, wPx - 38);
      if (ax + 24 < wPx - 4) {
        rect(sctx, ax + 1, 15, 22, 16, SHADOW_SOFT);
        outlinedRect(sctx, ax, 14, 22, 16, '#faf8f2', '#3c4a61');
        outlinedRect(sctx, ax + 2, 16, 18, 12, '#2d3b54', '#5c6e8a');
        rect(sctx, ax + 3, 17, 16, 4, '#5473a8');
        rect(sctx, ax + 3, 21, 16, 3, '#e69b73');
        rect(sctx, ax + 3, 24, 16, 3, '#395763');
      }
    }

    staticSpriteCache.set(cacheKey, overlay);
  }

  ctx.drawImage(overlay, 0, 0, viewWidth * tileSize, 2 * tileSize);
}

// ============================================================================
// 2.5D OBLIQUE GEN 4 DS FURNITURE SPRITES (32px per tile)
// ============================================================================

function drawAeronChairFront(ctx: CanvasRenderingContext2D): void {
  // Iconic graphite/matte-black Herman Miller Aeron tucked cleanly at center of Gilman desk (x = 38..58, y = 37..55)
  const frameOut = '#11151d';
  const rimHi = '#4c5669';
  const rimMid = '#2c3342';
  const meshDark = '#1c212b';
  const meshDot = '#2f3747';

  // 5-star rolling caster base & central pneumatic cylinder (y = 49..54)
  rect(ctx, 47, 48, 2, 5, '#252b38'); // central pneumatic cylinder
  rect(ctx, 41, 52, 14, 2, rimMid); // splayed horizontal star legs
  rect(ctx, 44, 51, 8, 2, frameOut);
  px(ctx, 40, 53, frameOut); // left caster wheel
  px(ctx, 44, 53, frameOut); // front-left caster wheel
  px(ctx, 48, 53, frameOut); // center caster wheel
  px(ctx, 51, 53, frameOut); // front-right caster wheel
  px(ctx, 55, 53, frameOut); // right caster wheel

  // Contoured graphite Pellicle mesh seat pan (x = 41..55, y = 46..49)
  outlinedRect(ctx, 41, 46, 14, 4, meshDark, frameOut);
  rect(ctx, 42, 47, 12, 1, rimHi); // contoured front seat rim
  for (let mx = 43; mx <= 53; mx += 2) {
    px(ctx, mx, 48, meshDot);
  }

  // Sleek curved black T-armrests on left & right (x = 38..41 and x = 55..58)
  outlinedRect(ctx, 38, 42, 4, 3, rimMid, frameOut);
  rect(ctx, 39, 43, 2, 1, rimHi);
  rect(ctx, 39, 45, 2, 3, frameOut); // T-stem
  outlinedRect(ctx, 54, 42, 4, 3, rimMid, frameOut);
  rect(ctx, 55, 43, 2, 1, rimHi);
  rect(ctx, 55, 45, 2, 3, frameOut); // T-stem

  // Rounded-contour graphite Pellicle mesh backrest (x = 40..56, y = 37..47)
  roundedOutlinedRect(ctx, 40, 37, 16, 10, meshDark, frameOut);
  rect(ctx, 42, 38, 12, 1, rimHi); // curved top silver-graphite specular rim
  rect(ctx, 41, 39, 1, 7, rimMid);
  rect(ctx, 54, 39, 1, 7, rimMid);
  // Subtle woven Pellicle mesh texture
  for (let my = 40; my <= 44; my += 2) {
    for (let mx = 43; mx <= 52; mx += 2) {
      px(ctx, mx, my, meshDot);
    }
  }
  // Signature horizontal PostureFit / lumbar support bar across lower back!
  rect(ctx, 42, 43, 12, 2, '#3d4657');
  rect(ctx, 43, 43, 10, 1, '#58647a');
}

function drawDeskPc(ctx: CanvasRenderingContext2D, _animFrame: number): void {
  // 96x56 (3x1 floor tile footprint + 24px top overhang so the desktop back edge sits FLUSH on the North wall!)
  // Floor tile row y=2 begins at y_sprite = 24 and ends at y_sprite = 55;
  // Dual matte-black monitors with silver HP-style bottom chins + pink sticky note Easter egg,
  // stealth 65% mechanical keyboard, and iconic Herman Miller Aeron chair!
  const frameOut = '#12161e';
  const metalBase = '#232934';
  const metalMid = '#2f3746';
  const metalHi = '#475266';
  const deskSurface = '#262d38';
  const deskGrain = '#303947';
  const deskBevelTop = '#444f63';
  const deskFrontEdge = '#1b2029';
  const woodOut = DS_OUTLINES.wood;

  // Grounded ambient occlusion shadow under wide T-feet & Aeron caster base
  fillOval(ctx, 11, 52, 9, 2, SHADOW_AO);
  fillOval(ctx, 84, 52, 9, 2, SHADOW_AO);
  fillOval(ctx, 48, 53, 11, 2, SHADOW_SOFT);

  // --- WIDE BLACK T-STYLE DUAL-COLUMN STANDING DESK STEEL FRAME (y = 35..53) ---
  outlinedRect(ctx, 13, 36, 70, 5, '#1f2530', frameOut);
  rect(ctx, 14, 37, 68, 1, '#3b4557');
  rect(ctx, 62, 40, 2, 4, '#181c24');
  rect(ctx, 64, 43, 5, 1, '#181c24');

  // Left telescoping vertical steel column + T-style horizontal base foot (x = 5..18)
  outlinedRect(ctx, 8, 35, 7, 9, metalMid, frameOut);
  rect(ctx, 9, 36, 2, 7, metalHi);
  outlinedRect(ctx, 9, 43, 5, 8, metalBase, frameOut);
  rect(ctx, 10, 44, 1, 6, '#3d4759');
  rect(ctx, 8, 42, 7, 2, '#171b24');
  roundedOutlinedRect(ctx, 5, 49, 13, 4, metalMid, frameOut);
  rect(ctx, 6, 50, 11, 1, metalHi);
  rect(ctx, 6, 52, 3, 1, '#10131a');
  rect(ctx, 14, 52, 3, 1, '#10131a');

  // Right telescoping vertical steel column + T-style horizontal base foot (x = 78..91)
  outlinedRect(ctx, 81, 35, 7, 9, metalMid, frameOut);
  rect(ctx, 82, 36, 2, 7, metalHi);
  outlinedRect(ctx, 82, 43, 5, 8, metalBase, frameOut);
  rect(ctx, 83, 44, 1, 6, '#3d4759');
  rect(ctx, 81, 42, 7, 2, '#171b24');
  roundedOutlinedRect(ctx, 78, 49, 13, 4, metalMid, frameOut);
  rect(ctx, 79, 50, 11, 1, metalHi);
  rect(ctx, 79, 52, 3, 1, '#10131a');
  rect(ctx, 87, 52, 3, 1, '#10131a');

  // Compact matte-black PC tower tucked cleanly inside right standing bay (x = 67..78, y = 40..53)
  outlinedRect(ctx, 67, 40, 11, 13, '#202631', frameOut);
  rect(ctx, 68, 41, 9, 1, '#3d4759');
  rect(ctx, 69, 43, 7, 6, '#171c24');
  for (let vy = 44; vy < 49; vy += 2) {
    rect(ctx, 70, vy, 5, 1, '#2a3240');
  }
  px(ctx, 69, 50, '#57e396'); // steady power LED
  px(ctx, 71, 50, '#6be0ff'); // steady activity LED

  // Iconic graphite Herman Miller Aeron desk chair centered underneath!
  drawAeronChairFront(ctx);

  // Tiny side bag / headphone hook mounted on outer-left desktop edge
  rect(ctx, 1, 34, 3, 2, '#4a566b');
  rect(ctx, 1, 35, 2, 4, frameOut);
  outlinedRect(ctx, 0, 38, 4, 4, '#343e4f', frameOut);
  px(ctx, 1, 39, '#5c6b82');

  // --- SPACIOUS 96PX MATTE-BLACK STANDING DESKTOP (Back edge at y = 22, FLUSH on North wall line y = 24!) ---
  roundedOutlinedRect(ctx, 2, 22, 92, 15, deskSurface, frameOut);
  rect(ctx, 4, 23, 88, 2, deskBevelTop);
  rect(ctx, 4, 25, 88, 9, deskSurface);
  rect(ctx, 8, 27, 13, 1, deskGrain);
  rect(ctx, 74, 27, 13, 1, deskGrain);
  rect(ctx, 11, 31, 9, 1, deskGrain);
  outlinedRect(ctx, 24, 24, 5, 2, '#141820', '#3d4657');
  outlinedRect(ctx, 68, 24, 5, 2, '#141820', '#3d4657');
  rect(ctx, 3, 34, 90, 2, deskFrontEdge);
  rect(ctx, 4, 34, 88, 1, '#394254');
  rect(ctx, 3, 36, 90, 1, frameOut);

  // --- DIGITAL HEIGHT-ADJUSTMENT KEYPAD (Front-Right Underside Edge, x = 76..89, y = 35..41) ---
  outlinedRect(ctx, 76, 35, 13, 6, '#1c212b', frameOut);
  rect(ctx, 77, 36, 11, 1, '#3a4457');
  rect(ctx, 78, 37, 5, 3, '#101a24');
  rect(ctx, 79, 38, 1, 2, '#78f2ff');
  rect(ctx, 81, 38, 2, 1, '#c9fbff');
  px(ctx, 81, 39, '#5cd2e6');
  px(ctx, 85, 37, '#93a6c2');
  px(ctx, 87, 37, '#93a6c2');
  px(ctx, 85, 39, '#6d7f9c');
  px(ctx, 87, 39, '#6d7f9c');

  // --- COZY REAL WORKSTATION SETUP ON BLACK DESKTOP ---
  // Wide extended dark stitched desk mat (x = 23..73, y = 27..34)
  outlinedRect(ctx, 23, 27, 51, 7, '#1b2029', '#323a4a');

  // Tiny potted desk succulent on far-left corner (clears corkboard cleanly!)
  outlinedRect(ctx, 6, 22, 8, 6, '#d97855', woodOut);
  rect(ctx, 7, 23, 6, 1, '#f09c7a');
  rect(ctx, 7, 19, 6, 4, '#3d9960');
  rect(ctx, 8, 18, 4, 2, '#6fd48c');
  px(ctx, 9, 19, '#a6f0b8');

  // Compact matte-black studio speakers flanking the dual monitors (x = 16..22 & x = 73..79)
  const drawSpeaker = (sx: number) => {
    roundedOutlinedRect(ctx, sx, 16, 7, 11, '#202633', frameOut);
    rect(ctx, sx + 1, 17, 5, 1, '#434f66');
    rect(ctx, sx + 2, 19, 3, 2, '#343e52');
    px(ctx, sx + 3, 19, '#7a8ba8');
    outlinedRect(ctx, sx + 1, 21, 5, 5, '#2b3342', '#141821');
    rect(ctx, sx + 2, 22, 3, 3, '#191f2b');
    px(ctx, sx + 3, 23, '#556580');
  };
  drawSpeaker(16);
  drawSpeaker(73);

  // --- DUAL MATTE-BLACK MONITORS WITH SILVER HP-STYLE BOTTOM CHINS + PINK STICKY NOTE ---
  // Left monitor (x = 25..46, y = 7..22) & Right monitor (x = 49..70, y = 7..22)
  // Top edge at y_sprite = 7 (y_world = 47) leaves 8 full logical px of sky-blue wall below Doberman art (y_world = 39)!
  const drawSilverChinMonitor = (mx: number, isRight: boolean) => {
    // Sleek dark-graphite stand base & neck
    roundedOutlinedRect(ctx, mx + 6, 24, 10, 3, '#2b3342', frameOut);
    rect(ctx, mx + 8, 25, 6, 1, '#4d5970');
    outlinedRect(ctx, mx + 9, 21, 4, 4, '#232936', frameOut);

    // Slim matte-black bezel housing (22x16)
    roundedOutlinedRect(ctx, mx, 7, 22, 16, '#1f2532', frameOut);
    rect(ctx, mx + 2, 8, 18, 1, '#4a566e'); // top bezel specular edge

    // Sleek dark-slate softly glowing screen glass (x: mx+1..mx+20, y: 9..19)
    rect(ctx, mx + 1, 9, 20, 11, '#1a2f42');
    rect(ctx, mx + 2, 10, 18, 9, '#244761');

    if (!isRight) {
      // Left screen: calm dark-mode code & quest lines
      rect(ctx, mx + 3, 11, 16, 2, '#3d7c99');
      rect(ctx, mx + 3, 14, 10, 1, '#9debd6');
      rect(ctx, mx + 3, 16, 13, 1, '#c9eefc');
      rect(ctx, mx + 3, 18, 8, 1, '#f2d98d');
      rect(ctx, mx + 14, 14, 2, 1, '#ffe999'); // steady cursor highlight
    } else {
      // Right screen: calm assistant dashboard & status tiles
      rect(ctx, mx + 3, 11, 10, 7, '#2d5c78');
      rect(ctx, mx + 3, 11, 10, 2, '#53a5bd');
      rect(ctx, mx + 4, 14, 7, 1, '#c8f5ff');
      rect(ctx, mx + 4, 16, 6, 1, '#9debd6');
      rect(ctx, mx + 14, 11, 5, 7, '#1d3c52');
      rect(ctx, mx + 15, 12, 3, 2, '#6be0c2');
      rect(ctx, mx + 15, 15, 3, 2, '#4c8fb0');
    }

    // Iconic silver HP-style bottom chin strip (y = 20..21)
    rect(ctx, mx + 1, 20, 20, 2, '#b8c2ce');
    rect(ctx, mx + 2, 20, 18, 1, '#dce3ec'); // brushed silver specular highlight
    rect(ctx, mx + 1, 21, 20, 1, '#8d99a8'); // lower silver bevel
    px(ctx, mx + 19, 21, '#58c996'); // steady subtle power dot
  };

  drawSilverChinMonitor(25, false);
  drawSilverChinMonitor(49, true);

  // Tiny cute pink sticky note Easter egg on the bottom-left bezel of the right monitor!
  rect(ctx, 49, 19, 3, 3, '#f29cb3');
  px(ctx, 49, 19, '#ffc7d7');
  px(ctx, 51, 21, '#d1738d');

  // Stealth all-black compact 60%/65% mechanical keyboard (x = 37..58, y = 28..33)
  outlinedRect(ctx, 37, 28, 22, 5, '#1e232d', '#10131a');
  rect(ctx, 38, 29, 20, 1, '#31394a');
  for (let kx = 39; kx <= 56; kx += 2) {
    px(ctx, kx, 30, '#3a4354');
    px(ctx, kx, 31, '#2d3545');
  }
  rect(ctx, 43, 32, 9, 1, '#31394a'); // stealth matte spacebar

  // Wireless matte-black ergonomic mouse (x = 62..67, y = 28..33)
  roundedOutlinedRect(ctx, 62, 28, 6, 5, '#252b38', frameOut);
  rect(ctx, 63, 29, 4, 1, '#444f63');
  px(ctx, 65, 29, '#697994');

  // Ceramic cream coffee mug on far right (steam origin in sprite: x=85, y=20 -> floor tile y=-4!)
  outlinedRect(ctx, 81, 21, 8, 8, '#f7f2e6', DS_OUTLINES.ceramic);
  rect(ctx, 82, 22, 6, 2, '#5c321c');
  px(ctx, 83, 22, '#8c5334');
  rect(ctx, 82, 24, 6, 4, '#faf6ec');
  rect(ctx, 82, 27, 6, 1, '#d1c7b4');
  rect(ctx, 89, 23, 2, 4, DS_OUTLINES.ceramic);
  rect(ctx, 89, 24, 1, 2, '#f7f2e6');
}

function drawJournalDesk(ctx: CanvasRenderingContext2D): void {
  // 32x32 (1x1 tile) — Polished nightstand + open leather journal + fountain pen
  const woodOut = DS_OUTLINES.wood;

  fillOval(ctx, 16, 28, 12, 3, SHADOW_AO);

  // Carved legs & lower shelf
  rect(ctx, 5, 24, 3, 5, woodOut);
  rect(ctx, 6, 24, 1, 4, '#7a4829');
  rect(ctx, 24, 24, 3, 5, woodOut);
  rect(ctx, 25, 24, 1, 4, '#7a4829');

  // Cabinet front face + chamfered drawer
  outlinedRect(ctx, 4, 13, 24, 14, '#965c36', woodOut);
  rect(ctx, 5, 14, 22, 2, '#6b3e22'); // under-top cast shadow
  outlinedRect(ctx, 7, 17, 18, 7, '#b57447', woodOut);
  rect(ctx, 8, 18, 16, 1, '#d19260');
  rect(ctx, 8, 22, 16, 1, '#854e2b');
  // Brass knob
  outlinedRect(ctx, 14, 19, 4, 3, '#f2c152', DS_OUTLINES.gold);
  px(ctx, 15, 20, '#fff7c4');

  // Beveled tabletop
  roundedOutlinedRect(ctx, 2, 4, 28, 12, '#c98850', woodOut);
  rect(ctx, 4, 5, 24, 2, '#e6b17a');
  rect(ctx, 3, 14, 26, 1, '#945a32');

  // Open saddle-leather journal with shaded curved pages
  outlinedRect(ctx, 5, 5, 19, 10, '#6e3726', woodOut);
  // Page stack thickness along bottom
  rect(ctx, 6, 13, 8, 1, '#d6c8ad');
  rect(ctx, 15, 13, 8, 1, '#c7b89b');
  // Left & right curved cream pages
  rect(ctx, 6, 6, 8, 7, '#fdf8eb');
  rect(ctx, 15, 6, 8, 7, '#f5ecd6');
  rect(ctx, 13, 6, 1, 7, '#d9ccb2'); // center gutter shadow
  rect(ctx, 14, 6, 1, 7, '#9e8e75');
  // Fine handwritten ink lines
  rect(ctx, 7, 8, 5, 1, '#6b6578');
  rect(ctx, 7, 10, 4, 1, '#878094');
  rect(ctx, 16, 8, 5, 1, '#6b6578');
  rect(ctx, 16, 10, 6, 1, '#878094');
  rect(ctx, 16, 12, 4, 1, '#a19aad');
  // Crimson satin bookmark ribbon draping over desk front
  rect(ctx, 14, 13, 2, 5, '#d44848');
  px(ctx, 14, 17, '#9c2d2d');

  // Fountain pen with gleaming gold nib
  rect(ctx, 25, 6, 2, 7, '#2d4066');
  px(ctx, 25, 6, '#5f7ab0');
  px(ctx, 25, 13, '#f2c152');
  px(ctx, 26, 13, '#d99e32');
}

function drawCorkboard(ctx: CanvasRenderingContext2D): void {
  // 64x32 (2x1 wall tiles) — Beveled frame, stippled cork, polaroids, sticky notes, twine
  const woodOut = DS_OUTLINES.wood;

  // Soft cast wall drop shadow
  rect(ctx, 4, 29, 57, 3, SHADOW_AO);
  rect(ctx, 60, 4, 2, 26, SHADOW_SOFT);

  // Sculpted beveled oak frame
  roundedOutlinedRect(ctx, 2, 2, 59, 28, '#9c6238', woodOut);
  rect(ctx, 4, 3, 55, 2, '#c48654'); // top bevel highlight
  rect(ctx, 4, 27, 55, 2, '#734424'); // bottom bevel shadow
  // Inner cork recessed border
  outlinedRect(ctx, 5, 5, 53, 22, '#c9935c', '#6e4223');
  rect(ctx, 6, 6, 51, 2, '#a87442'); // top inner frame shadow

  // Rich stippled cork grain
  const speckles: Array<[number, number, string]> = [
    [8, 10, '#ad7845'],
    [13, 23, '#ad7845'],
    [22, 9, '#dfa972'],
    [28, 22, '#ad7845'],
    [35, 10, '#dfa972'],
    [43, 24, '#ad7845'],
    [51, 9, '#ad7845'],
    [54, 19, '#dfa972'],
    [19, 17, '#b57f4c'],
    [47, 14, '#b57f4c'],
  ];
  for (const [sx, sy, col] of speckles) {
    rect(ctx, sx, sy, 2, 1, col);
  }

  // Twine string connecting pins
  ctx.fillStyle = '#ede2cc';
  for (let i = 0; i < 16; i++) {
    px(ctx, 14 + i, 10 + Math.round(Math.sin((i / 16) * Math.PI) * 3), '#ede2cc');
    px(ctx, 32 + i, 11 + Math.round(Math.sin((i / 16) * Math.PI) * 2), '#ede2cc');
  }

  // Polaroid 1: Sunset mountain peak (left)
  rect(ctx, 9, 10, 14, 14, 'rgba(40, 24, 14, 0.25)'); // shadow
  outlinedRect(ctx, 8, 8, 14, 14, '#faf8f2', '#4d3a2c');
  rect(ctx, 10, 10, 10, 4, '#eb8a6c');
  rect(ctx, 10, 14, 10, 4, '#568a6a');
  rect(ctx, 12, 12, 4, 2, '#627aa8'); // tiny mountain peak
  px(ctx, 17, 11, '#fff3a8'); // tiny sun
  // Glossy red pushpin
  outlinedRect(ctx, 13, 6, 4, 4, '#e04f4f', '#5c1d1d');
  px(ctx, 14, 7, '#ffadad');

  // Pastel yellow sticky note (center-left)
  rect(ctx, 25, 10, 12, 11, 'rgba(40, 24, 14, 0.22)');
  rect(ctx, 24, 9, 12, 11, '#fae382');
  rect(ctx, 24, 18, 12, 2, '#e3c654'); // curled shadow bottom
  rect(ctx, 26, 12, 8, 1, '#8c763e');
  rect(ctx, 26, 14, 6, 1, '#8c763e');
  rect(ctx, 26, 16, 7, 1, '#a68d4e');
  outlinedRect(ctx, 28, 7, 4, 4, '#4c94d9', '#1e4266');
  px(ctx, 29, 8, '#b3dcff');

  // Color swatch strip (center-bottom)
  outlinedRect(ctx, 20, 21, 14, 5, '#faf6ed', '#594230');
  rect(ctx, 21, 22, 3, 3, '#e06a58');
  rect(ctx, 24, 22, 3, 3, '#f0be4d');
  rect(ctx, 27, 22, 3, 3, '#52a878');
  rect(ctx, 30, 22, 3, 3, '#5c94cf');

  // Mint pastel note
  rect(ctx, 38, 15, 9, 9, 'rgba(40, 24, 14, 0.2)');
  rect(ctx, 37, 14, 9, 9, '#b8ebd4');
  rect(ctx, 37, 21, 9, 2, '#8cc9ad');
  rect(ctx, 39, 17, 5, 1, '#44705c');
  rect(ctx, 39, 19, 4, 1, '#44705c');

  // Polaroid 2: Starry night sky (right)
  rect(ctx, 44, 10, 13, 14, 'rgba(40, 24, 14, 0.25)');
  outlinedRect(ctx, 43, 8, 13, 14, '#faf8f2', '#4d3a2c');
  rect(ctx, 45, 10, 9, 7, '#273a6b');
  rect(ctx, 45, 15, 9, 2, '#3a548f');
  px(ctx, 47, 11, '#fff8c4');
  px(ctx, 51, 12, '#b8d4ff');
  px(ctx, 49, 14, '#ffffff');
  outlinedRect(ctx, 48, 6, 4, 4, '#f0be4d', DS_OUTLINES.gold);
  px(ctx, 49, 7, '#fff7c4');
}

function drawBed(ctx: CanvasRenderingContext2D): void {
  // 64x64 (2x2 tiles) — Quilted Gen 4 HGSS cozy bed rotated 90° sideways flush against the RIGHT wall!
  // Headboard + pillows flush on RIGHT edge (+X), duvet + footboard extending LEFT (-X) facing the TV cabinet!
  const woodOut = DS_OUTLINES.wood;
  const fabOut = DS_OUTLINES.fabric;

  // Grounded under-bed shadow beneath the sideways frame
  rect(ctx, 4, 57, 56, 5, SHADOW_AO);
  rect(ctx, 2, 59, 60, 4, SHADOW_SOFT);

  // --- RIGHT EDGE: Sculpted Rounded Mahogany Headboard flush against East Wall (x = 49..62) ---
  roundedOutlinedRect(ctx, 50, 3, 12, 56, '#9e6038', woodOut);
  rect(ctx, 52, 4, 3, 54, '#c48352'); // crisp vertical inner highlight
  rect(ctx, 58, 4, 3, 54, '#7a4524'); // wall-side shadow
  outlinedRect(ctx, 53, 10, 6, 42, '#874f2c', '#5e341b'); // recessed wood panel
  rect(ctx, 54, 11, 2, 40, '#ad6e44');
  // Headboard finial corner posts (top-right & bottom-right)
  roundedOutlinedRect(ctx, 51, 1, 11, 7, '#bd7c4c', woodOut);
  rect(ctx, 53, 2, 7, 2, '#e0a470');
  roundedOutlinedRect(ctx, 51, 52, 11, 9, '#bd7c4c', woodOut);
  rect(ctx, 53, 53, 7, 2, '#e0a470');

  // --- MATTRESS & CRISP SHEET BASE (x = 8..52, y = 5..57) ---
  outlinedRect(ctx, 8, 5, 44, 52, '#f7f4eb', woodOut);
  rect(ctx, 48, 6, 3, 50, '#ded9cc'); // soft shadow cast by right headboard onto mattress

  // --- FLUFFY VERTICAL DOUBLE PILLOWS tucked against the right headboard (x = 36..50) ---
  // Upper pillow
  roundedOutlinedRect(ctx, 36, 8, 14, 21, '#ffffff', '#7e8da8');
  rect(ctx, 37, 9, 4, 19, '#ffffff');
  rect(ctx, 45, 9, 4, 19, '#dce4f2');
  rect(ctx, 41, 12, 3, 13, '#eef3fa'); // soft middle pillow crease
  // Lower pillow
  roundedOutlinedRect(ctx, 36, 31, 14, 22, '#ffffff', '#7e8da8');
  rect(ctx, 37, 32, 4, 20, '#ffffff');
  rect(ctx, 45, 32, 4, 20, '#dce4f2');
  rect(ctx, 41, 35, 3, 14, '#eef3fa');

  // --- FOLDED CREAM TOP-SHEET CUFF running vertically (x = 30..37, y = 6..56) ---
  outlinedRect(ctx, 30, 6, 7, 50, '#faf4e6', '#9e8f7b');
  rect(ctx, 31, 7, 2, 48, '#ffffff');
  rect(ctx, 34, 7, 2, 48, '#e3d6bc');

  // --- PLUSH QUILTED TERRACOTTA-CRIMSON DUVET extending LEFT toward TV cabinet (x = 8..31) ---
  outlinedRect(ctx, 8, 5, 23, 52, '#cf5148', fabOut);
  rect(ctx, 9, 6, 21, 4, '#e87266'); // top puffy sunlit duvet edge
  rect(ctx, 9, 10, 21, 39, '#d6584e');
  rect(ctx, 9, 49, 21, 7, '#a83a34'); // lower front-side drapery shadow

  // Subtle cozy plaid & quilt stitching oriented cleanly along sideways bed
  for (let y = 14; y < 52; y += 11) {
    rect(ctx, 9, y, 21, 2, '#bd463e');
    rect(ctx, 9, y + 2, 21, 1, '#e36f64');
  }
  rect(ctx, 16, 6, 2, 50, '#bd463e');
  rect(ctx, 23, 6, 2, 50, '#b33f38');
  // Gold embroidered accent trim running vertically along the cream cuff edge
  for (let y = 8; y < 54; y += 4) {
    rect(ctx, 28, y, 1, 2, '#f5d284');
  }
  // Soft vertical foot-end drape shadow
  rect(ctx, 9, 6, 3, 50, 'rgba(66, 20, 24, 0.18)');

  // --- LEFT EDGE: Sculpted Wooden Footboard facing straight LEFT across from TV cabinet (x = 2..10) ---
  roundedOutlinedRect(ctx, 2, 5, 9, 53, '#945832', woodOut);
  rect(ctx, 4, 6, 2, 51, '#bf7e4e');
  rect(ctx, 8, 6, 2, 51, '#6e3e20');
  // Footboard corner posts (top-left & bottom-left)
  roundedOutlinedRect(ctx, 1, 3, 9, 8, '#b57446', woodOut);
  rect(ctx, 3, 4, 5, 2, '#dba06e');
  roundedOutlinedRect(ctx, 1, 51, 9, 10, '#b57446', woodOut);
  rect(ctx, 3, 52, 5, 2, '#dba06e');
}

function drawBookshelf(ctx: CanvasRenderingContext2D, animFrame: number): void {
  // 64x64 (2x2 tiles) — Tall shadowed bookcase + colorful books + calico cat + spinning vinyl turntable!
  const woodOut = DS_OUTLINES.wood;

  rect(ctx, 4, 58, 56, 5, SHADOW_AO);

  // Main walnut bookcase body
  outlinedRect(ctx, 4, 11, 56, 49, '#7d4a2d', woodOut);
  // Sculpted top cornice & side pilasters
  roundedOutlinedRect(ctx, 2, 9, 60, 6, '#9e623d', woodOut);
  rect(ctx, 4, 10, 56, 2, '#c48456');
  rect(ctx, 5, 15, 3, 44, '#945a38'); // left pilaster
  rect(ctx, 56, 15, 3, 44, '#6b3d24'); // right pilaster
  // Base plinth
  rect(ctx, 5, 56, 54, 3, '#633720');

  // --- TOP SHELF: Detailed Wooden Vinyl Turntable (left) + Trailing Succulent (right) ---
  outlinedRect(ctx, 6, 1, 27, 12, '#bd7e4c', woodOut);
  rect(ctx, 7, 2, 25, 2, '#dba06e');
  rect(ctx, 8, 4, 23, 7, '#272a38'); // platter deck
  // Spinning vinyl record with specular glint
  fillOval(ctx, 16, 7, 6, 3, '#171822');
  const spinPhase = Math.floor(animFrame / 8) % 4;
  const glintX = spinPhase === 0 ? 13 : spinPhase === 1 ? 15 : spinPhase === 2 ? 18 : 16;
  const glintY = spinPhase % 2 === 0 ? 6 : 8;
  rect(ctx, glintX, glintY, 2, 1, '#5d6682'); // glossy spinning glint
  rect(ctx, 15, 6, 3, 2, '#e05f55'); // crimson center label
  px(ctx, 16, 7, '#faf3e0'); // spindle
  // Metallic tonearm
  rect(ctx, 26, 4, 2, 6, '#cfd9e8');
  rect(ctx, 23, 8, 4, 1, '#aebcd1');
  px(ctx, 22, 8, '#f0be4d'); // cartridge needle

  // Trailing potted plant on top right
  outlinedRect(ctx, 45, 3, 12, 8, '#cf714e', woodOut);
  rect(ctx, 46, 4, 10, 2, '#eb9673');
  rect(ctx, 45, 0, 12, 4, '#3d945b');
  rect(ctx, 47, 0, 8, 2, '#72d18c');
  // Cute trailing vine leaf hanging over edge
  rect(ctx, 55, 6, 3, 5, '#4aa869');
  px(ctx, 56, 11, '#72d18c');

  // --- 3 DEEPLY SHADOWED BOOK SHELVES ---
  const shelfYs = [17, 30, 43];
  const shelvesData: Array<Array<{ w: number; h: number; col: string; tilt?: boolean }>> = [
    [
      { w: 5, h: 10, col: '#d4524a' },
      { w: 4, h: 9, col: '#4a85c2' },
      { w: 6, h: 10, col: '#e8b84a' },
      { w: 4, h: 8, col: '#4ea16c' },
      { w: 5, h: 10, col: '#8c5eb0' },
      { w: 5, h: 9, col: '#de834e' },
      { w: 4, h: 10, col: '#439696' },
      { w: 5, h: 8, col: '#c75878' },
      { w: 6, h: 9, col: '#5570a8' },
    ],
    [
      { w: 5, h: 9, col: '#4da36d' },
      { w: 4, h: 10, col: '#e8be56' },
      { w: 5, h: 9, col: '#4e6ea6' },
      { w: 5, h: 10, col: '#cf5e4c' },
      { w: 4, h: 8, col: '#84599c' },
      // Gap for cute miniature calico cat figurine!
      { w: 0, h: 0, col: 'CAT' },
      { w: 5, h: 10, col: '#5aa89a' },
      { w: 5, h: 9, col: '#cf7444' },
      { w: 5, h: 10, col: '#4a7a5c' },
    ],
    [
      { w: 6, h: 10, col: '#4b74a8' },
      { w: 5, h: 9, col: '#c95555' },
      { w: 5, h: 10, col: '#e3a24b' },
      { w: 4, h: 8, col: '#479670' },
      { w: 6, h: 10, col: '#7f5fa1' },
      { w: 5, h: 9, col: '#d67660' },
      { w: 5, h: 10, col: '#528eb3' },
      { w: 6, h: 8, col: '#b35476' },
    ],
  ];

  shelfYs.forEach((sy, sIdx) => {
    // Deep recessed shelf back shadow
    rect(ctx, 8, sy, 48, 10, '#361e14');
    rect(ctx, 8, sy, 48, 2, '#24120c');
    // Shelf wood ledge with top highlight
    rect(ctx, 7, sy + 10, 50, 3, '#a66840');
    rect(ctx, 7, sy + 10, 50, 1, '#c9885b');
    rect(ctx, 7, sy + 12, 50, 1, '#5e341c');

    let bx = 9;
    for (const book of shelvesData[sIdx]) {
      if (book.col === 'CAT') {
        // Tiny adorable pixel cat figurine sitting on shelf 2!
        const cx = bx + 2;
        const cy = sy + 3;
        outlinedRect(ctx, cx, cy + 2, 7, 5, '#faf3e3', woodOut);
        rect(ctx, cx + 1, cy, 2, 2, '#e08b4c'); // left ear
        rect(ctx, cx + 4, cy, 2, 2, '#3d3342'); // right ear
        px(ctx, cx + 2, cy + 4, DS_OUTLINES.ink);
        px(ctx, cx + 4, cy + 4, DS_OUTLINES.ink);
        bx += 11;
        continue;
      }
      if (bx + book.w > 55) break;
      const by = sy + (10 - book.h);
      rect(ctx, bx, by, book.w, book.h, book.col);
      // Spine left highlight & right shadow
      rect(ctx, bx, by, 1, book.h, warmHighlightHex(book.col, 0.28));
      rect(ctx, bx + book.w - 1, by, 1, book.h, coolShadowHex(book.col, 0.35));
      // Gold decorative spine band
      if (book.h >= 9) {
        rect(ctx, bx + 1, by + 2, book.w - 2, 1, '#f7e4b2');
        rect(ctx, bx + 1, by + book.h - 2, book.w - 2, 1, 'rgba(255,244,210,0.45)');
      }
      bx += book.w + 1;
    }
  });
}

function drawWindow(
  ctx: CanvasRenderingContext2D,
  ambient: AmbientState,
  resolvedTime: ResolvedTimeOfDay,
  animFrame: number
): void {
  // 64x32 (2x1 wall tiles) — Deeply recessed DS window + draped curtains + sill plant + dynamic sky
  const effectiveTime: ResolvedTimeOfDay =
    ambient.weather === 'clear_night' ? 'night' : resolvedTime;
  const lighting = TIME_OF_DAY_LIGHTING[effectiveTime];
  const isRain = ambient.weather === 'rain';
  const woodOut = DS_OUTLINES.wood;

  // Cast shadow beneath window sill
  rect(ctx, 2, 29, 60, 3, SHADOW_AO);

  // Outer sculpted window casing
  roundedOutlinedRect(ctx, 4, 1, 56, 26, '#f2ead9', DS_OUTLINES.slate);
  rect(ctx, 6, 2, 52, 2, '#ffffff');
  // Deeply recessed inner jamb
  outlinedRect(ctx, 7, 4, 50, 21, '#c4b89e', '#5d6b80');

  // --- LAYERED DYNAMIC SKY (x: 8..55, y: 5..23) ---
  const skyTop = isRain ? '#42556b' : lighting.skyTop;
  const skyMid = isRain ? '#5b718a' : lighting.skyMid;
  const skyBot = isRain ? '#7c93ad' : lighting.skyBottom;

  rect(ctx, 8, 5, 48, 6, skyTop);
  rect(ctx, 8, 11, 48, 7, skyMid);
  rect(ctx, 8, 18, 48, 6, skyBot);

  if (effectiveTime === 'night' && !isRain) {
    // Soft moon halo + crescent moon
    fillOval(ctx, 43, 10, 5, 4, lighting.celestialHalo);
    rect(ctx, 41, 7, 5, 5, lighting.celestialColor);
    rect(ctx, 44, 7, 3, 4, skyTop);
    // Calm, steady glowing night stars
    const stars: Array<[number, number, string, boolean]> = [
      [14, 7, '#eef4ff', true],
      [22, 10, '#c8d9fa', false],
      [28, 7, '#fff6cc', true],
      [35, 11, '#b8ccf2', false],
      [18, 14, '#c8d9fa', false],
      [48, 14, '#eef4ff', false],
      [31, 15, '#b8ccf2', false],
    ];
    for (const [sx, sy, col, hasSoftHalo] of stars) {
      px(ctx, sx, sy, col);
      if (hasSoftHalo) {
        px(ctx, sx - 1, sy, 'rgba(220, 234, 255, 0.28)');
        px(ctx, sx + 1, sy, 'rgba(220, 234, 255, 0.28)');
      }
    }
  } else if (!isRain) {
    // Sun with soft halo
    const sunX = effectiveTime === 'evening' ? 20 : effectiveTime === 'morning' ? 42 : 36;
    const sunY = effectiveTime === 'evening' ? 16 : effectiveTime === 'morning' ? 13 : 9;
    fillOval(ctx, sunX + 2, sunY + 2, 6, 5, lighting.celestialHalo);
    rect(ctx, sunX, sunY, 5, 5, lighting.celestialColor);
    rect(ctx, sunX + 1, sunY + 1, 3, 3, '#ffffff');

    // Multi-tone drifting fluffy DS clouds
    const drift = Math.floor(animFrame / 36) % 48;
    const drawCloud = (cxRaw: number, cy: number, w: number) => {
      const cx = 8 + (cxRaw % 40);
      rect(ctx, cx, cy + 2, w, 2, lighting.cloudShadow);
      rect(ctx, cx + 1, cy + 1, w - 2, 2, lighting.cloudColor);
      rect(ctx, cx + 2, cy, Math.max(2, w - 4), 2, lighting.cloudColor);
    };
    drawCloud(drift + 4, 8, 11);
    drawCloud(drift + 25, 13, 9);
  } else {
    // Overcast dark cloud bands + animated diagonal rain streaks on window glass
    rect(ctx, 8, 6, 48, 3, '#3c4e63');
    rect(ctx, 12, 9, 22, 2, '#4d627a');
    rect(ctx, 36, 8, 16, 2, '#4d627a');
    const shift = Math.floor(animFrame / 4) % 16;
    ctx.fillStyle = '#c9e4fa';
    for (let rx = 10; rx < 54; rx += 5) {
      const ry = 5 + ((rx * 3 + shift) % 16);
      ctx.fillRect(rx, ry, 1, 4);
      ctx.fillRect(rx - 1, ry + 3, 1, 2);
    }
  }

  // Two-layer distant rolling hills & treetops at window horizon
  rect(ctx, 8, 20, 48, 4, lighting.hillFarColor);
  rect(ctx, 14, 19, 14, 2, lighting.hillFarColor);
  rect(ctx, 36, 19, 16, 2, lighting.hillFarColor);
  rect(ctx, 8, 22, 48, 2, lighting.hillColor);
  rect(ctx, 10, 21, 10, 1, lighting.hillColor);
  rect(ctx, 30, 21, 14, 1, lighting.hillColor);

  // Subtle diagonal glass specular sheen
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(14, 6, 3, 14);
  ctx.fillRect(19, 6, 1, 14);
  ctx.fillRect(36, 6, 2, 14);

  // Center wooden mullion crossbars
  rect(ctx, 31, 4, 2, 21, '#f0e7d5');
  rect(ctx, 33, 4, 1, 21, '#c4b89e');
  rect(ctx, 8, 15, 48, 2, '#f0e7d5');
  rect(ctx, 8, 17, 48, 1, '#c4b89e');

  // Softly draped pleated curtains on left & right
  const drawCurtain = (x0: number, flip: boolean) => {
    const baseCol = '#df8572';
    const hiCol = '#f2a896';
    const shCol = '#b85d4c';
    const outCol = '#6e322a';
    rect(ctx, x0, 3, 7, 22, outCol);
    rect(ctx, x0 + 1, 4, 5, 20, baseCol);
    // Soft vertical pleats
    rect(ctx, x0 + (flip ? 4 : 1), 4, 2, 20, hiCol);
    rect(ctx, x0 + (flip ? 1 : 4), 4, 1, 20, shCol);
    // Golden curtain tieback cinch
    rect(ctx, x0 + (flip ? 0 : 1), 16, 6, 2, '#f0be4d');
    px(ctx, x0 + (flip ? 2 : 3), 16, '#fff6bd');
  };
  drawCurtain(5, false);
  drawCurtain(52, true);

  // Sculpted beveled wooden window sill
  roundedOutlinedRect(ctx, 2, 24, 60, 6, '#bd7e4c', woodOut);
  rect(ctx, 4, 25, 56, 2, '#e3a974');
  rect(ctx, 4, 28, 56, 1, '#854f2b');

  // Cute miniature potted cactus/flower perched on the sill!
  outlinedRect(ctx, 44, 21, 6, 5, '#d47452', woodOut);
  rect(ctx, 45, 22, 4, 1, '#ed9978');
  rect(ctx, 45, 18, 4, 3, '#449e62');
  px(ctx, 46, 17, '#f7d868'); // tiny yellow blossom
}

function drawDeskLamp(ctx: CanvasRenderingContext2D, lampOn: boolean): void {
  // 32x56 tall sprite (1x1 floor tile + 24px vertical overhang)
  // Willa Arlo Interiors Osblek 65" Traditional Floor Lamp: matte-black iron pole + rectangular cream linen shade
  const ironOut = '#12161e';
  const ironDark = '#212733';
  const ironMid = '#2e3645';
  const ironHi = '#4d586e';

  // Grounded elliptical shadow beneath circular weighted base (tile floor is y = 24..56)
  fillOval(ctx, 16, 51, 10, 3, SHADOW_AO);
  fillOval(ctx, 16, 51, 7, 2, SHADOW_SOFT);

  // Subtle dark power cord & mini circular foot-switch near the base
  rect(ctx, 22, 51, 5, 1, '#1c212b');
  rect(ctx, 26, 50, 3, 2, ironOut);
  px(ctx, 27, 50, '#4a556b');

  // Weighted circular matte-black iron base with crisp beveled highlight
  fillOval(ctx, 16, 49, 8, 3, ironOut);
  fillOval(ctx, 16, 49, 7, 2, ironDark);
  rect(ctx, 11, 48, 8, 1, ironHi); // top-left beveled highlight arc
  rect(ctx, 12, 49, 8, 1, ironMid);
  // Tapered metal base collar
  outlinedRect(ctx, 13, 44, 6, 4, ironMid, ironOut);
  rect(ctx, 14, 45, 2, 2, ironHi);

  // Tall slender matte-black vertical steel pole (y = 19..45)
  rect(ctx, 14, 19, 4, 26, ironOut);
  rect(ctx, 15, 20, 2, 25, ironMid);
  rect(ctx, 15, 20, 1, 25, ironHi); // crisp vertical specular line

  // Brushed dark-metal upper socket collar & tiny switch knob beneath shade
  outlinedRect(ctx, 13, 19, 6, 4, lampOn ? '#594f43' : ironMid, ironOut);
  rect(ctx, 14, 20, 2, 2, lampOn ? '#9c8563' : ironHi);
  rect(ctx, 19, 20, 2, 2, ironOut); // subtle rotary switch knob
  px(ctx, 19, 20, lampOn ? '#f0d28c' : '#6c7991');

  if (lampOn) {
    // Subtle warm amber bounce along upper pole beneath linen shade
    rect(ctx, 15, 23, 2, 6, '#7a684e');
    rect(ctx, 15, 23, 1, 4, '#ad936b');
  }

  // Crisp rectangular tailored white/cream linen-blend shade (x = 5..26, y = 2..20)
  const shadeOut = lampOn ? '#5e503d' : '#3a4252';
  const rimTop = lampOn ? '#fff7d1' : '#dcd8ce';
  const rimInner = lampOn ? '#ffdf85' : '#c9c4b8';
  const linenHi = lampOn ? '#fffef2' : '#f7f5ee';
  const linenMid = lampOn ? '#fff1bd' : '#eae6dc';
  const linenEdge = lampOn ? '#f2d68a' : '#d2cdc0';
  const linenWeave = lampOn ? 'rgba(224, 182, 92, 0.32)' : 'rgba(138, 142, 154, 0.22)';

  // Crisp rectangular linen outer border
  outlinedRect(ctx, 5, 2, 22, 18, linenMid, shadeOut);
  // Subtle tailored top opening rim showing inner glow / recessed opening
  rect(ctx, 6, 3, 20, 2, rimTop);
  rect(ctx, 8, 3, 16, 1, rimInner);

  // Side & bottom shade shading
  rect(ctx, 6, 5, 2, 14, linenEdge);
  rect(ctx, 24, 5, 2, 14, linenEdge);
  rect(ctx, 6, 17, 20, 2, linenEdge);

  if (lampOn) {
    // Luminous warm cream-gold glow diffusing smoothly from inside the rectangular shade
    rect(ctx, 8, 5, 16, 12, '#fff5cc');
    rect(ctx, 10, 7, 12, 8, linenHi);
    rect(ctx, 12, 9, 8, 4, '#ffffff');
    // Warm downward rim glow spilling under bottom edge of shade
    rect(ctx, 7, 19, 18, 1, '#ffe496');
    rect(ctx, 10, 20, 12, 1, 'rgba(255, 232, 148, 0.72)');
  } else {
    // Calm off-white/pearl shaded linen
    rect(ctx, 7, 5, 10, 12, linenHi);
    rect(ctx, 17, 5, 7, 12, linenMid);
  }

  // Subtle vertical woven linen-blend texture threads
  for (let lx = 7; lx <= 24; lx += 3) {
    rect(ctx, lx, 5, 1, 13, linenWeave);
  }
}

function drawPlant(ctx: CanvasRenderingContext2D): void {
  // 32x32 (1x1 tile) — Sculpted terracotta pot + lush multi-tone monstera leaves
  const woodOut = DS_OUTLINES.wood;
  const leafOut = DS_OUTLINES.foliage;

  fillOval(ctx, 16, 28, 11, 3, SHADOW_AO);

  // Terracotta pot with rim & rounded shading
  outlinedRect(ctx, 9, 19, 14, 10, '#c46543', woodOut);
  rect(ctx, 10, 20, 4, 8, '#db7d5a');
  rect(ctx, 19, 20, 3, 8, '#9e4c30');
  roundedOutlinedRect(ctx, 7, 16, 18, 5, '#d67652', woodOut);
  rect(ctx, 9, 17, 14, 2, '#ed9a77');
  // Rich dark soil
  rect(ctx, 10, 16, 12, 2, '#4a2e1e');

  // Stems
  rect(ctx, 15, 11, 2, 6, leafOut);
  rect(ctx, 11, 12, 2, 5, leafOut);
  rect(ctx, 19, 12, 2, 5, leafOut);

  // Back lush leaves
  roundedOutlinedRect(ctx, 3, 7, 11, 10, '#2e7a4a', leafOut);
  rect(ctx, 5, 9, 6, 4, '#4ca868');
  px(ctx, 4, 12, leafOut); // monstera leaf split

  roundedOutlinedRect(ctx, 18, 7, 11, 10, '#2e7a4a', leafOut);
  rect(ctx, 20, 9, 6, 4, '#4ca868');
  px(ctx, 27, 12, leafOut);

  // Center hero sunlit monstera leaf
  roundedOutlinedRect(ctx, 9, 2, 14, 12, '#3d965a', leafOut);
  rect(ctx, 11, 3, 9, 5, '#66c77e');
  rect(ctx, 12, 4, 5, 2, '#94e3a4'); // sunlit specular tip
  rect(ctx, 15, 4, 1, 8, '#26633b'); // center vein
  px(ctx, 10, 8, leafOut);
  px(ctx, 21, 8, leafOut);
}

function drawRug(ctx: CanvasRenderingContext2D, wPx: number, hPx: number): void {
  // 17 Stories Gicelle Performance Abstract Rug (Black / Gray, distressed low-pile, no tassels)
  // Clean serged dark charcoal border + organic horizontal/diagonal painterly marbling washes
  rect(ctx, 2, hPx - 2, wPx - 3, 2, SHADOW_SOFT);
  rect(ctx, wPx - 2, 3, 2, hPx - 4, SHADOW_SOFT);

  // Clean serged charcoal/graphite outer border seam (no fringe/tassels)
  outlinedRect(ctx, 1, 1, wPx - 3, hPx - 3, '#2c323b', '#191d24');
  // Subtle stitched serged edge bevel
  rect(ctx, 2, 2, wPx - 5, 1, '#464e59');
  rect(ctx, 2, 2, 1, hPx - 5, '#464e59');
  rect(ctx, 2, hPx - 4, wPx - 5, 1, '#1f2329');
  rect(ctx, wPx - 4, 2, 1, hPx - 5, '#1f2329');

  const innerX = 3;
  const innerY = 3;
  const innerW = Math.max(1, wPx - 7);
  const innerH = Math.max(1, hPx - 7);

  // 7-tone distressed abstract black/gray/silver/ivory palette
  const tones = [
    '#1f2329', // deep charcoal obsidian
    '#2c323b', // rich charcoal
    '#464e59', // smoky graphite
    '#68717e', // slate gray
    '#9ea6b2', // cool silver-mist
    '#d4d6d8', // soft distressed light gray/ivory
    '#e4e5e6', // bright distressed cream-ivory accent
  ];

  // Deterministic painterly abstract marbling rendered in crisp 2x1 low-pile fiber strokes
  for (let y = 0; y < innerH; y++) {
    const v = y / Math.max(1, innerH - 1);
    for (let x = 0; x < innerW; x += 2) {
      const u = x / Math.max(1, innerW - 1);

      // Sweeping diagonal + horizontal abstract brush washes
      const warp = Math.sin(v * 5.6 + u * 2.1) * 0.34 + Math.cos(u * 4.4 - v * 3.2) * 0.24;
      const bandA = Math.sin((u * 3.4 + v * 2.2 + warp) * Math.PI);
      const bandB = Math.cos((u * 1.9 - v * 2.8 - warp * 0.8) * Math.PI);
      const horizontalStreak = Math.sin(v * 18.0 + u * 3.5 + warp * 2.4) * 0.16;

      // Dark dramatic obsidian clouds anchoring opposite corners, lighter silver/ivory drifting across middle
      const cornerDark =
        Math.exp(-((u - 0.14) ** 2 * 9 + (v - 0.18) ** 2 * 8)) * 0.72 +
        Math.exp(-((u - 0.86) ** 2 * 8 + (v - 0.82) ** 2 * 9)) * 0.68 +
        Math.exp(-((u - 0.76) ** 2 * 14 + (v - 0.22) ** 2 * 12)) * 0.38;

      const creamWash =
        Math.exp(-((u - 0.48) ** 2 * 5.5 + (v - 0.48) ** 2 * 7.0)) * 0.44 +
        Math.exp(-((u - 0.26) ** 2 * 10 + (v - 0.74) ** 2 * 9)) * 0.36;

      // Deterministic fine distressed low-pile fiber speckle
      const hash = ((x * 374761393 + y * 668265263) ^ (x * y * 1274126177)) >>> 0;
      const grain = ((hash % 100) / 100 - 0.5) * 0.22;

      const value =
        0.46 +
        bandA * 0.21 +
        bandB * 0.17 +
        horizontalStreak +
        creamWash -
        cornerDark +
        grain;

      let idx: number;
      if (value < 0.16) idx = 0;
      else if (value < 0.32) idx = 1;
      else if (value < 0.48) idx = 2;
      else if (value < 0.63) idx = 3;
      else if (value < 0.77) idx = 4;
      else if (value < 0.9) idx = 5;
      else idx = 6;

      ctx.fillStyle = tones[idx];
      ctx.fillRect(innerX + x, innerY + y, Math.min(2, innerW - x), 1);
    }
  }

  // Subtle low-pile stitched border serging flecks around perimeter
  for (let x = 3; x < wPx - 4; x += 4) {
    px(ctx, x, 2, '#5e6673');
    px(ctx, x + 1, hPx - 4, '#2c323b');
  }
  for (let y = 3; y < hPx - 4; y += 4) {
    px(ctx, 2, y, '#5e6673');
    px(ctx, wPx - 4, y + 1, '#2c323b');
  }
}

function drawWorkbench(
  ctx: CanvasRenderingContext2D,
  wPx: number,
  hPx: number,
  animFrame: number
): void {
  // 64x32 (2x1) or 64x64 (2x2) — Maker electronics & Raspberry Pi desk with animated mini oscilloscope!
  const slateOut = DS_OUTLINES.slate;
  const woodOut = DS_OUTLINES.wood;
  const topH = Math.min(20, Math.floor(hPx * 0.62));

  rect(ctx, 4, hPx - 4, wPx - 8, 4, SHADOW_AO);

  // Steel frame legs & lower storage shelf
  outlinedRect(ctx, 4, topH - 1, wPx - 8, hPx - topH - 2, '#4c586e', slateOut);
  rect(ctx, 8, topH + 2, wPx - 16, Math.max(2, hPx - topH - 6), '#2a3242');
  // Small component bin on lower shelf
  if (hPx - topH >= 10) {
    outlinedRect(ctx, 11, topH + 3, 12, 6, '#d96b52', slateOut);
    outlinedRect(ctx, 25, topH + 3, 12, 6, '#4c8bc4', slateOut);
  }

  // Heavy butcher-block workbench top
  roundedOutlinedRect(ctx, 2, 2, wPx - 4, topH, '#bd8c5a', woodOut);
  rect(ctx, 4, 3, wPx - 8, 2, '#dea974');
  rect(ctx, 4, topH - 1, wPx - 8, 2, '#8c5e35');

  // Gridded green ESD cutting mat
  outlinedRect(ctx, 6, 5, 28, Math.max(10, topH - 8), '#267858', '#154734');
  for (let gx = 10; gx < 33; gx += 4) {
    rect(ctx, gx, 6, 1, Math.max(8, topH - 10), '#33916c');
  }
  for (let gy = 9; gy < topH - 3; gy += 4) {
    rect(ctx, 7, gy, 26, 1, '#33916c');
  }

  // Detailed Raspberry Pi PCB
  outlinedRect(ctx, 9, 7, 15, 10, '#2a9c54', '#144225');
  rect(ctx, 10, 8, 4, 4, '#d9e2ec'); // dual metallic USB/Ethernet ports
  rect(ctx, 10, 12, 4, 3, '#b8c5d4');
  rect(ctx, 16, 9, 4, 4, '#242a38'); // Broadcom SoC chip
  px(ctx, 17, 10, '#4f5a70');
  // Gold GPIO 40-pin header strip
  for (let pin = 0; pin < 6; pin++) {
    px(ctx, 11 + pin * 2, 7, '#f2c14e');
  }
  // Calm steady glowing status LEDs (no harsh blinking)
  rect(ctx, 21, 13, 2, 2, '#e85b5b');
  rect(ctx, 21, 10, 2, 2, '#6ef089');

  // Mini glowing oscilloscope / Desk OS breadboard display with gentle slow sine wave
  if (wPx >= 52) {
    outlinedRect(ctx, 37, 2, 16, 12, '#354359', slateOut);
    rect(ctx, 38, 3, 14, 1, '#5d7191');
    rect(ctx, 39, 4, 12, 8, '#142a3b');
    // Calm slowly drifting phosphor oscilloscope waveform
    for (let wx = 0; wx < 10; wx++) {
      const wy = Math.round(Math.sin(wx * 0.75 + animFrame * 0.04) * 2.2);
      px(ctx, 40 + wx, 8 + wy, '#6bf7cf');
    }
    // Colorful jumper wires leading from Pi to breadboard
    rect(ctx, 24, 11, 13, 1, '#e85d5d');
    rect(ctx, 24, 13, 12, 1, '#f2c14e');
    rect(ctx, 25, 15, 11, 1, '#5ca9e6');

    // Tiny soldering iron & brass sponge holder on right
    outlinedRect(ctx, 55, 6, 5, 10, '#e07a47', woodOut);
    rect(ctx, 56, 3, 2, 4, '#cfd8e3');
    px(ctx, 56, 2, '#ff8e52'); // hot tip glint
  }
}

function drawPoster(ctx: CanvasRenderingContext2D): void {
  // 32x32 (1x1 wall tile, shifted upward to wallOffsetY=-22 so it hangs cleanly ABOVE the dual monitors!)
  // Owen's real framed black filet-crochet Doberman silhouette art (IMG_1831.HEIC):
  // Thin matte-black 22x28 vertical frame + crisp white mat + pinched open filet-crochet mesh + LEFT-facing Doberman!
  rect(ctx, 7, 29, 21, 2, SHADOW_AO);
  rect(ctx, 27, 3, 2, 27, SHADOW_SOFT);

  // Thin matte-black vertical rectangular frame (22x28) + crisp off-white inner backing mat
  outlinedRect(ctx, 5, 1, 22, 28, '#f7f5ef', '#14171f');
  rect(ctx, 6, 2, 1, 26, '#e8e5dc'); // subtle left mat recess shadow
  rect(ctx, 6, 2, 20, 1, '#e8e5dc'); // subtle top mat recess shadow

  // Black/dark-charcoal filet-crochet open grid cloth (slightly pinched gently inward at the waist!)
  for (let cy = 3; cy <= 26; cy++) {
    const pinch = cy >= 11 && cy <= 19 ? 1 : 0;
    const xStart = 8 + pinch;
    const xEnd = 23 - pinch;
    for (let cx = xStart; cx <= xEnd; cx++) {
      // Open filet-crochet mesh pattern: alternating dark yarn threads & tiny off-white grid perforations
      const isMeshThread = cy % 2 === 1 || cx % 2 === 0;
      px(ctx, cx, cy, isMeshThread ? '#1f232c' : '#edeae0');
    }
    // Clean handmade crochet border yarn hem
    px(ctx, xStart, cy, '#151820');
    px(ctx, xEnd, cy, '#151820');
  }
  rect(ctx, 8, 3, 16, 1, '#151820');
  rect(ctx, 8, 26, 16, 1, '#151820');

  // --- SOLID MATTE-BLACK DOBERMAN SILHOUETTE IN LEFT-FACING SIDE PROFILE ---
  const dob = '#0c0e14';
  const dobHi = '#2e3442'; // subtle charcoal edge highlight so silhouette pops crisply inside mesh!

  // Tall pointed upright cropped Doberman ears (top-center-right)
  px(ctx, 16, 5, dob);
  rect(ctx, 15, 6, 2, 4, dob);
  px(ctx, 19, 5, dob);
  rect(ctx, 18, 6, 2, 4, dob);
  px(ctx, 16, 6, dobHi); // ear inner contour glint
  px(ctx, 19, 6, dobHi);

  // Sleek skull & proud forehead
  rect(ctx, 14, 9, 6, 4, dob);
  px(ctx, 14, 10, dobHi); // forehead brow contour

  // Elongated sleek Doberman snout reaching LEFT
  rect(ctx, 9, 11, 6, 3, dob);
  rect(ctx, 9, 11, 4, 1, dobHi); // snout bridge highlight
  rect(ctx, 11, 14, 4, 1, dob); // tucked jawline

  // Arched muscular neck & proud chest sweeping down-right
  rect(ctx, 15, 13, 6, 4, dob);
  rect(ctx, 14, 17, 7, 4, dob);
  rect(ctx, 13, 21, 9, 5, dob);
  // Subtle charcoal highlight contour along nape & chest curve for crystal-clear readability
  px(ctx, 20, 14, dobHi);
  px(ctx, 20, 17, dobHi);
  px(ctx, 14, 19, dobHi);
  px(ctx, 13, 22, dobHi);
}

function drawBeanbag(ctx: CanvasRenderingContext2D): void {
  // 32x32 (1x1 tile) — Plush multi-tone corduroy lounging beanbag + throw cushion
  const fabOut = DS_OUTLINES.foliage;

  fillOval(ctx, 16, 27, 12, 4, SHADOW_AO);

  // Plump sculpted lower body
  roundedOutlinedRect(ctx, 4, 11, 24, 17, '#5c9178', fabOut);
  // High curved backrest
  roundedOutlinedRect(ctx, 7, 5, 18, 13, '#6ea68b', fabOut);
  rect(ctx, 9, 6, 14, 3, '#97c9b0'); // top plush highlight
  // Deep seat crease & side shading
  rect(ctx, 8, 15, 16, 3, '#487560');
  rect(ctx, 6, 22, 20, 4, '#416b57');
  // Subtle corduroy stitch seams
  rect(ctx, 15, 7, 1, 18, 'rgba(34, 62, 48, 0.25)');
  // Cozy golden mustard throw pillow tucked on seat
  roundedOutlinedRect(ctx, 11, 13, 10, 7, '#f0be4d', DS_OUTLINES.gold);
  rect(ctx, 12, 14, 8, 2, '#fae298');
  rect(ctx, 12, 18, 8, 1, '#c99330');
}

function drawPoangChair(ctx: CanvasRenderingContext2D): void {
  // 64x44 (2x1 tile footprint + 12px high-back headroom overhang)
  // IKEA POÄNG Armchair in ONE strictly unified LEFT-facing (-X) orthographic side profile!
  // Backrest, headrest bolster, sloped seat cushion, and laminated birch cantilever armrests ALL face straight LEFT.
  const birchOut = '#694b28';
  const birchHi = '#f2dab2';
  const birchMid = '#dec08c';
  const birchShade = '#bd9a62';
  const birchFar = '#a6834e';
  const fabricOut = '#595047';
  const fabricHi = '#f4efe6';
  const fabricMid = '#ddd5c7';
  const fabricShade = '#bfb6a6';
  const fabricDeep = '#9c9282';

  // Soft elliptical grounded shadow beneath the left-facing cantilever runners
  fillOval(ctx, 33, 40, 23, 3, SHADOW_AO);
  fillOval(ctx, 33, 40, 26, 2, SHADOW_SOFT);

  // --- FAR (NORTH) RECESSED BENTWOOD ARMREST & FRAME (tucked subtly up-right for 2.5D depth) ---
  outlinedRect(ctx, 20, 34, 34, 4, birchFar, birchOut);
  outlinedRect(ctx, 19, 18, 4, 18, birchFar, birchOut);
  roundedOutlinedRect(ctx, 19, 16, 30, 4, birchShade, birchOut);
  rect(ctx, 21, 17, 26, 1, birchMid);

  // --- UNIFIED LEFT-FACING (-X) ERGONOMIC KNISA BEIGE/OAT CUSHION SIDE PROFILE ---
  // Reclined angled backrest side-profile on the RIGHT (sloping cleanly down-left from x=55,y=7 to x=41,y=28)
  for (let row = 0; row < 20; row++) {
    const bx = Math.round(52 - row * 0.55);
    const by = 8 + row;
    // Outer laminated birch backrest spine edge (right side)
    rect(ctx, bx + 5, by, 4, 2, birchOut);
    rect(ctx, bx + 6, by, 2, 1, birchMid);
    // Reclined cushion side-profile thickness (facing straight left)
    rect(ctx, bx - 4, by, 10, 2, fabricOut);
    rect(ctx, bx - 3, by, 8, 1, fabricMid);
    rect(ctx, bx - 3, by, 3, 1, fabricHi); // sunlit front-left cushion surface
    rect(ctx, bx + 3, by, 2, 1, fabricShade);
  }
  // Subtle horizontal backrest lumbar stitch indentation (facing left)
  rect(ctx, 44, 16, 6, 1, fabricDeep);
  rect(ctx, 41, 22, 6, 1, fabricDeep);

  // Plump rounded headrest bolster cushion angled slightly forward-left (-X) at top of backrest
  roundedOutlinedRect(ctx, 44, 2, 13, 10, fabricHi, fabricOut);
  rect(ctx, 46, 3, 8, 3, '#faf7f0'); // plush top-left highlight
  rect(ctx, 46, 6, 9, 4, fabricMid);
  rect(ctx, 52, 4, 3, 6, fabricShade); // rear curve shadow
  rect(ctx, 46, 10, 8, 1, fabricDeep); // headrest crease

  // Sloping side-profile seat cushion flowing seamlessly from lower backrest -> rounded LEFT knee roll!
  roundedOutlinedRect(ctx, 13, 24, 33, 10, fabricMid, fabricOut);
  rect(ctx, 15, 25, 29, 3, fabricHi); // sunlit top seat plane
  rect(ctx, 15, 28, 29, 3, fabricMid);
  rect(ctx, 15, 31, 29, 2, fabricShade); // underside cushion shadow
  // Rounded front knee roll on the LEFT (-X) edge
  roundedOutlinedRect(ctx, 9, 24, 9, 10, fabricMid, fabricOut);
  rect(ctx, 11, 25, 5, 3, fabricHi);
  rect(ctx, 10, 28, 6, 3, fabricMid);
  rect(ctx, 11, 31, 5, 2, fabricShade);
  // Subtle seat seam contour
  rect(ctx, 35, 26, 2, 6, fabricDeep);
  rect(ctx, 25, 26, 1, 5, fabricShade);

  // --- NEAR (SOUTH) SCULPTED BIRCH LAMINATED BENTWOOD CANTILEVER C-FRAME (pointing straight LEFT) ---
  // Horizontal floor runner sweeping cleanly left-to-right (open air gap underneath seat!)
  roundedOutlinedRect(ctx, 14, 36, 40, 5, birchMid, birchOut);
  rect(ctx, 16, 37, 36, 2, birchHi);
  rect(ctx, 16, 39, 36, 1, birchShade);

  // Iconic curved C-cantilever front-left leg riser sweeping smoothly from floor up into armrest
  roundedOutlinedRect(ctx, 14, 22, 6, 18, birchMid, birchOut);
  rect(ctx, 15, 23, 2, 15, birchHi);
  rect(ctx, 18, 24, 1, 13, birchShade);

  // Sculpted laminated birch horizontal armrest pointing straight LEFT (-X)
  roundedOutlinedRect(ctx, 14, 20, 34, 5, birchMid, birchOut);
  rect(ctx, 16, 21, 30, 2, birchHi);
  rect(ctx, 16, 23, 30, 1, birchShade);

  // Sweeping laminated rear strut joining armrest cleanly into reclined backrest side rail
  for (let i = 0; i < 8; i++) {
    const sx = 44 + Math.round(i * 0.65);
    const sy = 21 - i;
    rect(ctx, sx, sy, 5, 2, birchOut);
    rect(ctx, sx + 1, sy, 3, 1, birchMid);
    px(ctx, sx + 1, sy, birchHi);
  }
  // Curved under-seat birch support rail connecting front riser to back of seat
  outlinedRect(ctx, 19, 31, 27, 4, birchShade, birchOut);
  rect(ctx, 20, 32, 25, 1, birchMid);
}

function drawNordkisaNightstand(ctx: CanvasRenderingContext2D): void {
  // 32x32 (1x1 tile) — IKEA NORDKISA Bamboo Nightstand + Owen's Glass-Top Watchbox
  const bambooOut = '#694922';
  const bambooHi = '#f0d49c';
  const bambooMid = '#dab574';
  const bambooShade = '#ba914e';
  const bambooDark = '#997136';

  // Grounded floor shadow
  fillOval(ctx, 16, 29, 12, 3, SHADOW_AO);

  // Rear straight bamboo legs visible behind open lower shelf
  rect(ctx, 6, 21, 2, 7, bambooDark);
  rect(ctx, 24, 21, 2, 7, bambooDark);

  // Open lower bamboo slatted shelf
  outlinedRect(ctx, 4, 22, 24, 4, bambooMid, bambooOut);
  rect(ctx, 5, 23, 22, 1, bambooHi);
  // Tiny stacked hardcover book resting on the open lower shelf
  outlinedRect(ctx, 9, 19, 13, 4, '#365878', '#1b2c40');
  rect(ctx, 10, 20, 11, 1, '#5882a8');
  rect(ctx, 10, 22, 11, 1, '#faf3e0'); // cream pages edge

  // Front straight slender natural bamboo corner legs
  outlinedRect(ctx, 3, 12, 4, 18, bambooMid, bambooOut);
  rect(ctx, 4, 13, 1, 16, bambooHi);
  outlinedRect(ctx, 25, 12, 4, 18, bambooMid, bambooOut);
  rect(ctx, 26, 13, 1, 16, bambooHi);

  // Sleek two-way NORDKISA bamboo drawer (integrated recessed handleless top pull lip)
  outlinedRect(ctx, 6, 13, 20, 8, bambooMid, bambooOut);
  rect(ctx, 7, 14, 18, 2, '#7d5728'); // signature recessed finger-pull shadow gap
  rect(ctx, 7, 16, 18, 2, bambooHi);
  rect(ctx, 7, 18, 18, 2, bambooShade);
  rect(ctx, 10, 17, 8, 1, bambooMid); // subtle horizontal bamboo grain

  // Natural bamboo tabletop
  roundedOutlinedRect(ctx, 2, 3, 28, 11, bambooMid, bambooOut);
  rect(ctx, 4, 4, 24, 2, bambooHi);
  rect(ctx, 3, 12, 26, 1, bambooShade);

  // --- OWEN'S GLASS-TOP WATCH DISPLAY BOX ON TOP ---
  // Matte-black / dark-walnut rectangular watch case (x: 5..26, y: 3..12)
  outlinedRect(ctx, 5, 3, 22, 9, '#1c2029', '#0f1218');
  rect(ctx, 6, 4, 20, 1, '#3a4354'); // crisp top rim highlight
  rect(ctx, 6, 10, 20, 1, '#12151c'); // front clasp trim
  px(ctx, 15, 10, '#cfd8e6'); // tiny metallic front clasp
  px(ctx, 16, 10, '#cfd8e6');
  // Recessed dark charcoal velvet interior
  rect(ctx, 7, 5, 18, 5, '#131822');

  // 3 tiny metallic watches resting on dark velvet pillows!
  // Watch 1: Stainless steel bezel + dark blue-slate dial
  rect(ctx, 8, 6, 4, 3, '#c8d4e3');
  rect(ctx, 9, 7, 2, 1, '#263854');
  px(ctx, 8, 6, '#ffffff');
  // Watch 2: Warm gold dress watch bezel + cream dial
  rect(ctx, 14, 6, 4, 3, '#ecc054');
  rect(ctx, 15, 7, 2, 1, '#faf4e3');
  px(ctx, 14, 6, '#fff6c4');
  // Watch 3: Brushed steel chronograph + obsidian dial
  rect(ctx, 20, 6, 4, 3, '#b8c5d6');
  rect(ctx, 21, 7, 2, 1, '#1a2333');
  px(ctx, 20, 6, '#ffffff');

  // Crisp diagonal glass-top reflection streak across the display lid
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  px(ctx, 9, 5, 'rgba(255, 255, 255, 0.38)');
  px(ctx, 10, 5, 'rgba(255, 255, 255, 0.38)');
  px(ctx, 8, 6, 'rgba(255, 255, 255, 0.32)');
  px(ctx, 17, 5, 'rgba(255, 255, 255, 0.36)');
  px(ctx, 16, 6, 'rgba(255, 255, 255, 0.32)');
  px(ctx, 15, 7, 'rgba(255, 255, 255, 0.28)');
  px(ctx, 14, 8, 'rgba(255, 255, 255, 0.26)');
}

function drawTvCabinet(ctx: CanvasRenderingContext2D): void {
  // 32x74 (1x2 tile footprint + 10px top headroom overhang for flatscreen TV)
  // Flush to left wall (x=0), facing RIGHT directly across from Owen's bed!
  // Sleek white modern cabinet + reed diffuser w/ black sticks + angled matte-black flatscreen TV
  const cabOut = '#4a586e';
  const cabTop = '#ffffff';
  const cabWhite = '#f1f5fa';
  const cabShade = '#d6dfeb';
  const cabDeep = '#b5c2d4';
  const tvOut = '#12161f';
  const tvBody = '#222836';
  const tvBezel = '#2f384a';

  // Soft grounded shadow along right & bottom edges
  rect(ctx, 4, 69, 25, 4, SHADOW_AO);
  rect(ctx, 24, 24, 5, 47, SHADOW_SOFT);

  // --- SLEEK WHITE MODERN CABINET (y = 18..71, x = 1..25) ---
  // Dark recessed kickboard / baseboard trim at bottom
  outlinedRect(ctx, 2, 65, 22, 6, '#2a3342', '#171d28');
  rect(ctx, 3, 66, 20, 2, '#3d4a5e');

  // Vertical right-facing cabinet front & paneled doors (x = 1..25)
  outlinedRect(ctx, 1, 20, 24, 47, cabWhite, cabOut);
  // Crisp sunlit top surface plane (2.5D oblique left-to-right depth)
  outlinedRect(ctx, 1, 16, 24, 46, cabTop, cabOut);
  rect(ctx, 2, 17, 17, 44, cabTop);
  rect(ctx, 19, 17, 5, 44, cabWhite); // right top bevel strip

  // Right-facing vertical cabinet door face (3 sleek paneled doors w/ subtle dark handle slits)
  rect(ctx, 19, 20, 5, 46, cabShade);
  rect(ctx, 20, 21, 3, 44, cabWhite);
  // Horizontal door panel dividers
  rect(ctx, 19, 34, 5, 1, cabDeep);
  rect(ctx, 19, 49, 5, 1, cabDeep);
  // Recessed dark vertical handle slits on each door
  rect(ctx, 22, 24, 1, 5, '#3b4659');
  rect(ctx, 22, 39, 1, 5, '#3b4659');
  rect(ctx, 22, 54, 1, 5, '#3b4659');
  // Subtle front-south side face of cabinet (y = 60..66)
  rect(ctx, 2, 61, 22, 5, cabShade);
  rect(ctx, 3, 62, 17, 3, cabWhite);

  // --- SMALL REED DIFFUSER BOTTLE WITH BLACK STICKS (on front-south top edge) ---
  // Delicate fanned matte-black reed diffuser sticks
  px(ctx, 13, 49, '#1a1e26');
  px(ctx, 14, 50, '#1a1e26');
  px(ctx, 15, 48, '#1a1e26');
  px(ctx, 15, 49, '#1a1e26');
  px(ctx, 15, 50, '#1a1e26');
  px(ctx, 17, 49, '#1a1e26');
  px(ctx, 16, 50, '#1a1e26');
  // Amber/frosted glass diffuser bottle
  outlinedRect(ctx, 13, 52, 5, 7, '#e6dcc8', '#524b42');
  rect(ctx, 14, 54, 3, 4, '#c7a473'); // warm fragrance oil inside
  rect(ctx, 14, 52, 3, 1, '#252a36'); // black bottle collar
  px(ctx, 14, 55, '#f5e6c8'); // glass specular glint

  // --- SLEEK MATTE-BLACK FLATSCREEN TV (2.5D side-angled facing RIGHT toward the bed!) ---
  // Matte-black pedestal stand resting cleanly on the white cabinet top
  outlinedRect(ctx, 6, 40, 10, 6, tvBody, tvOut);
  rect(ctx, 7, 41, 8, 1, '#475369');
  outlinedRect(ctx, 8, 35, 5, 7, '#1b202b', tvOut);

  // Thin angled TV rear casing (left edge) + sleek right-facing glossy flatscreen
  // Outer angled silhouette (slightly higher on north/back, angled neatly down-right)
  roundedOutlinedRect(ctx, 3, 3, 16, 39, tvBody, tvOut);
  rect(ctx, 4, 4, 5, 37, '#2a3242'); // rear matte back housing
  rect(ctx, 5, 5, 1, 35, '#48546b'); // crisp rear bevel highlight

  // Sleek right-facing bezel & glossy dark-blue-gray flatscreen glass (x = 9..19, y = 4..41)
  outlinedRect(ctx, 9, 4, 11, 38, '#1c2638', tvOut);
  rect(ctx, 10, 5, 9, 36, '#23324a'); // deep glossy screen glass
  rect(ctx, 18, 5, 1, 36, tvBezel); // ultra-thin right front bezel edge

  // Subtle calm diagonal glossy screen reflection streaks (zero flashing!)
  ctx.fillStyle = '#3a5173';
  for (let i = 0; i < 8; i++) {
    rect(ctx, 10 + i, 9 + i * 2, 2, 3, '#3a5173');
  }
  ctx.fillStyle = '#537099';
  for (let i = 0; i < 5; i++) {
    rect(ctx, 11 + i, 12 + i * 2, 1, 2, '#537099');
  }
  // Secondary soft lower-screen reflection sheen
  rect(ctx, 11, 32, 6, 2, 'rgba(92, 124, 168, 0.35)');
  // Tiny steady standby power dot at lower-right bezel corner (calm, non-flashing)
  px(ctx, 18, 39, '#54c7b8');
}

function drawMiniFridge(ctx: CanvasRenderingContext2D): void {
  // 32x32 (1x1 tile) — Compact matte charcoal-silver bedroom mini fridge facing RIGHT (flush to x=0)
  const fridgeOut = '#1a202e';
  const topHi = '#8b99b0';
  const topMid = '#6d7b91';
  const bodyMid = '#485469';
  const bodyDark = '#364052';
  const doorHi = '#67768f';
  const doorMid = '#536178';

  // Grounded floor shadow
  rect(ctx, 3, 27, 25, 4, SHADOW_AO);
  rect(ctx, 26, 12, 3, 18, SHADOW_SOFT);

  // Dark rubber leveling feet
  rect(ctx, 4, 28, 4, 2, fridgeOut);
  rect(ctx, 21, 28, 4, 2, fridgeOut);

  // Main matte charcoal-silver side cabinet body (x = 2..27, y = 4..29)
  roundedOutlinedRect(ctx, 2, 4, 25, 25, bodyMid, fridgeOut);

  // Beveled brushed metallic top surface (2.5D top plane)
  rect(ctx, 3, 5, 23, 7, topMid);
  rect(ctx, 4, 5, 21, 2, topHi); // crisp top metallic highlight
  rect(ctx, 3, 11, 23, 1, '#3b4557'); // top front chamfer seam

  // Left/front matte slate chassis side
  rect(ctx, 3, 12, 15, 16, bodyMid);
  rect(ctx, 4, 13, 13, 2, '#5a6880');
  rect(ctx, 3, 25, 15, 3, bodyDark);

  // Crisp vertical refrigerator door gasket seam (x = 18)
  rect(ctx, 18, 5, 2, 23, '#1e2533');

  // Right-facing brushed charcoal-silver refrigerator door (x = 20..26, y = 5..28)
  rect(ctx, 20, 5, 6, 23, doorMid);
  rect(ctx, 20, 5, 2, 23, doorHi); // vertical brushed door catchlight
  rect(ctx, 25, 5, 1, 23, bodyDark);
  // Sleek recessed dark side handle slot near upper door
  outlinedRect(ctx, 21, 10, 3, 6, '#232b3a', '#161b26');
  rect(ctx, 22, 11, 1, 4, '#3b475c');

  // Cute tiny colorful fridge magnet accents pinned to the matte slate side & door!
  rect(ctx, 7, 15, 3, 2, '#f0be4d'); // warm gold magnet
  px(ctx, 7, 15, '#fff3b8');
  rect(ctx, 12, 17, 2, 2, '#e06557'); // coral red magnet
  rect(ctx, 8, 20, 3, 2, '#57c294'); // mint green magnet
  px(ctx, 22, 21, '#68b8e8'); // tiny sky-blue door magnet
}

function drawFallbackFurniture(ctx: CanvasRenderingContext2D, wPx: number, hPx: number): void {
  rect(ctx, 4, hPx - 5, wPx - 8, 4, SHADOW_AO);
  roundedOutlinedRect(ctx, 4, 4, wPx - 8, hPx - 8, '#bd8654', DS_OUTLINES.wood);
  rect(ctx, 6, 6, wPx - 12, 4, '#dba472');
}

function normalizeFurnitureType(type: string): string {
  switch (type) {
    case 'journal':
      return 'journal_desk';
    case 'lamp':
      return 'desk_lamp';
    case 'potted_plant':
      return 'plant';
    case 'pi_workbench':
      return 'workbench';
    default:
      return type;
  }
}

function drawFlippedX(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  drawFn: (sctx: CanvasRenderingContext2D) => void
): void {
  const tmp = createOffscreen(w, h);
  drawFn(get2d(tmp));
  ctx.save();
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(tmp, 0, 0);
  ctx.restore();
}

function drawBedTopHeadboard(ctx: CanvasRenderingContext2D): void {
  // 64x64 (rot = 1, East wall at top!): Classic HGSS bed with headboard flush against TOP wall, facing straight DOWN!
  const woodOut = DS_OUTLINES.wood;
  const fabOut = DS_OUTLINES.fabric;

  rect(ctx, 5, 57, 54, 6, SHADOW_AO);
  rect(ctx, 3, 59, 58, 4, SHADOW_SOFT);

  roundedOutlinedRect(ctx, 4, 2, 56, 14, '#9e6038', woodOut);
  rect(ctx, 6, 3, 52, 3, '#c48352');
  outlinedRect(ctx, 9, 6, 46, 7, '#874f2c', '#5e341b');
  rect(ctx, 10, 7, 44, 2, '#ad6e44');
  roundedOutlinedRect(ctx, 3, 0, 7, 6, '#bd7c4c', woodOut);
  rect(ctx, 5, 1, 3, 2, '#e0a470');
  roundedOutlinedRect(ctx, 54, 0, 7, 6, '#bd7c4c', woodOut);
  rect(ctx, 56, 1, 3, 2, '#e0a470');

  outlinedRect(ctx, 5, 13, 54, 43, '#f7f4eb', woodOut);
  rect(ctx, 6, 14, 52, 3, '#ded9cc');

  // Double horizontal white pillows tucked against top headboard
  roundedOutlinedRect(ctx, 8, 14, 23, 13, '#ffffff', '#7e8da8');
  rect(ctx, 10, 15, 19, 4, '#ffffff');
  rect(ctx, 10, 22, 19, 3, '#dce4f2');
  roundedOutlinedRect(ctx, 33, 14, 23, 13, '#ffffff', '#7e8da8');
  rect(ctx, 35, 15, 19, 4, '#ffffff');
  rect(ctx, 35, 22, 19, 3, '#dce4f2');

  // Folded cream top-sheet cuff
  outlinedRect(ctx, 6, 27, 52, 7, '#faf4e6', '#9e8f7b');
  rect(ctx, 7, 28, 50, 2, '#ffffff');
  rect(ctx, 7, 32, 50, 2, '#e3d6bc');

  // Plush quilted terracotta-crimson duvet facing DOWN
  outlinedRect(ctx, 5, 33, 54, 23, '#cf5148', fabOut);
  rect(ctx, 6, 34, 52, 3, '#e87266');
  rect(ctx, 6, 37, 52, 13, '#d6584e');
  rect(ctx, 6, 50, 52, 5, '#a83a34');
  for (let x = 14; x < 54; x += 12) {
    rect(ctx, x, 34, 2, 20, '#bd463e');
    rect(ctx, x + 2, 34, 1, 20, '#e36f64');
  }
  rect(ctx, 6, 41, 52, 2, '#bd463e');
  rect(ctx, 6, 48, 52, 2, '#b33f38');
  for (let x = 8; x < 56; x += 4) {
    rect(ctx, x, 35, 2, 1, '#f5d284');
  }

  // Sculpted wooden footboard along bottom
  roundedOutlinedRect(ctx, 4, 53, 56, 9, '#945832', woodOut);
  rect(ctx, 6, 54, 52, 2, '#bf7e4e');
  rect(ctx, 6, 59, 52, 2, '#6e3e20');
  roundedOutlinedRect(ctx, 3, 51, 7, 11, '#b57446', woodOut);
  rect(ctx, 5, 52, 3, 2, '#dba06e');
  roundedOutlinedRect(ctx, 54, 51, 7, 11, '#b57446', woodOut);
  rect(ctx, 56, 52, 3, 2, '#dba06e');
}

function drawBedBottomHeadboard(ctx: CanvasRenderingContext2D): void {
  // 64x64 (rot = 3, West wall at top!): Footboard at TOP, duvet + pillows in middle, headboard at BOTTOM
  const woodOut = DS_OUTLINES.wood;
  const fabOut = DS_OUTLINES.fabric;

  rect(ctx, 5, 57, 54, 6, SHADOW_AO);
  rect(ctx, 3, 59, 58, 4, SHADOW_SOFT);

  // Top footboard
  roundedOutlinedRect(ctx, 4, 2, 56, 9, '#945832', woodOut);
  rect(ctx, 6, 3, 52, 2, '#bf7e4e');
  roundedOutlinedRect(ctx, 3, 1, 7, 9, '#b57446', woodOut);
  roundedOutlinedRect(ctx, 54, 1, 7, 9, '#b57446', woodOut);

  // Mattress
  outlinedRect(ctx, 5, 10, 54, 42, '#f7f4eb', woodOut);

  // Quilted duvet upper half
  outlinedRect(ctx, 5, 10, 54, 23, '#cf5148', fabOut);
  rect(ctx, 6, 11, 52, 3, '#e87266');
  rect(ctx, 6, 14, 52, 16, '#d6584e');
  for (let x = 14; x < 54; x += 12) {
    rect(ctx, x, 11, 2, 21, '#bd463e');
  }
  rect(ctx, 6, 19, 52, 2, '#bd463e');
  for (let x = 8; x < 56; x += 4) {
    rect(ctx, x, 31, 2, 1, '#f5d284');
  }

  // Folded cream cuff
  outlinedRect(ctx, 6, 32, 52, 6, '#faf4e6', '#9e8f7b');
  rect(ctx, 7, 33, 50, 2, '#ffffff');

  // Double white pillows near bottom headboard
  roundedOutlinedRect(ctx, 8, 38, 23, 12, '#ffffff', '#7e8da8');
  rect(ctx, 10, 39, 19, 3, '#ffffff');
  rect(ctx, 10, 45, 19, 3, '#dce4f2');
  roundedOutlinedRect(ctx, 33, 38, 23, 12, '#ffffff', '#7e8da8');
  rect(ctx, 35, 39, 19, 3, '#ffffff');
  rect(ctx, 35, 45, 19, 3, '#dce4f2');

  // Tall mahogany headboard along bottom foreground edge
  roundedOutlinedRect(ctx, 4, 48, 56, 14, '#9e6038', woodOut);
  rect(ctx, 6, 49, 52, 2, '#c48352');
  outlinedRect(ctx, 9, 52, 46, 7, '#874f2c', '#5e341b');
  roundedOutlinedRect(ctx, 3, 46, 7, 16, '#bd7c4c', woodOut);
  rect(ctx, 5, 47, 3, 2, '#e0a470');
  roundedOutlinedRect(ctx, 54, 46, 7, 16, '#bd7c4c', woodOut);
  rect(ctx, 56, 47, 3, 2, '#e0a470');
}

function drawBedRotated(ctx: CanvasRenderingContext2D, rot: RoomRotation): void {
  if (rot === 0) {
    drawBed(ctx);
  } else if (rot === 1) {
    drawBedTopHeadboard(ctx);
  } else if (rot === 2) {
    drawFlippedX(ctx, 64, 64, drawBed);
  } else {
    drawBedBottomHeadboard(ctx);
  }
}

function drawPoangFrontDown(ctx: CanvasRenderingContext2D): void {
  // 32x76 (1x2 footprint + 12px top overhang, rot = 1 East wall at top!)
  // Symmetrical front-facing IKEA POÄNG facing straight DOWN!
  const birchOut = '#694b28';
  const birchHi = '#f2dab2';
  const birchMid = '#dec08c';
  const birchShade = '#bd9a62';
  const fabricOut = '#595047';
  const fabricHi = '#f4efe6';
  const fabricMid = '#ddd5c7';
  const fabricShade = '#bfb6a6';
  const fabricDeep = '#9c9282';

  fillOval(ctx, 16, 71, 13, 4, SHADOW_AO);

  // Sculpted pale birch cantilever floor runners (left & right)
  outlinedRect(ctx, 3, 60, 5, 13, birchMid, birchOut);
  rect(ctx, 4, 61, 2, 11, birchHi);
  outlinedRect(ctx, 24, 60, 5, 13, birchMid, birchOut);
  rect(ctx, 25, 61, 2, 11, birchHi);
  rect(ctx, 7, 68, 18, 3, birchOut);
  rect(ctx, 8, 69, 16, 1, birchShade);

  // High-back Knisa beige/oat cushion against East back wall
  roundedOutlinedRect(ctx, 5, 5, 22, 34, fabricMid, fabricOut);
  rect(ctx, 7, 7, 18, 28, fabricMid);
  rect(ctx, 7, 7, 18, 4, fabricHi);
  // Plump top headrest bolster
  roundedOutlinedRect(ctx, 5, 1, 22, 11, fabricHi, fabricOut);
  rect(ctx, 7, 2, 18, 3, '#faf7f0');
  rect(ctx, 7, 9, 18, 2, fabricShade);
  // Horizontal lumbar stitch creases
  rect(ctx, 7, 20, 18, 1, fabricDeep);
  rect(ctx, 7, 29, 18, 1, fabricDeep);

  // Sloped deep seat cushion extending straight DOWN toward viewer
  roundedOutlinedRect(ctx, 5, 36, 22, 29, fabricMid, fabricOut);
  rect(ctx, 7, 37, 18, 10, fabricHi);
  rect(ctx, 7, 47, 18, 11, fabricMid);
  rect(ctx, 7, 58, 18, 5, fabricShade); // curved front knee roll
  rect(ctx, 7, 49, 18, 1, fabricDeep);

  // Symmetrical pale-birch curved laminated armrests framing left & right
  roundedOutlinedRect(ctx, 1, 24, 6, 39, birchMid, birchOut);
  rect(ctx, 2, 25, 2, 36, birchHi);
  rect(ctx, 5, 26, 1, 35, birchShade);

  roundedOutlinedRect(ctx, 25, 24, 6, 39, birchMid, birchOut);
  rect(ctx, 26, 25, 2, 36, birchHi);
  rect(ctx, 29, 26, 1, 35, birchShade);
}

function drawPoangBackUp(ctx: CanvasRenderingContext2D): void {
  // 32x76 (1x2 footprint + 12px top overhang, rot = 3 West wall at top!)
  // Rear view showing iconic curved pale-birch wooden ladder/slat backrest frame!
  const birchOut = '#694b28';
  const birchHi = '#f2dab2';
  const birchMid = '#dec08c';
  const birchShade = '#bd9a62';
  const fabricOut = '#595047';
  const fabricMid = '#ddd5c7';

  fillOval(ctx, 16, 71, 13, 4, SHADOW_AO);

  // Cushion peeking slightly above headrest & front edges
  roundedOutlinedRect(ctx, 6, 3, 20, 14, fabricMid, fabricOut);
  roundedOutlinedRect(ctx, 5, 10, 22, 48, fabricMid, fabricOut);

  // Iconic curved pale-birch wooden rear slat backrest frame
  outlinedRect(ctx, 2, 16, 5, 56, birchMid, birchOut);
  rect(ctx, 3, 17, 2, 54, birchHi);
  outlinedRect(ctx, 25, 16, 5, 56, birchMid, birchOut);
  rect(ctx, 26, 17, 2, 54, birchHi);

  // Horizontal laminated birch rear cross slats
  for (const sy of [20, 30, 40, 50, 62]) {
    outlinedRect(ctx, 6, sy, 20, 5, birchMid, birchOut);
    rect(ctx, 7, sy + 1, 18, 1, birchHi);
    rect(ctx, 7, sy + 3, 18, 1, birchShade);
  }
}

function drawPoangChairRotated(ctx: CanvasRenderingContext2D, rot: RoomRotation): void {
  if (rot === 0) {
    drawPoangChair(ctx);
  } else if (rot === 1) {
    drawPoangFrontDown(ctx);
  } else if (rot === 2) {
    drawFlippedX(ctx, 64, 44, drawPoangChair);
  } else {
    drawPoangBackUp(ctx);
  }
}

function drawDeskPcRear(ctx: CanvasRenderingContext2D): void {
  // 96x56 (3x1 + 24px top overhang, rot = 2 South wall at top -> Rear View of Gilman Standing Desk + Hero Rear Aeron!)
  const frameOut = '#12161e';
  const metalBase = '#232934';
  const metalMid = '#2f3746';
  const metalHi = '#475266';
  const deskSurface = '#262d38';
  const deskBevelTop = '#444f63';
  const woodOut = DS_OUTLINES.wood;

  fillOval(ctx, 11, 52, 9, 2, SHADOW_AO);
  fillOval(ctx, 84, 52, 9, 2, SHADOW_AO);
  fillOval(ctx, 48, 53, 12, 2, SHADOW_SOFT);

  // Wide crossbar + cable management tray
  outlinedRect(ctx, 13, 36, 70, 6, '#1f2530', frameOut);
  rect(ctx, 14, 37, 68, 1, '#3b4557');
  rect(ctx, 36, 30, 3, 9, '#151922');
  rect(ctx, 57, 30, 3, 9, '#151922');
  rect(ctx, 25, 38, 34, 2, '#141820');

  // Dual black T-style steel legs & feet
  outlinedRect(ctx, 8, 35, 7, 16, metalMid, frameOut);
  rect(ctx, 9, 36, 2, 14, metalHi);
  roundedOutlinedRect(ctx, 5, 49, 13, 4, metalMid, frameOut);
  outlinedRect(ctx, 81, 35, 7, 16, metalMid, frameOut);
  rect(ctx, 82, 36, 2, 14, metalHi);
  roundedOutlinedRect(ctx, 78, 49, 13, 4, metalMid, frameOut);

  // Rear of compact PC tower on left bay (mirrored from front right bay!)
  outlinedRect(ctx, 17, 40, 11, 13, '#1e242f', frameOut);
  rect(ctx, 19, 42, 7, 5, '#131720');
  rect(ctx, 20, 48, 5, 3, '#2d3748');

  // Wide 96px matte-black desktop (rear edge facing viewer!)
  roundedOutlinedRect(ctx, 2, 22, 92, 15, deskSurface, frameOut);
  rect(ctx, 4, 23, 88, 2, deskBevelTop);
  rect(ctx, 3, 34, 90, 2, '#1b2029');
  outlinedRect(ctx, 24, 30, 5, 2, '#141820', '#3d4657');
  outlinedRect(ctx, 68, 30, 5, 2, '#141820', '#3d4657');

  // Coffee mug on left (mirrored from front right!)
  outlinedRect(ctx, 7, 21, 8, 8, '#f7f2e6', DS_OUTLINES.ceramic);
  rect(ctx, 8, 22, 6, 2, '#5c321c');
  rect(ctx, 8, 24, 6, 4, '#faf6ec');
  rect(ctx, 5, 23, 2, 4, DS_OUTLINES.ceramic);

  // Potted succulent on right (mirrored from front left!)
  outlinedRect(ctx, 82, 22, 8, 6, '#d97855', woodOut);
  rect(ctx, 83, 19, 6, 4, '#3d9960');
  rect(ctx, 84, 18, 4, 2, '#6fd48c');

  // Rear of studio speakers
  roundedOutlinedRect(ctx, 16, 16, 7, 11, '#1d222e', frameOut);
  rect(ctx, 18, 19, 3, 4, '#141821');
  roundedOutlinedRect(ctx, 73, 16, 7, 11, '#1d222e', frameOut);
  rect(ctx, 75, 19, 3, 4, '#141821');

  // Rear of DUAL side-by-side monitors (x = 25..46 & x = 49..70) with silver bottom chin edges & dual VESA stands!
  for (const mx of [25, 49]) {
    outlinedRect(ctx, mx + 9, 20, 4, 8, metalBase, frameOut);
    roundedOutlinedRect(ctx, mx, 7, 22, 16, '#232936', frameOut);
    rect(ctx, mx + 2, 8, 18, 2, '#3d475c');
    outlinedRect(ctx, mx + 7, 11, 8, 6, '#1b202b', frameOut); // VESA rear hub
    rect(ctx, mx + 9, 13, 4, 2, '#8b99ad'); // silver rear emblem
    rect(ctx, mx + 1, 21, 20, 1, '#9aa6b5'); // subtle silver chin rim edge
  }

  // HERO REAR VIEW OF HERMAN MILLER AERON (prominent rounded graphite back ring + PostureFit lumbar bar + 5-star base!)
  rect(ctx, 47, 47, 2, 6, '#252b38'); // central pneumatic cylinder
  rect(ctx, 40, 52, 16, 2, '#343d4f'); // 5-star rolling base
  px(ctx, 39, 53, frameOut);
  px(ctx, 43, 53, frameOut);
  px(ctx, 48, 53, frameOut);
  px(ctx, 52, 53, frameOut);
  px(ctx, 56, 53, frameOut);
  // T-armrests
  outlinedRect(ctx, 38, 41, 4, 3, metalMid, frameOut);
  rect(ctx, 39, 44, 2, 3, frameOut);
  outlinedRect(ctx, 54, 41, 4, 3, metalMid, frameOut);
  rect(ctx, 55, 44, 2, 3, frameOut);
  // Iconic rounded graphite Aeron backrest ring + Pellicle mesh + central Y-spine & horizontal PostureFit lumbar bar!
  roundedOutlinedRect(ctx, 40, 35, 16, 12, '#1c212b', frameOut);
  rect(ctx, 42, 36, 12, 1, '#58647a'); // top curved graphite rim
  rect(ctx, 41, 37, 1, 8, '#3d4657');
  rect(ctx, 54, 37, 1, 8, '#3d4657');
  for (let my = 38; my <= 44; my += 2) {
    for (let mx = 43; mx <= 52; mx += 2) {
      px(ctx, mx, my, '#2d3545');
    }
  }
  // Signature horizontal PostureFit lumbar bar & vertical spine
  rect(ctx, 42, 42, 12, 3, '#3f495c');
  rect(ctx, 43, 42, 10, 1, '#687791'); // crisp lumbar highlight
  rect(ctx, 47, 44, 2, 5, '#4b566b'); // central lower spine connecting to tilt box
}

function drawDeskPcSideRight(ctx: CanvasRenderingContext2D): void {
  // 32x96 (1x3 footprint, rot = 1 East wall at top -> Desk flush along LEFT/North wall facing RIGHT!)
  // Includes dual side-by-side silver-chin monitors + side-profile Herman Miller Aeron chair!
  const frameOut = '#12161e';
  const metalMid = '#2f3746';
  const metalHi = '#475266';
  const deskSurface = '#262d38';
  const deskBevel = '#444f63';
  const woodOut = DS_OUTLINES.wood;

  rect(ctx, 4, 90, 24, 4, SHADOW_AO);
  rect(ctx, 26, 6, 4, 86, SHADOW_SOFT);

  // Side-profile black T-style steel feet & columns
  outlinedRect(ctx, 6, 84, 18, 8, metalMid, frameOut);
  rect(ctx, 8, 85, 14, 2, metalHi);

  // Compact matte-black PC tower tucked near south/bottom end of standing desk
  outlinedRect(ctx, 18, 70, 10, 18, '#1e242f', frameOut);
  px(ctx, 26, 84, '#57e396');
  px(ctx, 26, 81, '#6be0ff');

  // Spacious vertical 96px matte-black standing desktop flush along left wall (x = 2..27, y = 2..90)
  roundedOutlinedRect(ctx, 2, 2, 25, 88, deskSurface, frameOut);
  rect(ctx, 3, 4, 3, 84, deskBevel);
  rect(ctx, 24, 4, 2, 84, '#191e28');
  rect(ctx, 23, 4, 1, 84, '#3a4457');

  // Extended dark desk mat on right half of desktop
  outlinedRect(ctx, 14, 22, 10, 52, '#1b2029', '#323a4a');

  // Tiny potted desk succulent at North/top end (y = 5..13)
  outlinedRect(ctx, 10, 6, 8, 7, '#d97855', woodOut);
  rect(ctx, 11, 4, 6, 4, '#3d9960');
  rect(ctx, 12, 3, 4, 2, '#6fd48c');

  // Compact flanking studio speakers (y = 15..22 and y = 69..76)
  roundedOutlinedRect(ctx, 6, 15, 8, 7, '#202633', frameOut);
  rect(ctx, 12, 16, 2, 5, '#434f66');
  roundedOutlinedRect(ctx, 6, 69, 8, 7, '#202633', frameOut);
  rect(ctx, 12, 70, 2, 5, '#434f66');

  // Dual side-profile silver-chin monitors facing RIGHT (y = 24..44 and y = 47..67)
  for (const my of [24, 47]) {
    outlinedRect(ctx, 6, my + 6, 5, 8, '#2d3544', frameOut);
    roundedOutlinedRect(ctx, 5, my, 9, 20, '#232936', frameOut);
    rect(ctx, 12, my + 1, 3, 18, '#2e5e7a'); // calm right-facing screen glass
    rect(ctx, 13, my + 2, 2, 16, '#53a5bd');
    rect(ctx, 13, my + 17, 2, 2, '#b8c2ce'); // silver bottom chin edge
  }
  // Tiny pink sticky note pixel on the second monitor!
  rect(ctx, 13, 48, 2, 2, '#f29cb3');

  // Stealth all-black 65% mechanical keyboard & matte wireless mouse
  outlinedRect(ctx, 16, 34, 5, 22, '#1e232d', '#10131a');
  rect(ctx, 18, 36, 2, 18, '#343d4d');
  roundedOutlinedRect(ctx, 17, 60, 5, 6, '#252b38', frameOut);

  // Ceramic cream coffee mug at South/bottom end (y = 80..87 -> steam at x=16, y=79!)
  outlinedRect(ctx, 12, 80, 8, 7, '#f7f2e6', DS_OUTLINES.ceramic);
  rect(ctx, 13, 81, 6, 2, '#5c321c');
  rect(ctx, 20, 82, 2, 3, DS_OUTLINES.ceramic);

  // Side-profile Herman Miller Aeron tucked neatly against center-right edge (x = 21..31, y = 39..57)!
  roundedOutlinedRect(ctx, 21, 41, 8, 14, '#1c212b', frameOut); // contoured Pellicle seat pan
  rect(ctx, 22, 42, 6, 2, '#3d4657');
  // Iconic S-curved Aeron backrest profile + lumbar bump on outer right edge
  roundedOutlinedRect(ctx, 26, 39, 5, 18, '#232936', frameOut);
  rect(ctx, 28, 41, 2, 14, '#4c5669'); // silver-graphite curved rim
  rect(ctx, 27, 46, 3, 4, '#5c6980'); // PostureFit lumbar pad bump
  // T-armrest profile
  rect(ctx, 22, 45, 6, 2, '#394254');
  rect(ctx, 22, 51, 6, 2, '#394254');
}

function drawDeskPcSideLeft(ctx: CanvasRenderingContext2D): void {
  // 32x96 (1x3 footprint, rot = 3 West wall at top -> Desk flush along RIGHT/North wall facing LEFT!)
  // Mirror horizontally AND vertically so succulent stays at South end & mug stays at North end truthfully!
  const tmp = createOffscreen(32, 96);
  drawDeskPcSideRight(get2d(tmp));
  ctx.save();
  ctx.translate(32, 96);
  ctx.scale(-1, -1);
  ctx.drawImage(tmp, 0, 0);
  ctx.restore();
}

function drawDeskPcRotated(
  ctx: CanvasRenderingContext2D,
  animFrame: number,
  rot: RoomRotation
): void {
  if (rot === 0) {
    drawDeskPc(ctx, animFrame);
  } else if (rot === 2) {
    drawDeskPcRear(ctx);
  } else if (rot === 1) {
    drawDeskPcSideRight(ctx);
  } else {
    drawDeskPcSideLeft(ctx);
  }
}

function drawTvCabinetFrontDown(ctx: CanvasRenderingContext2D): void {
  // 64x56 (2x1 footprint + 24px top overhang, rot = 3 West wall at top!)
  // HERO FRONT VIEW facing straight DOWN against the sky-blue West wall!
  const cabOut = '#4a586e';
  const cabTop = '#ffffff';
  const cabWhite = '#f1f5fa';
  const cabShade = '#d6dfeb';
  const cabDeep = '#b5c2d4';
  const tvOut = '#12161f';
  const tvBody = '#222836';

  rect(ctx, 3, 51, 58, 4, SHADOW_AO);

  // Dark charcoal recessed kickboard at bottom of row y=2
  outlinedRect(ctx, 4, 48, 56, 5, '#2a3342', '#171d28');
  rect(ctx, 5, 49, 54, 1, '#3d4a5e');

  // Crisp pearl-white modern 3-door cabinet (back edge at y=22 flush on West wall seam y=24!)
  outlinedRect(ctx, 2, 22, 60, 28, cabWhite, cabOut);
  rect(ctx, 3, 23, 58, 7, cabTop); // sunlit top surface
  rect(ctx, 3, 29, 58, 1, cabDeep); // front top edge

  // 3 sleek paneled cabinet doors with dark vertical recessed handle slits
  for (let d = 0; d < 3; d++) {
    const dx = 4 + d * 19;
    outlinedRect(ctx, dx, 31, 18, 17, cabWhite, cabDeep);
    rect(ctx, dx + 1, 32, 16, 2, cabTop);
    rect(ctx, dx + 1, 45, 16, 2, cabShade);
    rect(ctx, dx + 8, 34, 2, 5, '#3b4659'); // dark recessed handle slit
  }

  // Reed diffuser bottle with fanned matte-black sticks on left top corner (x = 5..12)
  px(ctx, 6, 12, '#1a1e26');
  px(ctx, 7, 13, '#1a1e26');
  px(ctx, 8, 11, '#1a1e26');
  px(ctx, 8, 12, '#1a1e26');
  px(ctx, 8, 13, '#1a1e26');
  px(ctx, 10, 12, '#1a1e26');
  px(ctx, 9, 13, '#1a1e26');
  outlinedRect(ctx, 6, 15, 5, 9, '#e6dcc8', '#524b42');
  rect(ctx, 7, 17, 3, 6, '#c7a473');
  rect(ctx, 7, 15, 3, 1, '#252a36');
  px(ctx, 7, 18, '#f5e6c8');

  // Sleek matte-black flatscreen TV facing STRAIGHT AT YOU! (x = 15..57, y = 2..26)
  outlinedRect(ctx, 27, 23, 18, 4, tvBody, tvOut); // low wide pedestal base
  rect(ctx, 29, 24, 14, 1, '#475369');
  outlinedRect(ctx, 34, 20, 4, 4, '#1b202b', tvOut);
  // Thin-bezel flatscreen display housing
  roundedOutlinedRect(ctx, 15, 2, 42, 20, tvBody, tvOut);
  rect(ctx, 17, 3, 38, 1, '#48546b');
  // Deep glossy dark-blue-gray flatscreen glass
  outlinedRect(ctx, 17, 4, 38, 16, '#1c2638', '#10141c');
  rect(ctx, 18, 5, 36, 14, '#22314a');
  // Calm diagonal glossy screen reflections (zero flashing!)
  for (let i = 0; i < 10; i++) {
    rect(ctx, 22 + i * 2, 6 + i, 5, 2, '#364d70');
  }
  for (let i = 0; i < 6; i++) {
    rect(ctx, 25 + i * 2, 7 + i, 2, 1, '#526f99');
  }
  // Single tiny steady teal standby power dot
  px(ctx, 52, 20, '#54c7b8');
}

function drawTvCabinetRear(ctx: CanvasRenderingContext2D): void {
  // 64x54 (2x1 + 22px top overhang, rot = 1 East wall at top -> Rear View of TV Cabinet!)
  const cabOut = '#4a586e';
  const cabWhite = '#e8eef5';
  const tvOut = '#12161f';

  rect(ctx, 3, 49, 58, 4, SHADOW_AO);
  outlinedRect(ctx, 4, 46, 56, 5, '#2a3342', '#171d28');
  outlinedRect(ctx, 2, 20, 60, 28, cabWhite, cabOut);
  rect(ctx, 3, 21, 58, 4, '#ffffff');
  rect(ctx, 4, 26, 56, 20, '#dce4ef'); // clean rear cabinet panel
  // Reed diffuser on right side in rear view
  px(ctx, 54, 11, '#1a1e26');
  px(ctx, 56, 10, '#1a1e26');
  px(ctx, 58, 11, '#1a1e26');
  outlinedRect(ctx, 53, 14, 5, 8, '#e6dcc8', '#524b42');
  rect(ctx, 54, 16, 3, 5, '#c7a473');
  // Rear housing of flatscreen TV + VESA bracket + cord
  outlinedRect(ctx, 25, 19, 4, 5, '#222836', tvOut);
  roundedOutlinedRect(ctx, 7, 2, 42, 19, '#1f2533', tvOut);
  rect(ctx, 9, 3, 38, 2, '#3a4457');
  outlinedRect(ctx, 22, 7, 12, 8, '#161b26', tvOut); // VESA rear mount
  rect(ctx, 27, 15, 2, 10, '#131720'); // power cord tucked cleanly down back
}

function drawTvCabinetRotated(ctx: CanvasRenderingContext2D, rot: RoomRotation): void {
  if (rot === 0) {
    drawTvCabinet(ctx);
  } else if (rot === 3) {
    drawTvCabinetFrontDown(ctx);
  } else if (rot === 2) {
    drawFlippedX(ctx, 32, 74, drawTvCabinet);
  } else {
    drawTvCabinetRear(ctx);
  }
}

function drawMiniFridgeFrontDown(ctx: CanvasRenderingContext2D): void {
  // 32x32 (rot = 3 West wall at top -> HERO FRONT-FACING charcoal-silver mini fridge!)
  const fridgeOut = '#1a202e';
  rect(ctx, 3, 27, 26, 4, SHADOW_AO);
  rect(ctx, 5, 28, 4, 2, fridgeOut);
  rect(ctx, 23, 28, 4, 2, fridgeOut);

  roundedOutlinedRect(ctx, 3, 3, 26, 26, '#4c596e', fridgeOut);
  // Brushed metallic top surface
  rect(ctx, 4, 4, 24, 6, '#717f96');
  rect(ctx, 5, 4, 22, 2, '#919fb8');
  rect(ctx, 4, 9, 24, 1, '#2d3545');
  // Full-width brushed charcoal-silver front door
  outlinedRect(ctx, 4, 10, 24, 18, '#58667d', '#242c3b');
  rect(ctx, 5, 11, 22, 3, '#6e7e99');
  rect(ctx, 5, 24, 22, 3, '#3f4a5e');
  // Sleek recessed vertical door handle on right edge
  outlinedRect(ctx, 22, 13, 4, 7, '#232b3a', '#141924');
  rect(ctx, 23, 14, 2, 5, '#3b475c');
  // Cute colorful fridge magnets pinned on front door!
  rect(ctx, 7, 14, 3, 2, '#f0be4d');
  px(ctx, 7, 14, '#fff3b8');
  rect(ctx, 13, 16, 3, 2, '#e06557');
  rect(ctx, 8, 20, 3, 2, '#57c294');
  rect(ctx, 15, 21, 2, 2, '#68b8e8');
}

function drawMiniFridgeRear(ctx: CanvasRenderingContext2D): void {
  // 32x32 (rot = 1 East wall at top -> Clean Rear Condenser Panel!)
  const fridgeOut = '#1a202e';
  rect(ctx, 3, 27, 26, 4, SHADOW_AO);
  roundedOutlinedRect(ctx, 3, 3, 26, 26, '#384152', fridgeOut);
  rect(ctx, 4, 4, 24, 6, '#5c687d');
  rect(ctx, 5, 4, 22, 2, '#78869e');
  // Rear condenser coil grille lines
  outlinedRect(ctx, 6, 11, 20, 12, '#242b38', '#141924');
  for (let gy = 13; gy < 22; gy += 2) {
    rect(ctx, 7, gy, 18, 1, '#141821');
  }
  // Bottom compressor recess
  rect(ctx, 7, 24, 18, 4, '#1b202b');
}

function drawMiniFridgeRotated(ctx: CanvasRenderingContext2D, rot: RoomRotation): void {
  if (rot === 0) {
    drawMiniFridge(ctx);
  } else if (rot === 3) {
    drawMiniFridgeFrontDown(ctx);
  } else if (rot === 2) {
    drawFlippedX(ctx, 32, 32, drawMiniFridge);
  } else {
    drawMiniFridgeRear(ctx);
  }
}

function drawNordkisaNightstandRotated(ctx: CanvasRenderingContext2D, rot: RoomRotation): void {
  // IKEA NORDKISA is cleanly two-way symmetrical — orient watchbox & stacked book per rotation!
  if (rot === 0 || rot === 1) {
    drawNordkisaNightstand(ctx);
  } else {
    drawFlippedX(ctx, 32, 32, drawNordkisaNightstand);
  }
}

function drawDeskLampRotated(
  ctx: CanvasRenderingContext2D,
  lampOn: boolean,
  rot: RoomRotation
): void {
  if (rot === 0 || rot === 1) {
    drawDeskLamp(ctx, lampOn);
  } else {
    drawFlippedX(ctx, 32, 56, (sctx) => drawDeskLamp(sctx, lampOn));
  }
}

function drawRugRotated(
  ctx: CanvasRenderingContext2D,
  wPx: number,
  hPx: number,
  rot: RoomRotation
): void {
  if (rot === 0) {
    drawRug(ctx, wPx, hPx);
    return;
  }
  // Draw canonical rug and rotate CCW by rot * 90deg so abstract marbling rotates truthfully with the room!
  const canonW = rot % 2 === 0 ? wPx : hPx;
  const canonH = rot % 2 === 0 ? hPx : wPx;
  const base = createOffscreen(canonW, canonH);
  drawRug(get2d(base), canonW, canonH);

  ctx.save();
  if (rot === 1) {
    ctx.translate(0, hPx);
    ctx.rotate(-Math.PI / 2);
  } else if (rot === 2) {
    ctx.translate(wPx, hPx);
    ctx.rotate(Math.PI);
  } else {
    // rot === 3
    ctx.translate(wPx, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.drawImage(base, 0, 0);
  ctx.restore();
}

// ============================================================================
// BATHROOM & DOORWAY GEN 4 DS SPRITES (Calm, Colored Outlines, Zero Flashing)
// ============================================================================

function drawCharcoalDoormat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  arrowDir: 'left' | 'right' | 'up' | 'down'
): void {
  const matOut = '#1a202c';
  const matDark = '#2d3647';
  const matMid = '#3f4b61';
  const matHi = '#55637d';
  const accent = '#f2d896';

  rect(ctx, x + 1, y + h, w - 1, 2, SHADOW_SOFT);
  roundedOutlinedRect(ctx, x, y, w, h, matMid, matOut);
  rect(ctx, x + 2, y + 2, w - 4, h - 4, matDark);
  // Subtle woven charcoal ribs
  for (let ry = y + 3; ry < y + h - 3; ry += 2) {
    rect(ctx, x + 3, ry, w - 6, 1, matHi);
  }
  rect(ctx, x + 2, y + 1, w - 4, 1, matHi);

  // Subtle warm cream chevron cue pointing toward the doorway
  const cx = Math.floor(x + w / 2);
  const cy = Math.floor(y + h / 2);
  if (arrowDir === 'left') {
    px(ctx, cx - 2, cy, accent);
    px(ctx, cx - 1, cy - 1, accent);
    px(ctx, cx - 1, cy + 1, accent);
    px(ctx, cx, cy - 2, '#d4b872');
    px(ctx, cx, cy + 2, '#d4b872');
  } else if (arrowDir === 'right') {
    px(ctx, cx + 2, cy, accent);
    px(ctx, cx + 1, cy - 1, accent);
    px(ctx, cx + 1, cy + 1, accent);
    px(ctx, cx, cy - 2, '#d4b872');
    px(ctx, cx, cy + 2, '#d4b872');
  } else if (arrowDir === 'up') {
    px(ctx, cx, cy - 2, accent);
    px(ctx, cx - 1, cy - 1, accent);
    px(ctx, cx + 1, cy - 1, accent);
    px(ctx, cx - 2, cy, '#d4b872');
    px(ctx, cx + 2, cy, '#d4b872');
  } else {
    px(ctx, cx, cy + 2, accent);
    px(ctx, cx - 1, cy + 1, accent);
    px(ctx, cx + 1, cy + 1, accent);
    px(ctx, cx - 2, cy, '#d4b872');
    px(ctx, cx + 2, cy, '#d4b872');
  }
}

function drawBathroomDoorRotated(ctx: CanvasRenderingContext2D, rot: RoomRotation): void {
  const frameOut = '#3f4f66';
  const frameWhite = '#f4f8fc';
  const frameShade = '#cdd8e6';

  if (rot === 0) {
    // 32x32 (North view): Left-wall white doorframe strip flush on x = 0 + dark shadow recess + doormat
    rect(ctx, 0, 2, 5, 28, frameOut);
    rect(ctx, 1, 3, 3, 26, frameWhite);
    rect(ctx, 3, 4, 1, 24, frameShade);
    // Inviting dark dungeon doorway recess along inner edge
    rect(ctx, 0, 6, 3, 20, '#141a29');
    rect(ctx, 3, 7, 2, 18, 'rgba(16, 22, 36, 0.45)');
    // Subtle light sill threshold
    rect(ctx, 4, 6, 2, 20, '#d8e2ee');
    rect(ctx, 5, 7, 1, 18, '#ffffff');
    drawCharcoalDoormat(ctx, 9, 8, 17, 16, 'left');
  } else if (rot === 3) {
    // 32x78 (West wall rotated to top -> 46px wall overhang + 32px floor tile!)
    // Crisp white 6-panel bathroom door flush on the sky-blue West wall + brushed doorknob + doormat!
    const doorH = 46;
    rect(ctx, 1, 2, 30, doorH - 1, SHADOW_SOFT);
    // Molded white outer casing
    outlinedRect(ctx, 2, 0, 28, doorH, frameWhite, frameOut);
    rect(ctx, 3, 1, 26, 2, '#ffffff');
    // Crisp white paneled door slab
    outlinedRect(ctx, 5, 3, 22, doorH - 3, '#ffffff', '#6d7f99');
    rect(ctx, 6, 4, 20, 1, '#ffffff');
    rect(ctx, 6, doorH - 3, 20, 2, '#dce4f0');

    // 4 clean sculpted recessed bathroom door panels (2x2)
    const panels: Array<[number, number]> = [
      [7, 12],
      [23, 16],
    ];
    for (const [py, ph] of panels) {
      for (const px0 of [8, 17]) {
        rect(ctx, px0, py, 7, ph, '#cfd9e8');
        rect(ctx, px0 + 1, py + 1, 6, ph - 1, '#ffffff');
        rect(ctx, px0 + 1, py + 1, 5, ph - 2, '#f3f7fc');
      }
    }

    // Brushed chrome doorknob on right side
    outlinedRect(ctx, 22, 22, 4, 4, '#dce6f2', '#4c5c75');
    px(ctx, 23, 23, '#ffffff');
    // Clean threshold sill at y = 46..48
    rect(ctx, 4, 45, 24, 3, '#cfd9e6');
    rect(ctx, 5, 46, 22, 1, '#ffffff');
    // Charcoal woven doormat on floor tile (y = 51..67)
    drawCharcoalDoormat(ctx, 6, 51, 20, 16, 'up');
  } else if (rot === 2) {
    // 32x32 (South view): West wall is now on the RIGHT edge (x = 27..31)
    rect(ctx, 27, 2, 5, 28, frameOut);
    rect(ctx, 28, 3, 3, 26, frameWhite);
    rect(ctx, 28, 4, 1, 24, frameShade);
    rect(ctx, 29, 6, 3, 20, '#141a29');
    rect(ctx, 27, 7, 2, 18, 'rgba(16, 22, 36, 0.45)');
    rect(ctx, 26, 6, 2, 20, '#d8e2ee');
    rect(ctx, 26, 7, 1, 18, '#ffffff');
    drawCharcoalDoormat(ctx, 6, 8, 17, 16, 'right');
  } else {
    // 32x32 (East view): West wall is now along the BOTTOM edge (y = 27..31)
    rect(ctx, 2, 27, 28, 5, frameOut);
    rect(ctx, 3, 28, 26, 3, frameWhite);
    rect(ctx, 6, 29, 20, 3, '#141a29');
    rect(ctx, 6, 26, 20, 2, '#d8e2ee');
    rect(ctx, 7, 26, 18, 1, '#ffffff');
    drawCharcoalDoormat(ctx, 7, 6, 18, 16, 'down');
  }
}

function drawBathroomExit(ctx: CanvasRenderingContext2D): void {
  // 32x32 walkable exit threshold on right edge of bathroom (x = 5, y = 5) leading back to bedroom
  const frameOut = '#3f4f66';
  const frameWhite = '#f4f8fc';

  // Soft warm bedroom light spill across threshold floor
  rect(ctx, 20, 5, 8, 22, 'rgba(255, 224, 152, 0.22)');
  rect(ctx, 23, 6, 5, 20, 'rgba(255, 236, 182, 0.3)');

  // Crisp right-wall molded white doorframe strip
  rect(ctx, 27, 2, 5, 28, frameOut);
  rect(ctx, 28, 3, 3, 26, frameWhite);
  // Warm amber bedroom doorway glow sliver
  rect(ctx, 29, 6, 3, 20, '#e8c47c');
  rect(ctx, 30, 7, 2, 18, '#fff2c9');
  // Threshold sill
  rect(ctx, 26, 6, 2, 20, '#d8e2ee');
  rect(ctx, 26, 7, 1, 18, '#ffffff');

  drawCharcoalDoormat(ctx, 5, 8, 17, 16, 'right');
}

function drawShowerTub(ctx: CanvasRenderingContext2D): void {
  // 64x64 (2x2) — Cozy modern walk-in tiled glass shower / tub with chrome hardware & glossy glass
  const frameOut = '#3b4a61';
  const chromeHi = '#f0f6fc';
  const chromeMid = '#a5b4c7';
  const chromeDark = '#5c6c82';

  // Grounded drop shadow
  rect(ctx, 3, 60, 59, 4, SHADOW_AO);
  rect(ctx, 60, 6, 3, 56, SHADOW_SOFT);

  // Outer sleek white porcelain / stone shower curb base (x = 2..61, y = 2..61)
  roundedOutlinedRect(ctx, 2, 2, 59, 59, '#edf3f9', frameOut);
  rect(ctx, 4, 3, 55, 2, '#ffffff');

  // Back tiled shower interior wall (y = 4..20)
  rect(ctx, 5, 5, 53, 16, '#c2d3e3');
  for (let ty = 6; ty < 20; ty += 5) {
    for (let tx = 6; tx < 57; tx += 10) {
      rect(ctx, tx, ty, 9, 4, '#eef5fc');
      rect(ctx, tx, ty, 9, 1, '#ffffff');
    }
  }

  // Wet non-slip pale mosaic shower floor pan (x = 5..57, y = 21..56)
  outlinedRect(ctx, 5, 21, 53, 36, '#dce9f4', '#8ea3ba');
  for (let py = 23; py < 55; py += 6) {
    for (let px0 = 7; px0 < 56; px0 += 6) {
      rect(ctx, px0, py, 4, 4, (px0 + py) % 12 === 0 ? '#eef6fd' : '#cde0f0');
    }
  }

  // Brushed chrome center floor drain (x = 28..35, y = 37..42)
  outlinedRect(ctx, 28, 37, 8, 6, chromeMid, chromeDark);
  rect(ctx, 29, 38, 6, 1, chromeHi);
  px(ctx, 30, 40, '#3a4659');
  px(ctx, 32, 40, '#3a4659');
  px(ctx, 34, 40, '#3a4659');

  // Chrome rainfall showerhead riser pipe, disc head & temperature diverter on back-left wall
  rect(ctx, 18, 6, 2, 16, chromeDark);
  rect(ctx, 19, 6, 1, 15, chromeHi);
  // Curved overhead rainfall arm + disc showerhead
  rect(ctx, 18, 6, 11, 2, chromeDark);
  rect(ctx, 19, 6, 9, 1, chromeHi);
  outlinedRect(ctx, 24, 8, 10, 4, chromeMid, chromeDark);
  rect(ctx, 25, 9, 8, 1, chromeHi);
  // Subtle serene water mist streaks beneath showerhead
  rect(ctx, 26, 13, 1, 5, 'rgba(220, 244, 255, 0.72)');
  rect(ctx, 29, 14, 1, 6, 'rgba(220, 244, 255, 0.72)');
  rect(ctx, 32, 13, 1, 5, 'rgba(220, 244, 255, 0.72)');
  // Wall temperature mixer valve
  outlinedRect(ctx, 17, 15, 4, 4, chromeHi, chromeDark);
  px(ctx, 19, 17, '#58a8d8');

  // Corner chrome shower caddy with tiny shampoo & eucalyptus soap bottles (x = 45..55, y = 10..19)
  outlinedRect(ctx, 45, 16, 10, 3, chromeMid, chromeDark);
  outlinedRect(ctx, 46, 11, 4, 6, '#58a89a', '#2c5c54'); // eucalyptus wash bottle
  px(ctx, 47, 10, '#ffffff');
  outlinedRect(ctx, 51, 12, 3, 5, '#e8b86d', '#7a5926'); // amber shampoo bottle
  px(ctx, 52, 11, '#ffffff');

  // Translucent pale-blue frameless glass enclosure panel across front & right edge!
  ctx.fillStyle = 'rgba(156, 214, 240, 0.32)';
  ctx.fillRect(6, 5, 52, 52);

  // Diagonal glossy glass highlight streaks (calm & steady)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  for (let i = 0; i < 12; i++) {
    ctx.fillRect(10 + i * 2, 26 + i * 2, 3, 2);
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  for (let i = 0; i < 8; i++) {
    ctx.fillRect(36 + i * 2, 24 + i * 2, 2, 2);
  }

  // Crisp chrome top/front glass rails & vertical glass door handle
  rect(ctx, 4, 55, 55, 3, chromeDark);
  rect(ctx, 5, 56, 53, 1, chromeHi);
  rect(ctx, 57, 5, 3, 53, chromeDark);
  rect(ctx, 58, 6, 1, 51, chromeHi);
  // Glass door vertical chrome handle on right-front edge
  outlinedRect(ctx, 52, 44, 3, 9, chromeHi, chromeDark);
}

function drawVanitySink(ctx: CanvasRenderingContext2D): void {
  // 64x32 (2x1 bottom-wall vanity, ZERO topOverhang — faces UP/North cleanly into the Bathroom!)
  const cabOut = '#2d3748';
  const cabBody = '#45546b';
  const cabHi = '#60738f';
  const counterOut = '#4e5f78';
  const chromeHi = '#f4f8fc';
  const chromeMid = '#b8c7d9';
  const chromeDark = '#52637a';

  // Subtle grounded ambient occlusion shadow along the North floor edge (y = 0..2)
  rect(ctx, 3, 0, 58, 3, SHADOW_AO);
  rect(ctx, 2, 2, 60, 2, SHADOW_SOFT);

  // Sleek slate-navy vanity cabinet north rim & recessed lip (y = 2..5)
  outlinedRect(ctx, 2, 2, 60, 5, cabBody, cabOut);
  rect(ctx, 4, 3, 56, 1, cabHi);

  // Crisp white quartz / porcelain countertop facing UP into the room (x = 2..61, y = 4..26)
  roundedOutlinedRect(ctx, 2, 4, 60, 23, '#f4f8fc', counterOut);
  rect(ctx, 4, 5, 56, 2, '#ffffff'); // sunlit north countertop bevel
  rect(ctx, 4, 7, 56, 17, '#eef4fa');
  rect(ctx, 3, 24, 58, 2, '#c8d5e4'); // soft south backsplash shadow lip

  // Recessed glossy white oval porcelain sink basin (x = 18..45, y = 7..21)
  roundedOutlinedRect(ctx, 18, 7, 28, 15, '#dce9f5', '#7f93ad');
  rect(ctx, 20, 8, 24, 13, '#eaf3fb');
  rect(ctx, 21, 8, 22, 2, '#c8dced'); // inner north rim depth shade
  rect(ctx, 21, 18, 22, 2, '#ffffff'); // inner south porcelain catchlight
  rect(ctx, 20, 10, 2, 9, '#f6fbff');
  // Brushed chrome drain stopper centered in basin
  outlinedRect(ctx, 30, 12, 4, 4, chromeMid, chromeDark);
  px(ctx, 31, 13, chromeHi);

  // Chrome hot/cold mixer levers & arched gooseneck faucet curving UP/North from south rim into basin!
  outlinedRect(ctx, 25, 22, 4, 3, chromeHi, chromeDark);
  outlinedRect(ctx, 35, 22, 4, 3, chromeHi, chromeDark);
  outlinedRect(ctx, 29, 21, 6, 4, chromeHi, chromeDark);
  rect(ctx, 31, 15, 2, 8, chromeDark); // spout curving upward/north over the bowl
  rect(ctx, 31, 16, 1, 6, chromeHi);
  rect(ctx, 31, 14, 2, 2, '#9ec0d9'); // crisp spout tip facing north

  // Mint ceramic hand soap pump on left counter (x = 7..13, y = 13..22)
  rect(ctx, 7, 12, 6, 2, SHADOW_SOFT);
  outlinedRect(ctx, 7, 13, 6, 9, '#76c4b0', '#2e6357');
  rect(ctx, 8, 14, 2, 7, '#a6e3d3');
  rect(ctx, 9, 11, 2, 3, chromeHi);
  px(ctx, 9, 10, chromeDark); // pump nozzle facing north

  // Glazed ceramic toothbrush cup with two colorful toothbrushes on right counter (x = 51..56, y = 13..22)
  rect(ctx, 51, 12, 6, 2, SHADOW_SOFT);
  outlinedRect(ctx, 51, 14, 6, 8, '#f2ede2', '#6b6257');
  rect(ctx, 52, 15, 4, 2, '#ffffff');
  rect(ctx, 52, 11, 2, 4, '#4ea8d9'); // blue toothbrush
  px(ctx, 52, 11, '#a8e0ff');
  rect(ctx, 55, 12, 2, 3, '#f08a8a'); // coral toothbrush
  px(ctx, 55, 12, '#ffd0d0');

  // Subtle thin backlit mirror edge rim tucked cleanly along the very bottom/south wall (y = 27..31)
  rect(ctx, 6, 26, 52, 2, 'rgba(244, 250, 255, 0.78)'); // soft steady warm-white LED edge strip
  outlinedRect(ctx, 7, 27, 50, 5, '#cfe7f7', '#3a495e');
  rect(ctx, 8, 28, 48, 2, '#eaf6ff');
  rect(ctx, 10, 28, 18, 1, '#ffffff');
  rect(ctx, 34, 28, 14, 1, '#ffffff');
}

function drawToilet(ctx: CanvasRenderingContext2D): void {
  // 32x32 (1x1) — Crisp white porcelain Gen 4 DS toilet with sculpted tank, chrome handle & bowl
  const out = '#4c5d75';
  const porcHi = '#ffffff';
  const porcMid = '#edf3f9';
  const porcShade = '#cdd8e6';

  fillOval(ctx, 16, 28, 10, 3, SHADOW_AO);

  // Pedestal base
  outlinedRect(ctx, 10, 21, 12, 8, porcShade, out);
  rect(ctx, 11, 22, 10, 5, porcMid);

  // Sculpted back porcelain tank (x = 6..25, y = 3..14)
  roundedOutlinedRect(ctx, 6, 3, 20, 11, porcMid, out);
  rect(ctx, 8, 4, 16, 2, porcHi);
  rect(ctx, 7, 12, 18, 1, porcShade);
  // Brushed chrome flush lever on left side of tank
  rect(ctx, 4, 7, 4, 2, '#5a6b82');
  rect(ctx, 4, 7, 3, 1, '#ffffff');

  // Rounded closed porcelain toilet seat lid & bowl (x = 7..24, y = 13..25)
  roundedOutlinedRect(ctx, 7, 13, 18, 12, porcMid, out);
  roundedOutlinedRect(ctx, 9, 14, 14, 9, porcHi, '#9eb0c7');
  rect(ctx, 10, 15, 12, 6, porcMid);
  rect(ctx, 11, 15, 10, 2, porcHi);
  rect(ctx, 9, 23, 14, 1, porcShade);
}

function drawBathMat(ctx: CanvasRenderingContext2D): void {
  // 64x32 (2x1, non-solid) — Plush charcoal-slate ribbed cotton bath mat
  const out = '#202836';
  const base = '#3b475c';
  const hi = '#556580';
  const shade = '#2d3748';

  rect(ctx, 4, 26, 57, 3, SHADOW_SOFT);
  roundedOutlinedRect(ctx, 3, 5, 58, 22, base, out);
  // Inner stitched waffle border
  outlinedRect(ctx, 6, 8, 52, 16, shade, '#4c5b75');
  // Soft plush vertical/horizontal cotton ribs
  for (let rx = 8; rx < 56; rx += 4) {
    rect(ctx, rx, 9, 2, 14, hi);
    rect(ctx, rx + 2, 9, 1, 14, base);
  }
  rect(ctx, 5, 6, 54, 1, hi);
}

function drawTowelRack(ctx: CanvasRenderingContext2D): void {
  // 32x32 (wall-mounted on y = 1) — Brushed chrome towel bar + fluffy folded slate & cream towel
  const chromeOut = '#3d4c61';
  const chromeHi = '#f2f7fc';

  // Subtle wall shadow
  rect(ctx, 4, 12, 24, 16, 'rgba(20, 28, 44, 0.16)');

  // Chrome mounting brackets & horizontal bar
  outlinedRect(ctx, 3, 8, 4, 5, chromeHi, chromeOut);
  outlinedRect(ctx, 25, 8, 4, 5, chromeHi, chromeOut);
  rect(ctx, 6, 9, 20, 3, chromeOut);
  rect(ctx, 6, 10, 20, 1, chromeHi);

  // Fluffy folded slate-blue bath towel draping neatly over bar
  roundedOutlinedRect(ctx, 8, 9, 16, 17, '#58789c', '#24364d');
  rect(ctx, 9, 10, 14, 2, '#83a4c7'); // rounded top fold catchlight
  rect(ctx, 9, 12, 14, 11, '#688ab0');
  // Crisp cream waffle stripe hem near bottom of towel
  rect(ctx, 9, 21, 14, 2, '#eef3f8');
  rect(ctx, 9, 23, 14, 2, '#4a688a');
  // Soft vertical textile pleat lines
  rect(ctx, 13, 12, 1, 12, '#517094');
  rect(ctx, 19, 12, 1, 12, '#517094');
}

function drawBathPlant(ctx: CanvasRenderingContext2D): void {
  // 32x32 (1x1) — Lush eucalyptus & feathery bathroom fern in a clean glazed white ceramic pot
  const potOut = '#4a5a70';
  const leafOut = '#1e4a38';

  fillOval(ctx, 16, 28, 9, 3, SHADOW_AO);

  // Clean glazed white ribbed ceramic planter pot (x = 9..22, y = 18..29)
  outlinedRect(ctx, 9, 18, 14, 11, '#f2f6fa', potOut);
  rect(ctx, 8, 17, 16, 3, potOut);
  rect(ctx, 9, 18, 14, 1, '#ffffff');
  rect(ctx, 10, 20, 4, 8, '#ffffff');
  rect(ctx, 18, 20, 4, 8, '#d4dfe8');
  rect(ctx, 10, 27, 12, 1, '#bcc9d9');
  // Rich dark potting soil
  rect(ctx, 10, 19, 12, 2, '#4f3728');

  // Lush silver-green eucalyptus stems & emerald fern fronds fanning upward
  const drawLeaf = (lx: number, ly: number, w: number, h: number, col: string, hi: string) => {
    roundedOutlinedRect(ctx, lx, ly, w, h, col, leafOut);
    rect(ctx, lx + 1, ly + 1, Math.max(1, w - 3), 1, hi);
  };
  // Stems
  rect(ctx, 15, 9, 2, 10, '#2a6b52');
  rect(ctx, 11, 11, 2, 8, '#2a6b52');
  rect(ctx, 19, 11, 2, 8, '#2a6b52');

  // Rounded eucalyptus & fern leaves
  drawLeaf(5, 11, 8, 6, '#4fa382', '#82d1b2');
  drawLeaf(19, 11, 8, 6, '#439475', '#76c4a6');
  drawLeaf(8, 6, 8, 6, '#5cb592', '#94e3c4');
  drawLeaf(16, 6, 8, 6, '#4fa382', '#82d1b2');
  drawLeaf(12, 3, 8, 6, '#6bc4a1', '#a8f0d4');
  drawLeaf(11, 13, 10, 5, '#3b876a', '#6bc4a1');
}

export function renderFurnitureItem(
  ctx: CanvasRenderingContext2D,
  item: FurnitureItem,
  ambient: AmbientState,
  resolvedTime: ResolvedTimeOfDay,
  animFrame: number,
  tileSize = TILE_SIZE,
  rotation: RoomRotation = 0
): void {
  const kind = normalizeFurnitureType(item.type);
  const wPx = Math.max(1, item.width) * TILE_SIZE;
  const hPx = Math.max(1, item.height) * TILE_SIZE;
  const isWallDecor =
    kind === 'window' || kind === 'corkboard' || kind === 'poster' || kind === 'towel_rack';
  // Hang Doberman Crochet Art (`poster`) higher on the sky-blue wall (-22px) so it clears the dual desk monitors cleanly!
  const wallOffsetLogical = kind === 'poster' ? 22 : 10;
  const wallOffsetY =
    isWallDecor && item.y === 1 ? -Math.round((wallOffsetLogical / TILE_SIZE) * tileSize) : 0;
  const destX = item.x * tileSize;
  const destY = item.y * tileSize + wallOffsetY;
  const destW = Math.max(1, item.width) * tileSize;
  const destH = Math.max(1, item.height) * tileSize;

  const isDynamic =
    kind === 'window' ||
    kind === 'desk_pc' ||
    kind === 'bookshelf' ||
    kind === 'workbench' ||
    kind === 'desk_lamp';

  if (!isDynamic) {
    const staticExtraTopPx =
      kind === 'poang_chair'
        ? 12
        : kind === 'bathroom_door' && rotation === 3
          ? 46
          : kind === 'tv_cabinet'
            ? rotation === 3
              ? 24
              : rotation === 1
                ? 22
                : 10
            : 0;
    const spriteH = hPx + staticExtraTopPx;
    const cacheKey = `ds-furn:${kind}:r${rotation}:${wPx}x${spriteH}`;
    let sprite = staticSpriteCache.get(cacheKey);
    if (!sprite) {
      sprite = createOffscreen(wPx, spriteH);
      const sctx = get2d(sprite);
      switch (kind) {
        case 'journal_desk':
          drawJournalDesk(sctx);
          break;
        case 'corkboard':
          drawCorkboard(sctx);
          break;
        case 'bed':
          drawBedRotated(sctx, rotation);
          break;
        case 'plant':
          drawPlant(sctx);
          break;
        case 'rug':
          drawRugRotated(sctx, wPx, hPx, rotation);
          break;
        case 'poster':
          drawPoster(sctx);
          break;
        case 'beanbag':
          drawBeanbag(sctx);
          break;
        case 'poang_chair':
          drawPoangChairRotated(sctx, rotation);
          break;
        case 'nordkisa_nightstand':
          drawNordkisaNightstandRotated(sctx, rotation);
          break;
        case 'tv_cabinet':
          drawTvCabinetRotated(sctx, rotation);
          break;
        case 'mini_fridge':
          drawMiniFridgeRotated(sctx, rotation);
          break;
        case 'bathroom_door':
          drawBathroomDoorRotated(sctx, rotation);
          break;
        case 'bathroom_exit':
          drawBathroomExit(sctx);
          break;
        case 'shower_tub':
          drawShowerTub(sctx);
          break;
        case 'vanity_sink':
          drawVanitySink(sctx);
          break;
        case 'toilet':
          drawToilet(sctx);
          break;
        case 'bath_mat':
          drawBathMat(sctx);
          break;
        case 'towel_rack':
          drawTowelRack(sctx);
          break;
        case 'bath_plant':
          drawBathPlant(sctx);
          break;
        default:
          drawFallbackFurniture(sctx, wPx, hPx);
          break;
      }
      staticSpriteCache.set(cacheKey, sprite);
    }
    const extraTopScaled =
      staticExtraTopPx > 0 ? Math.round((staticExtraTopPx / TILE_SIZE) * tileSize) : 0;
    ctx.drawImage(sprite, destX, destY - extraTopScaled, destW, destH + extraTopScaled);
    return;
  }

  const deskIsHorizontal = rotation % 2 === 0;
  const baseW =
    kind === 'desk_lamp'
      ? 32
      : kind === 'desk_pc'
        ? deskIsHorizontal
          ? 96
          : 32
        : kind === 'window'
          ? 64
          : wPx;
  const baseH =
    kind === 'desk_lamp'
      ? 56
      : kind === 'desk_pc'
        ? deskIsHorizontal
          ? 56
          : 96
        : kind === 'window'
          ? 32
          : kind === 'bookshelf'
            ? 64
            : hPx;

  const dynKey = `ds-dyn:${kind}:r${rotation}:${baseW}x${baseH}`;
  let scratch = staticSpriteCache.get(dynKey);
  if (!scratch) {
    scratch = createOffscreen(baseW, baseH);
    staticSpriteCache.set(dynKey, scratch);
  }
  const sctx = get2d(scratch);
  sctx.clearRect(0, 0, baseW, baseH);

  switch (kind) {
    case 'desk_pc':
      drawDeskPcRotated(sctx, animFrame, rotation);
      break;
    case 'bookshelf':
      drawBookshelf(sctx, animFrame);
      break;
    case 'window':
      drawWindow(sctx, ambient, resolvedTime, animFrame);
      break;
    case 'desk_lamp':
      drawDeskLampRotated(sctx, ambient.lampOn, rotation);
      break;
    case 'workbench':
      drawWorkbench(sctx, baseW, baseH, animFrame);
      break;
  }

  // Tall 65" Osblek floor lamp extends 24 logical pixels (0.75 tiles) above its 1x1 floor tile
  if (kind === 'desk_lamp') {
    const lampExtraH = Math.round((24 / TILE_SIZE) * tileSize);
    ctx.drawImage(scratch, destX, destY - lampExtraH, destW, destH + lampExtraH);
    return;
  }

  // Horizontal Gilman standing desk (rot 0 & 2) extends 24 logical pixels above its 3x1 floor tile
  if (kind === 'desk_pc' && deskIsHorizontal) {
    const deskExtraH = Math.round((24 / TILE_SIZE) * tileSize);
    ctx.drawImage(scratch, destX, destY - deskExtraH, destW, destH + deskExtraH);
    return;
  }

  ctx.drawImage(scratch, destX, destY, destW, destH);
}

// ============================================================================
// TALLER GEN 4 DS CHARACTER SPRITE (32x44 Platinum / HGSS Chibi Proportions)
// ============================================================================

export function renderCharacterSprite(
  ctx: CanvasRenderingContext2D,
  appearance: CharacterAppearance,
  direction: Direction,
  frame: number,
  x: number,
  y: number,
  scale = 1
): void {
  if (!charScratchCanvas) {
    charScratchCanvas = createOffscreen(32, 44);
  }
  const c = get2d(charScratchCanvas);
  c.clearRect(0, 0, 32, 44);

  // Smooth 4-frame HGSS walk cycle: 0=idle, 1=left stride, 2=passing, 3=right stride
  const step4 = ((Math.floor(frame) % 4) + 4) % 4;
  const stepPhase = step4 === 1 ? -1 : step4 === 3 ? 1 : 0;
  const bob = stepPhase !== 0 ? -1 : 0;

  const skin = appearance.skinTone || '#f2c7a5';
  const skinHi = warmHighlightHex(skin, 0.22);
  const skinShade = coolShadowHex(skin, 0.18);
  const skinOut = coloredOutline(skin, 0.42);

  const hair = appearance.hairColor || '#1b1d24';
  const style = appearance.hairStyle || 'curtains';
  const isCurtains = style === 'curtains';
  const hairHi = isCurtains ? shadeHex(hair, 26) : warmHighlightHex(hair, 0.34);
  const hairSheen = isCurtains ? shadeHex(hair, 16) : shadeHex(hair, 10);
  const hairMid = shadeHex(hair, 10);
  const hairShade = coolShadowHex(hair, 0.28);
  const hairOut = coloredOutline(hair, 0.32);

  const shirt = appearance.shirtColor || '#1f232b';
  const shirtHi = isCurtains ? shadeHex(shirt, 14) : warmHighlightHex(shirt, 0.26);
  const shirtShade = coolShadowHex(shirt, 0.28);
  const shirtOut = coloredOutline(shirt, 0.34);

  const pants = appearance.pantsColor || '#2d3748';
  const pantsShade = coolShadowHex(pants, 0.28);
  const pantsOut = coloredOutline(pants, 0.34);

  const accent = appearance.accentColor || '#d93d46';
  const accentHi = warmHighlightHex(accent, 0.28);
  const accentShade = coolShadowHex(accent, 0.26);
  const accentOut = coloredOutline(accent, 0.34);

  const shoeBase = '#343b4f';
  const shoeSole = '#f2efe6';

  // Soft elliptical DS contact shadow
  fillOval(c, 16, 40, 10, 3, 'rgba(20, 24, 44, 0.26)');
  fillOval(c, 16, 40, 7, 2, 'rgba(20, 24, 44, 0.16)');

  // --- LEGS & SNEAKERS ---
  if (direction === 'left' || direction === 'right') {
    const flip = direction === 'right';
    const frontShift = stepPhase * (flip ? 2 : -2);
    const backShift = -frontShift;

    // Back leg
    const bx = 13 + backShift;
    outlinedRect(c, bx, 31, 6, 7, pantsShade, pantsOut);
    outlinedRect(c, bx - (flip ? 0 : 1), 37, 7, 4, '#272c3d', DS_OUTLINES.slate);
    rect(c, bx - (flip ? 0 : 1) + 1, 39, 5, 1, '#cfd4e0');

    // Front leg
    const fx = 13 + frontShift;
    outlinedRect(c, fx, 31, 6, 7, pants, pantsOut);
    rect(c, fx + 1, 32, 2, 4, shadeHex(pants, 10));
    outlinedRect(c, fx - (flip ? 0 : 1), 37, 7, 4, shoeBase, DS_OUTLINES.slate);
    rect(c, fx - (flip ? 0 : 1) + 1, 39, 5, 1, shoeSole);
    px(c, fx + (flip ? 4 : 1), 38, accent);
  } else {
    const lLift = stepPhase === -1 ? -1 : 0;
    const rLift = stepPhase === 1 ? -1 : 0;

    // Left leg
    outlinedRect(c, 10, 31 + lLift, 6, 7, pants, pantsOut);
    rect(c, 11, 32 + lLift, 2, 4, shadeHex(pants, 10));
    outlinedRect(c, 9, 37 + lLift, 7, 4, shoeBase, DS_OUTLINES.slate);
    rect(c, 10, 39 + lLift, 5, 1, shoeSole);
    px(c, 12, 38 + lLift, accent);

    // Right leg
    outlinedRect(c, 16, 31 + rLift, 6, 7, pantsShade, pantsOut);
    rect(c, 17, 32 + rLift, 2, 4, pants);
    outlinedRect(c, 16, 37 + rLift, 7, 4, shoeBase, DS_OUTLINES.slate);
    rect(c, 17, 39 + rLift, 5, 1, shoeSole);
    px(c, 19, 38 + rLift, accent);
  }

  // --- TORSO: MINIMALIST CREWNECK TEE (Owen / 'curtains') OR LAYERED HOODIE ---
  const ty = 20 + bob;
  if (direction === 'left' || direction === 'right') {
    const flip = direction === 'right';
    roundedOutlinedRect(c, 9, ty, 14, 13, shirt, shirtOut);
    rect(c, flip ? 14 : 11, ty + 1, 7, 4, shirtHi);
    rect(c, 10, ty + 9, 12, 3, shirtShade);
    if (isCurtains) {
      // Minimalist crewneck collar & subtle chest emblem on right-facing view
      rect(c, 12, ty, 8, 2, shirtOut);
      rect(c, 13, ty, 6, 1, skinShade);
      if (flip) {
        // Character's left chest visible when facing right
        rect(c, 19, ty + 4, 2, 2, accent);
        px(c, 19, ty + 4, accentHi);
      }
      // Short-sleeve tee arm + forearm + subtle silver watch on left wrist (visible facing left)
      const armShift = stepPhase * (flip ? -2 : 2);
      const armX = 13 + armShift;
      outlinedRect(c, armX, ty + 3, 6, 5, shirt, shirtOut);
      rect(c, armX + 1, ty + 4, 3, 2, shirtHi);
      outlinedRect(c, armX + 1, ty + 7, 4, 6, skin, skinOut);
      if (!flip) {
        // Left wrist stainless-steel watch band
        rect(c, armX + 1, ty + 10, 4, 2, '#b8c5d6');
        px(c, armX + 2, ty + 10, '#ffffff');
        px(c, armX + 3, ty + 11, '#58667d');
      }
    } else {
      // Ribbed bottom hem & accent scarf / hood trim
      rect(c, 10, ty + 11, 12, 1, accentOut);
      outlinedRect(c, 10, ty, 12, 4, accent, accentOut);
      rect(c, 11, ty + 1, 10, 1, accentHi);
      const armShift = stepPhase * (flip ? -2 : 2);
      const armX = 13 + armShift;
      outlinedRect(c, armX, ty + 4, 6, 8, shirtShade, shirtOut);
      rect(c, armX + 1, ty + 5, 3, 4, shirt);
      rect(c, armX + 1, ty + 9, 4, 1, accent);
      outlinedRect(c, armX + 1, ty + 10, 4, 3, skin, skinOut);
    }
  } else {
    roundedOutlinedRect(c, 8, ty, 16, 13, shirt, shirtOut);
    rect(c, 10, ty + 1, 12, 4, shirtHi);
    rect(c, 9, ty + 9, 14, 3, shirtShade);
    rect(c, 9, ty + 11, 14, 1, shirtOut);

    if (isCurtains) {
      if (direction === 'down') {
        // Clean minimalist crewneck collar revealing subtle skin neckline
        rect(c, 12, ty, 8, 2, shirtOut);
        rect(c, 13, ty, 6, 2, skin);
        rect(c, 13, ty, 6, 1, skinShade);
        rect(c, 12, ty + 2, 8, 1, shirtHi);
        // Signature tiny crimson heart emblem on character's left chest (viewer's right)
        px(c, 18, ty + 4, accent);
        px(c, 20, ty + 4, accent);
        rect(c, 18, ty + 5, 3, 1, accent);
        px(c, 19, ty + 6, accent);
        px(c, 18, ty + 4, accentHi);
      } else {
        // Clean crewneck back collar
        rect(c, 12, ty, 8, 2, shirtOut);
        rect(c, 13, ty + 1, 6, 1, shirtHi);
      }

      // Short-sleeve tee arms + bare forearms + stainless-steel watch on left wrist
      const lArmY = ty + 2 + (stepPhase === -1 ? 2 : stepPhase === 1 ? -1 : 0);
      const rArmY = ty + 2 + (stepPhase === 1 ? 2 : stepPhase === -1 ? -1 : 0);

      // Viewer-left arm
      outlinedRect(c, 5, lArmY, 4, 5, shirt, shirtOut);
      rect(c, 6, lArmY + 1, 2, 2, shirtHi);
      outlinedRect(c, 5, lArmY + 4, 4, 7, skin, skinOut);
      if (direction === 'up') {
        // Character's left wrist is on viewer-left when facing up
        rect(c, 6, lArmY + 7, 2, 2, '#c8d4e3');
        px(c, 6, lArmY + 7, '#ffffff');
      }

      // Viewer-right arm
      outlinedRect(c, 23, rArmY, 4, 5, shirtShade, shirtOut);
      rect(c, 24, rArmY + 1, 2, 2, shirt);
      outlinedRect(c, 23, rArmY + 4, 4, 7, skin, skinOut);
      if (direction === 'down') {
        // Character's left wrist is on viewer-right when facing down — silver stainless watch!
        rect(c, 24, rArmY + 7, 2, 2, '#c8d4e3');
        px(c, 24, rArmY + 7, '#ffffff');
        px(c, 25, rArmY + 8, '#5a6880');
      }
    } else {
      if (direction === 'down') {
        // Accent scarf/hood collar + drawstrings + kangaroo pocket
        outlinedRect(c, 10, ty, 12, 4, accent, accentOut);
        rect(c, 11, ty + 1, 10, 1, accentHi);
        rect(c, 13, ty + 4, 1, 4, '#faf3e0');
        rect(c, 18, ty + 4, 1, 4, '#faf3e0');
        outlinedRect(c, 11, ty + 7, 10, 4, shirtShade, shirtOut);
        rect(c, 12, ty + 8, 8, 2, shirt);
      } else {
        roundedOutlinedRect(c, 10, ty, 12, 6, accent, accentOut);
        rect(c, 12, ty + 1, 8, 2, accentHi);
        rect(c, 12, ty + 4, 8, 1, accentShade);
      }

      const lArmY = ty + 2 + (stepPhase === -1 ? 2 : stepPhase === 1 ? -1 : 0);
      const rArmY = ty + 2 + (stepPhase === 1 ? 2 : stepPhase === -1 ? -1 : 0);
      outlinedRect(c, 5, lArmY, 4, 9, shirt, shirtOut);
      rect(c, 6, lArmY + 1, 2, 5, shirtHi);
      rect(c, 6, lArmY + 6, 2, 1, accent);
      outlinedRect(c, 5, lArmY + 8, 4, 3, skin, skinOut);

      outlinedRect(c, 23, rArmY, 4, 9, shirtShade, shirtOut);
      rect(c, 24, rArmY + 1, 2, 5, shirt);
      rect(c, 24, rArmY + 6, 2, 1, accent);
      outlinedRect(c, 23, rArmY + 8, 4, 3, skin, skinOut);
    }
  }

  // --- EXPRESSIVE HEAD (Gen 4 DS Larger Chibi Silhouette) ---
  const hy = 3 + bob;

  // Back long hair layer behind head when facing front/side
  if (style === 'long' && direction !== 'up') {
    roundedOutlinedRect(c, 6, hy + 7, 20, 14, hairShade, hairOut);
  }

  // Ears (+ subtle silver hoop earring glint when style === 'curtains')
  if (direction === 'down') {
    outlinedRect(c, 6, hy + 10, 3, 4, skin, skinOut);
    outlinedRect(c, 23, hy + 10, 3, 4, skin, skinOut);
    if (isCurtains) {
      px(c, 6, hy + 13, '#d8e3f2');
      px(c, 7, hy + 14, '#ffffff');
      px(c, 25, hy + 13, '#d8e3f2');
      px(c, 24, hy + 14, '#ffffff');
    }
  }

  // Head base
  roundedOutlinedRect(c, 7, hy + 3, 18, 15, skin, skinOut);
  rect(c, 9, hy + 5, 14, 3, skinHi);
  rect(c, 9, hy + 15, 14, 2, skinShade); // chin contour shadow

  // Face details (sclera + iris + white catchlight + rosy blush)
  const spriteIris = isCurtains ? '#4f3224' : '#4a6b96';
  if (direction === 'down') {
    if (isCurtains) {
      // Clean defined dark-charcoal straighter eyebrows
      rect(c, 10, hy + 9, 4, 1, '#222530');
      rect(c, 18, hy + 9, 4, 1, '#222530');
    }
    // Left eye
    rect(c, 10, hy + 10, 4, isCurtains ? 3 : 4, '#ffffff');
    rect(c, 11, hy + 10, 3, isCurtains ? 3 : 4, DS_OUTLINES.ink);
    rect(c, 11, hy + (isCurtains ? 11 : 12), 2, 2, spriteIris);
    px(c, 11, hy + 10, '#ffffff'); // catchlight
    // Right eye
    rect(c, 18, hy + 10, 4, isCurtains ? 3 : 4, '#ffffff');
    rect(c, 18, hy + 10, 3, isCurtains ? 3 : 4, DS_OUTLINES.ink);
    rect(c, 19, hy + (isCurtains ? 11 : 12), 2, 2, spriteIris);
    px(c, 19, hy + 10, '#ffffff');
    // Soft blush & cheerful tiny smile
    rect(c, 9, hy + 14, 2, 1, '#eb998f');
    rect(c, 21, hy + 14, 2, 1, '#eb998f');
    rect(c, 15, hy + 15, 2, 1, skinOut);
  } else if (direction === 'left') {
    if (isCurtains) rect(c, 9, hy + 9, 4, 1, '#222530');
    rect(c, 9, hy + 10, 4, isCurtains ? 3 : 4, '#ffffff');
    rect(c, 9, hy + 10, 3, isCurtains ? 3 : 4, DS_OUTLINES.ink);
    rect(c, 10, hy + (isCurtains ? 11 : 12), 2, 2, spriteIris);
    px(c, 10, hy + 10, '#ffffff');
    rect(c, 11, hy + 14, 2, 1, '#eb998f');
  } else if (direction === 'right') {
    if (isCurtains) rect(c, 19, hy + 9, 4, 1, '#222530');
    rect(c, 19, hy + 10, 4, isCurtains ? 3 : 4, '#ffffff');
    rect(c, 20, hy + 10, 3, isCurtains ? 3 : 4, DS_OUTLINES.ink);
    rect(c, 20, hy + (isCurtains ? 11 : 12), 2, 2, spriteIris);
    px(c, 21, hy + 10, '#ffffff');
    rect(c, 19, hy + 14, 2, 1, '#eb998f');
  }

  // --- GLOSSY GEN 4 DS HAIR STYLES (with Specular Highlight Band) ---
  if (direction === 'up') {
    if (isCurtains) {
      // Fluffy lifted middle-part curtain hair from behind with neatly tapered nape
      roundedOutlinedRect(c, 6, hy, 11, 15, hair, hairOut);
      roundedOutlinedRect(c, 15, hy, 11, 15, hair, hairOut);
      rect(c, 8, hy + 1, 16, 13, hair);
      // Cool charcoal-slate glossy sheen across crown
      rect(c, 8, hy + 2, 6, 2, hairSheen);
      rect(c, 9, hy + 2, 4, 1, hairHi);
      rect(c, 18, hy + 2, 6, 2, hairSheen);
      rect(c, 19, hy + 2, 4, 1, hairHi);
      // Neatly tapered nape & lower contour
      rect(c, 9, hy + 14, 14, 3, hair);
      rect(c, 10, hy + 16, 12, 1, hairOut);
      rect(c, 9, hy + 12, 14, 2, hairShade);
    } else {
      roundedOutlinedRect(c, 6, hy + 1, 20, 17, hair, hairOut);
      rect(c, 8, hy + 3, 16, 4, hairMid);
      rect(c, 9, hy + 4, 6, 2, hairHi);
      rect(c, 17, hy + 4, 5, 2, hairHi);
      rect(c, 8, hy + 14, 16, 3, hairShade);

      if (style === 'spiky') {
        outlinedRect(c, 8, hy - 1, 5, 4, hair, hairOut);
        outlinedRect(c, 14, hy - 2, 6, 4, hairMid, hairOut);
        outlinedRect(c, 20, hy - 1, 5, 4, hair, hairOut);
        rect(c, 9, hy + 1, 15, 3, hair);
      } else if (style === 'long') {
        roundedOutlinedRect(c, 6, hy + 13, 20, 11, hair, hairOut);
        rect(c, 8, hy + 14, 16, 7, hairShade);
        rect(c, 10, hy + 16, 12, 2, hair);
      } else if (style === 'bob') {
        roundedOutlinedRect(c, 6, hy + 13, 20, 6, hair, hairOut);
        rect(c, 8, hy + 15, 16, 3, hairShade);
      } else if (style === 'cap') {
        roundedOutlinedRect(c, 6, hy, 20, 10, accent, accentOut);
        rect(c, 8, hy + 2, 16, 3, accentHi);
        rect(c, 12, hy + 8, 8, 2, '#faf3e0');
      }
    }
  } else {
    if (style === 'curtains') {
      if (direction === 'down') {
        // Fluffy lifted middle-part curtain hair with centered V-part revealing forehead!
        roundedOutlinedRect(c, 6, hy - 1, 10, 9, hair, hairOut);
        roundedOutlinedRect(c, 16, hy - 1, 10, 9, hair, hairOut);
        rect(c, 14, hy + 1, 4, 3, hair); // crown bridge above part
        // Crisp centered V-part opening onto forehead
        rect(c, 15, hy + 4, 2, 4, skin);
        rect(c, 14, hy + 6, 4, 2, skin);
        px(c, 15, hy + 4, skinShade);
        px(c, 16, hy + 4, skinShade);
        // Swept parted curtain bangs curving outward near temples
        roundedOutlinedRect(c, 5, hy + 4, 7, 6, hair, hairOut);
        roundedOutlinedRect(c, 20, hy + 4, 7, 6, hair, hairOut);
        rect(c, 7, hy + 3, 7, 4, hair);
        rect(c, 18, hy + 3, 7, 4, hair);
        // Neatly tapered temple locks (leaving earlobes & silver hoops visible)
        rect(c, 6, hy + 8, 3, 3, hair);
        rect(c, 23, hy + 8, 3, 3, hair);
        // Cool charcoal-slate glossy sheen arcs on both lifted lobes
        rect(c, 8, hy + 1, 5, 2, hairSheen);
        rect(c, 9, hy + 1, 3, 1, hairHi);
        rect(c, 19, hy + 1, 5, 2, hairSheen);
        rect(c, 20, hy + 1, 3, 1, hairHi);
      } else if (direction === 'left') {
        // Left profile: lifted front curtain wave sweeping smoothly back + tapered nape
        roundedOutlinedRect(c, 6, hy - 1, 19, 10, hair, hairOut);
        roundedOutlinedRect(c, 16, hy + 5, 10, 10, hair, hairOut);
        rect(c, 8, hy + 1, 15, 6, hair);
        // Swept front curtain swoop over left temple
        rect(c, 7, hy + 5, 5, 4, hair);
        px(c, 6, hy + 7, hairOut);
        // Glossy cool-slate sheen
        rect(c, 9, hy + 1, 6, 2, hairSheen);
        rect(c, 10, hy + 1, 4, 1, hairHi);
        rect(c, 18, hy + 2, 4, 2, hairSheen);
        // Visible ear & tiny silver hoop glint in profile
        outlinedRect(c, 16, hy + 10, 3, 4, skin, skinOut);
        px(c, 17, hy + 13, '#ffffff');
      } else {
        // Right profile: mirror of left
        roundedOutlinedRect(c, 7, hy - 1, 19, 10, hair, hairOut);
        roundedOutlinedRect(c, 6, hy + 5, 10, 10, hair, hairOut);
        rect(c, 9, hy + 1, 15, 6, hair);
        rect(c, 20, hy + 5, 5, 4, hair);
        px(c, 25, hy + 7, hairOut);
        rect(c, 17, hy + 1, 6, 2, hairSheen);
        rect(c, 18, hy + 1, 4, 1, hairHi);
        rect(c, 10, hy + 2, 4, 2, hairSheen);
        // Visible ear & tiny silver hoop glint in profile
        outlinedRect(c, 13, hy + 10, 3, 4, skin, skinOut);
        px(c, 14, hy + 13, '#ffffff');
      }
    } else if (style === 'cap') {
      // Hair peeking below trainer cap
      rect(c, 8, hy + 8, 16, 3, hair);
      if (direction === 'left') rect(c, 16, hy + 8, 9, 8, hair);
      if (direction === 'right') rect(c, 7, hy + 8, 9, 8, hair);

      // Iconic HGSS/Platinum curved trainer cap
      roundedOutlinedRect(c, 6, hy, 20, 9, accent, accentOut);
      rect(c, 8, hy + 1, 16, 3, accentHi);
      if (direction === 'down') {
        outlinedRect(c, 12, hy + 2, 8, 5, '#faf6eb', accentOut);
        rect(c, 14, hy + 4, 4, 2, accent); // cap emblem
        roundedOutlinedRect(c, 4, hy + 7, 24, 3, accentShade, accentOut);
        rect(c, 6, hy + 8, 20, 1, accent);
      } else if (direction === 'left') {
        rect(c, 8, hy + 2, 4, 4, '#faf6eb');
        roundedOutlinedRect(c, 2, hy + 6, 13, 4, accentShade, accentOut);
        rect(c, 4, hy + 7, 9, 1, accent);
      } else {
        rect(c, 20, hy + 2, 4, 4, '#faf6eb');
        roundedOutlinedRect(c, 17, hy + 6, 13, 4, accentShade, accentOut);
        rect(c, 19, hy + 7, 9, 1, accent);
      }
    } else {
      // Main glossy hair crown
      roundedOutlinedRect(c, 6, hy + 1, 20, 9, hair, hairOut);
      rect(c, 8, hy + 2, 16, 3, hairMid);
      // DS specular highlight band
      rect(c, 9, hy + 3, 6, 2, hairHi);
      rect(c, 18, hy + 3, 4, 2, hairHi);
      // Layered bangs across forehead
      rect(c, 8, hy + 8, 4, 3, hair);
      rect(c, 13, hy + 8, 5, 2, hair);
      rect(c, 19, hy + 8, 5, 3, hair);
      px(c, 10, hy + 10, hairShade);
      px(c, 21, hy + 10, hairShade);

      if (style === 'spiky') {
        outlinedRect(c, 8, hy - 2, 5, 4, hair, hairOut);
        outlinedRect(c, 14, hy - 3, 6, 5, hairMid, hairOut);
        outlinedRect(c, 20, hy - 1, 5, 4, hair, hairOut);
        rect(c, 9, hy + 1, 15, 3, hair);
        rect(c, 15, hy - 1, 4, 2, hairHi);
        // Side spikes
        rect(c, 4, hy + 5, 3, 3, hair);
        rect(c, 25, hy + 5, 3, 3, hair);
        if (direction === 'left') roundedOutlinedRect(c, 17, hy + 7, 9, 9, hair, hairOut);
        if (direction === 'right') roundedOutlinedRect(c, 6, hy + 7, 9, 9, hair, hairOut);
      } else if (style === 'bob') {
        roundedOutlinedRect(c, 5, hy + 5, 4, 13, hair, hairOut);
        roundedOutlinedRect(c, 23, hy + 5, 4, 13, hair, hairOut);
        rect(c, 6, hy + 7, 2, 7, hairMid);
        if (direction === 'left') roundedOutlinedRect(c, 16, hy + 7, 10, 11, hair, hairOut);
        if (direction === 'right') roundedOutlinedRect(c, 6, hy + 7, 10, 11, hair, hairOut);
      } else if (style === 'long') {
        roundedOutlinedRect(c, 5, hy + 5, 4, 19, hair, hairOut);
        roundedOutlinedRect(c, 23, hy + 5, 4, 19, hair, hairOut);
        rect(c, 6, hy + 7, 2, 12, hairMid);
        rect(c, 24, hy + 14, 2, 8, hairShade);
        if (direction === 'left') roundedOutlinedRect(c, 16, hy + 7, 10, 16, hair, hairOut);
        if (direction === 'right') roundedOutlinedRect(c, 6, hy + 7, 10, 16, hair, hairOut);
      }
    }
  }

  // Blit crisp 32x44 sprite anchored 14px above tile top so feet sit firmly in tile
  const prevSmooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    charScratchCanvas,
    Math.round(x),
    Math.round(y - 14 * scale),
    Math.round(32 * scale),
    Math.round(44 * scale)
  );
  ctx.imageSmoothingEnabled = prevSmooth;
}

// ============================================================================
// EXPRESSIVE 96x96 GEN 4 DS CHARACTER PORTRAIT RENDERER
// (Shared by RoomCanvas, CharacterCustomizer, DeskPcStation, and DeskOsView)
// ============================================================================

export function renderCharacterPortrait(
  canvas: HTMLCanvasElement,
  appearance: CharacterAppearance,
  mood: MoodType,
  frame = 0
): void {
  const targetCtx = canvas.getContext('2d');
  if (!targetCtx) return;

  if (!portraitScratchCanvas) {
    portraitScratchCanvas = createOffscreen(96, 96);
  }
  const c = get2d(portraitScratchCanvas);
  c.clearRect(0, 0, 96, 96);

  const moodTheme = MOOD_PORTRAIT_BACKDROPS[mood] ?? MOOD_PORTRAIT_BACKDROPS.cozy;

  const style = appearance.hairStyle || 'curtains';
  const isCurtains = style === 'curtains';

  const skin = appearance.skinTone || '#e6b995';
  const skinHi = warmHighlightHex(skin, 0.22);
  const skinShade = coolShadowHex(skin, 0.17);
  const skinOut = coloredOutline(skin, 0.42);

  const hair = appearance.hairColor || '#1b1d24';
  const hairHi = isCurtains ? shadeHex(hair, 28) : warmHighlightHex(hair, 0.36);
  const hairSheen = isCurtains ? shadeHex(hair, 17) : shadeHex(hair, 12);
  const hairMid = shadeHex(hair, 12);
  const hairShade = coolShadowHex(hair, 0.28);
  const hairOut = coloredOutline(hair, 0.3);

  const shirt = appearance.shirtColor || '#1f232b';
  const shirtHi = isCurtains ? shadeHex(shirt, 13) : warmHighlightHex(shirt, 0.26);
  const shirtShade = coolShadowHex(shirt, 0.28);
  const shirtOut = coloredOutline(shirt, 0.32);

  const accent = appearance.accentColor || '#d93d46';
  const accentHi = warmHighlightHex(accent, 0.28);
  const accentShade = coolShadowHex(accent, 0.28);
  const accentOut = coloredOutline(accent, 0.32);

  const tick = Math.floor(frame);
  const breath = Math.floor(tick / 26) % 2;
  const isBlinking = tick % 68 >= 65;
  const isTalking = tick % 18 >= 12 && (mood === 'energized' || mood === 'happy');

  // --- GEN 4 DS ATMOSPHERIC PORTRAIT BACKDROP ---
  rect(c, 0, 0, 96, 32, moodTheme.bgTop);
  rect(c, 0, 32, 96, 32, moodTheme.bgMid);
  rect(c, 0, 64, 96, 32, moodTheme.bgBottom);
  // Crisp dithered transitions between gradient bands
  for (let x = 0; x < 96; x += 2) {
    px(c, x, 31, moodTheme.bgMid);
    px(c, x + 1, 32, moodTheme.bgTop);
    px(c, x, 63, moodTheme.bgBottom);
    px(c, x + 1, 64, moodTheme.bgMid);
  }
  // Subtle diagonal sunlit sheen across backdrop
  for (let i = 0; i < 96; i++) {
    rect(c, i - 18, i, 14, 1, 'rgba(255, 255, 255, 0.08)');
    rect(c, i + 26, i, 8, 1, 'rgba(255, 255, 255, 0.06)');
  }
  // Soft backlit halo behind character silhouette
  fillOval(c, 48, 48, 30, 30, 'rgba(255, 253, 245, 0.22)');
  fillOval(c, 48, 46, 22, 22, 'rgba(255, 253, 245, 0.16)');

  // --- BACK LAYER FOR LONG HAIR ---
  if (style === 'long') {
    roundedOutlinedRect(c, 19, 36 + breath, 58, 52, hair, hairOut);
    rect(c, 22, 40 + breath, 52, 44, hairShade);
    rect(c, 26, 46 + breath, 44, 12, hair);
  }

  // --- SHOULDERS & TOP (Minimalist Crewneck Tee w/ Heart Emblem for 'curtains' OR Hoodie) ---
  const sy = 70 + breath;
  roundedOutlinedRect(c, 14, sy, 68, 28, shirt, shirtOut);
  rect(c, 18, sy + 2, 60, 5, shirtHi);
  rect(c, 18, sy + 16, 60, 10, shirtShade);
  // Subtle shoulder fold seams
  rect(c, 24, sy + 8, 2, 18, shirtShade);
  rect(c, 70, sy + 8, 2, 18, shirtShade);

  if (isCurtains) {
    // Minimalist ribbed crewneck collar revealing clean neckline
    roundedOutlinedRect(c, 34, sy - 1, 28, 9, shirtShade, shirtOut);
    rect(c, 36, sy, 24, 6, shirtHi);
    rect(c, 37, sy - 1, 22, 5, skin);
    rect(c, 38, sy + 4, 20, 2, shirtOut);
    rect(c, 38, sy + 6, 20, 1, shirtHi);

    // Signature tiny crimson heart-A emblem embroidered on character's left chest (viewer's right)
    const ex = 59;
    const ey = sy + 11;
    rect(c, ex, ey, 2, 2, accent);
    rect(c, ex + 3, ey, 2, 2, accent);
    rect(c, ex, ey + 1, 5, 2, accent);
    rect(c, ex + 1, ey + 3, 3, 1, accent);
    px(c, ex + 2, ey + 4, accent);
    px(c, ex, ey, accentHi); // bright embroidered glint
    px(c, ex + 2, ey + 5, accentOut); // tiny stem / shadow accent
  } else {
    // Layered folded hoodie collar + accent trim + drawstrings
    roundedOutlinedRect(c, 30, sy - 3, 36, 12, accent, accentOut);
    rect(c, 32, sy - 1, 32, 3, accentHi);
    rect(c, 32, sy + 5, 32, 3, accentShade);
    // Crisp white/cream drawstrings with aglet tips
    outlinedRect(c, 39, sy + 8, 4, 13, '#faf6eb', shirtOut);
    outlinedRect(c, 53, sy + 8, 4, 13, '#faf6eb', shirtOut);
    rect(c, 40, sy + 18, 2, 2, accent);
    rect(c, 54, sy + 18, 2, 2, accent);
  }

  // Neck with cast chin shadow
  outlinedRect(c, 40, 60 + breath, 16, 13, skin, skinOut);
  rect(c, 41, 61 + breath, 14, 5, skinShade);

  // --- EARS (with inner ear shading + Owen's small silver hoop earrings when 'curtains') ---
  const hy = 20 + breath;
  roundedOutlinedRect(c, 21, hy + 22, 8, 12, skin, skinOut);
  rect(c, 23, hy + 25, 4, 5, skinShade);
  roundedOutlinedRect(c, 67, hy + 22, 8, 12, skin, skinOut);
  rect(c, 69, hy + 25, 4, 5, skinShade);

  if (isCurtains) {
    // Small silver hoop earrings hugging both earlobes (crisp metallic crescent + white glint)
    // Left earlobe hoop
    rect(c, 22, hy + 32, 4, 4, '#6e7e96');
    rect(c, 23, hy + 33, 2, 2, skinShade); // hollow hoop center
    rect(c, 22, hy + 33, 1, 2, '#d8e3f2');
    rect(c, 23, hy + 35, 2, 1, '#e6eef8');
    px(c, 22, hy + 34, '#ffffff'); // specular dot
    // Right earlobe hoop
    rect(c, 70, hy + 32, 4, 4, '#6e7e96');
    rect(c, 71, hy + 33, 2, 2, skinShade);
    rect(c, 73, hy + 33, 1, 2, '#d8e3f2');
    rect(c, 71, hy + 35, 2, 1, '#e6eef8');
    px(c, 73, hy + 34, '#ffffff');
  }

  // --- SCULPTED HEAD & FACE ---
  roundedOutlinedRect(c, 25, hy + 5, 46, 41, skin, skinOut);
  // Tapered soft jawline
  rect(c, 28, hy + 43, 40, 3, skin);
  rect(c, 30, hy + 45, 36, 2, skinShade);
  rect(c, 34, hy + 47, 28, 1, skinOut);
  // Forehead highlight & cheekbone warmth
  rect(c, 32, hy + 10, 32, 5, skinHi);
  // Soft rosy blush cheeks
  const blushCol = mood === 'happy' || mood === 'cozy' ? '#eb8b82' : '#eda59a';
  rect(c, 29, hy + 32, 7, isCurtains ? 3 : 4, blushCol);
  rect(c, 60, hy + 32, 7, isCurtains ? 3 : 4, blushCol);
  if (!isCurtains) {
    px(c, 31, hy + 33, '#ffd4ce');
    px(c, 62, hy + 33, '#ffd4ce');
  }
  // Subtle pixel nose highlight
  rect(c, 47, hy + 31, 2, 2, skinShade);

  // --- EXPRESSIVE GEN 4 DS EYES & EYEBROWS ---
  const eyeY = hy + 23;
  const browColor = isCurtains ? '#1d2029' : hairShade;

  const drawDetailedEye = (ex: number, gazeOffsetX = 0, irisColor = '#466c9e') => {
    if (isCurtains) {
      // Sleek warm dark-espresso almond eyes (natural clean upper lid curve, not overly round)
      rect(c, ex - 1, eyeY + 1, 11, 2, '#1d1f29');
      px(c, ex - 2, eyeY + 2, '#1d1f29');
      px(c, ex + 10, eyeY + 2, '#1d1f29');
      // Crisp white sclera
      rect(c, ex, eyeY + 3, 9, 5, '#ffffff');
      // Warm dark-espresso iris & pupil
      const ix = ex + 1 + gazeOffsetX;
      rect(c, ix, eyeY + 3, 7, 5, '#261813');
      rect(c, ix + 1, eyeY + 5, 5, 3, '#523426');
      rect(c, ix + 2, eyeY + 6, 3, 2, '#734d39');
      // Clean crisp catchlight
      rect(c, ix + 1, eyeY + 3, 2, 2, '#ffffff');
      // Subtle lower lash contour
      rect(c, ex + 1, eyeY + 8, 7, 1, skinShade);
      return;
    }

    // Upper dark lash arc
    rect(c, ex - 1, eyeY, 11, 2, DS_OUTLINES.ink);
    px(c, ex - 2, eyeY + 1, DS_OUTLINES.ink);
    px(c, ex + 10, eyeY + 1, DS_OUTLINES.ink);
    // White sclera
    rect(c, ex, eyeY + 2, 9, 8, '#ffffff');
    // Shaded iris + pupil
    const ix = ex + 1 + gazeOffsetX;
    rect(c, ix, eyeY + 2, 7, 8, DS_OUTLINES.ink);
    rect(c, ix + 1, eyeY + 5, 5, 4, irisColor);
    rect(c, ix + 2, eyeY + 7, 3, 2, warmHighlightHex(irisColor, 0.35));
    // Crisp DS double catchlights
    rect(c, ix + 1, eyeY + 2, 2, 2, '#ffffff');
    px(c, ix + 5, eyeY + 7, '#ffffff');
  };

  if (isBlinking || mood === 'cozy') {
    if (isCurtains) {
      // Straighter defined dark-charcoal eyebrows
      rect(c, 30, eyeY - 3, 11, 2, browColor);
      rect(c, 55, eyeY - 3, 11, 2, browColor);
    }
    if (mood === 'cozy' && !isBlinking) {
      // Warm cozy ^ ^ smiling eyes
      rect(c, 32, eyeY + 3, 8, 2, DS_OUTLINES.ink);
      rect(c, 30, eyeY + 5, 3, 2, DS_OUTLINES.ink);
      rect(c, 39, eyeY + 5, 3, 2, DS_OUTLINES.ink);

      rect(c, 56, eyeY + 3, 8, 2, DS_OUTLINES.ink);
      rect(c, 54, eyeY + 5, 3, 2, DS_OUTLINES.ink);
      rect(c, 63, eyeY + 5, 3, 2, DS_OUTLINES.ink);
    } else {
      // Natural closed blink lash line
      rect(c, 31, eyeY + 5, 10, 2, DS_OUTLINES.ink);
      rect(c, 55, eyeY + 5, 10, 2, DS_OUTLINES.ink);
    }
  } else if (mood === 'tired') {
    // Heavy half-lidded sleepy eyes
    rect(c, 30, eyeY - 2, isCurtains ? 11 : 9, 2, browColor);
    rect(c, 55, eyeY - 2, isCurtains ? 11 : 9, 2, browColor);

    rect(c, 31, eyeY + 2, 10, 2, DS_OUTLINES.ink);
    rect(c, 32, eyeY + 4, 8, 4, '#ffffff');
    rect(c, 33, eyeY + 4, 6, 4, isCurtains ? '#3a241b' : '#3b4263');
    px(c, 34, eyeY + 4, '#ffffff');

    rect(c, 55, eyeY + 2, 10, 2, DS_OUTLINES.ink);
    rect(c, 56, eyeY + 4, 8, 4, '#ffffff');
    rect(c, 57, eyeY + 4, 6, 4, isCurtains ? '#3a241b' : '#3b4263');
    px(c, 58, eyeY + 4, '#ffffff');

    rect(c, 33, eyeY + 9, 6, 1, skinShade);
    rect(c, 57, eyeY + 9, 6, 1, skinShade);
  } else if (mood === 'focused') {
    // Determined confident brows + sharp gaze
    rect(c, 30, eyeY - 3, 8, 2, browColor);
    rect(c, 37, eyeY - 2, 4, 2, browColor);
    rect(c, 58, eyeY - 3, 8, 2, browColor);
    rect(c, 55, eyeY - 2, 4, 2, browColor);

    drawDetailedEye(32, 0, '#2d7a78');
    drawDetailedEye(55, 0, '#2d7a78');
    // Slight upper lid determination cover
    rect(c, 31, eyeY + (isCurtains ? 1 : 0), 11, 2, skin);
    rect(c, 31, eyeY + (isCurtains ? 2 : 1), 11, 2, DS_OUTLINES.ink);
    rect(c, 54, eyeY + (isCurtains ? 1 : 0), 11, 2, skin);
    rect(c, 54, eyeY + (isCurtains ? 2 : 1), 11, 2, DS_OUTLINES.ink);
  } else if (mood === 'reflective') {
    // Gentle thoughtful sideways gaze
    rect(c, 30, eyeY - 3, isCurtains ? 11 : 9, 2, browColor);
    rect(c, 55, eyeY - 3, isCurtains ? 11 : 9, 2, browColor);
    drawDetailedEye(32, 1, '#4f78b3');
    drawDetailedEye(55, 1, '#4f78b3');
  } else {
    // Energized & Happy
    if (isCurtains) {
      // Straighter, clean confident dark-charcoal eyebrows
      rect(c, 30, eyeY - 3, 11, 2, browColor);
      px(c, 29, eyeY - 2, browColor);
      rect(c, 55, eyeY - 3, 11, 2, browColor);
      px(c, 66, eyeY - 2, browColor);
    } else {
      rect(c, 31, eyeY - 5, 9, 2, browColor);
      rect(c, 56, eyeY - 5, 9, 2, browColor);
    }
    drawDetailedEye(32, 0, mood === 'energized' ? '#4a7cc2' : '#4e73a8');
    drawDetailedEye(55, 0, mood === 'energized' ? '#4a7cc2' : '#4e73a8');
  }

  // --- MOUTH ---
  const mouthY = hy + 36;
  if (mood === 'energized' || (mood === 'happy' && isTalking)) {
    // Joyful open smile with teeth highlight
    rect(c, 41, mouthY, 14, 2, DS_OUTLINES.ink);
    rect(c, 42, mouthY + 2, 12, 5, '#d96464');
    rect(c, 42, mouthY + 2, 12, 2, '#ffffff');
    rect(c, 44, mouthY + 5, 8, 2, '#f29494');
    rect(c, 43, mouthY + 7, 10, 1, DS_OUTLINES.ink);
  } else if (mood === 'happy' || mood === 'cozy') {
    // Warm curved smile
    rect(c, 41, mouthY + 1, 2, 2, DS_OUTLINES.ink);
    rect(c, 43, mouthY + 2, 10, 2, DS_OUTLINES.ink);
    rect(c, 53, mouthY + 1, 2, 2, DS_OUTLINES.ink);
  } else if (mood === 'focused') {
    // Confident slight grin
    rect(c, 43, mouthY + 2, 9, 2, DS_OUTLINES.ink);
    rect(c, 52, mouthY + 1, 2, 2, DS_OUTLINES.ink);
  } else if (mood === 'tired') {
    // Soft sleepy yawn / small 'o'
    if (Math.floor(tick / 22) % 2 === 0) {
      outlinedRect(c, 45, mouthY + 1, 6, 5, '#cc7676', DS_OUTLINES.ink);
    } else {
      rect(c, 44, mouthY + 2, 8, 2, DS_OUTLINES.ink);
    }
  } else {
    // Reflective calm expression
    rect(c, 43, mouthY + 2, 10, 2, DS_OUTLINES.ink);
  }

  // --- GLOSSY GEN 4 DS HAIR / CAP FRONT LAYER ---
  if (style === 'curtains') {
    // Fluffy, lifted jet-black middle-part curtain hair with centered V-part revealing forehead!
    // Left & right lifted rounded crown volumes
    roundedOutlinedRect(c, 21, hy - 8, 27, 21, hair, hairOut);
    roundedOutlinedRect(c, 48, hy - 8, 27, 21, hair, hairOut);
    // Subtle lifted outer crown waves
    roundedOutlinedRect(c, 19, hy - 2, 13, 18, hair, hairOut);
    roundedOutlinedRect(c, 64, hy - 2, 13, 18, hair, hairOut);
    // Smooth internal volume fills (eliminates harsh inner seam)
    rect(c, 23, hy - 5, 22, 16, hair);
    rect(c, 51, hy - 5, 22, 16, hair);
    // Crown center dip at the middle part
    rect(c, 45, hy - 5, 6, 9, hair);
    rect(c, 47, hy - 7, 2, 3, hairOut);

    // Swept parted curtain bangs curving gracefully outward from center V-part toward temples
    // Left swept curtain strand
    rect(c, 21, hy + 8, 23, 7, hair);
    rect(c, 20, hy + 13, 19, 5, hair);
    rect(c, 19, hy + 16, 12, 5, hair);
    rect(c, 19, hy + 20, 7, 4, hair); // neatly tapered temple lock above left ear
    rect(c, 20, hy + 24, 4, 2, hairShade);
    // Right swept curtain strand
    rect(c, 52, hy + 8, 23, 7, hair);
    rect(c, 57, hy + 13, 19, 5, hair);
    rect(c, 65, hy + 16, 12, 5, hair);
    rect(c, 70, hy + 20, 7, 4, hair); // neatly tapered temple lock above right ear
    rect(c, 72, hy + 24, 4, 2, hairShade);

    // Crisp soft centered V-part revealing the forehead cleanly!
    rect(c, 47, hy + 4, 2, 3, skinShade);
    rect(c, 46, hy + 7, 4, 3, skin);
    rect(c, 44, hy + 10, 8, 4, skin);
    rect(c, 40, hy + 13, 16, 4, skin);
    rect(c, 37, hy + 15, 22, 3, skin);
    // Soft forehead shadow under parted curtain edges
    rect(c, 42, hy + 13, 2, 2, skinShade);
    rect(c, 52, hy + 13, 2, 2, skinShade);
    rect(c, 36, hy + 16, 3, 2, skinShade);
    rect(c, 57, hy + 16, 3, 2, skinShade);
    // Delicate wisps along parted edge
    px(c, 45, hy + 8, hairOut);
    px(c, 50, hy + 8, hairOut);
    px(c, 42, hy + 11, hair);
    px(c, 53, hy + 11, hair);

    // Cool charcoal-slate glossy sheen arcs across both lifted curtain lobes!
    rect(c, 26, hy - 3, 14, 4, hairSheen);
    rect(c, 28, hy - 3, 10, 2, hairHi);
    rect(c, 24, hy + 2, 9, 2, hairSheen);

    rect(c, 56, hy - 3, 14, 4, hairSheen);
    rect(c, 58, hy - 3, 10, 2, hairHi);
    rect(c, 63, hy + 2, 9, 2, hairSheen);
  } else if (style === 'cap') {
    // Side hair locks peeking under cap
    roundedOutlinedRect(c, 22, hy + 15, 7, 13, hair, hairOut);
    roundedOutlinedRect(c, 67, hy + 15, 7, 13, hair, hairOut);
    rect(c, 28, hy + 14, 40, 4, hair);
    // Iconic curved Gen 4 Trainer Cap
    roundedOutlinedRect(c, 20, hy - 6, 56, 21, accent, accentOut);
    rect(c, 24, hy - 4, 48, 6, accentHi);
    // Pearl-white front center emblem panel
    roundedOutlinedRect(c, 39, hy - 2, 18, 12, '#faf7ed', accentOut);
    rect(c, 43, hy + 2, 10, 4, accent);
    rect(c, 46, hy + 3, 4, 2, '#faf7ed');
    // Sculpted curved visor brim
    roundedOutlinedRect(c, 16, hy + 10, 64, 7, accentShade, accentOut);
    rect(c, 19, hy + 11, 58, 2, accent);
    rect(c, 22, hy + 15, 52, 2, accentOut);
  } else {
    // Crown volume
    roundedOutlinedRect(c, 20, hy - 4, 56, 21, hair, hairOut);
    rect(c, 24, hy - 2, 48, 6, hairMid);
    // Authentic Gen 4 DS glossy hair specular highlight band!
    rect(c, 26, hy + 1, 14, 4, hairHi);
    rect(c, 43, hy + 2, 10, 3, hairHi);
    rect(c, 56, hy + 1, 12, 4, hairHi);

    // Sculpted multi-strand bangs
    rect(c, 25, hy + 13, 11, 7, hair);
    rect(c, 37, hy + 13, 9, 5, hair);
    rect(c, 48, hy + 13, 10, 7, hair);
    rect(c, 59, hy + 13, 12, 7, hair);
    rect(c, 28, hy + 19, 5, 2, hairShade);
    rect(c, 51, hy + 19, 5, 2, hairShade);
    rect(c, 62, hy + 19, 6, 2, hairShade);

    if (style === 'spiky') {
      // Dynamic anime spiky top & side tufts
      roundedOutlinedRect(c, 26, hy - 11, 13, 10, hair, hairOut);
      roundedOutlinedRect(c, 41, hy - 13, 15, 11, hairMid, hairOut);
      roundedOutlinedRect(c, 57, hy - 10, 13, 10, hair, hairOut);
      rect(c, 28, hy - 5, 40, 8, hair);
      rect(c, 44, hy - 9, 9, 4, hairHi);
      // Side flare tufts
      roundedOutlinedRect(c, 15, hy + 7, 8, 9, hair, hairOut);
      roundedOutlinedRect(c, 73, hy + 7, 8, 9, hair, hairOut);
      rect(c, 22, hy + 14, 5, 11, hair);
      rect(c, 69, hy + 14, 5, 11, hair);
    } else if (style === 'bob') {
      // Soft rounded chin-length bob framing cheeks
      roundedOutlinedRect(c, 17, hy + 7, 10, 35, hair, hairOut);
      roundedOutlinedRect(c, 69, hy + 7, 10, 35, hair, hairOut);
      rect(c, 19, hy + 11, 5, 22, hairMid);
      rect(c, 20, hy + 14, 3, 6, hairHi);
      rect(c, 71, hy + 11, 5, 26, hairShade);
    } else if (style === 'long') {
      // Flowing long front locks
      roundedOutlinedRect(c, 18, hy + 8, 9, 46, hair, hairOut);
      roundedOutlinedRect(c, 69, hy + 8, 9, 46, hair, hairOut);
      rect(c, 20, hy + 12, 4, 34, hairMid);
      rect(c, 21, hy + 16, 2, 8, hairHi);
      rect(c, 71, hy + 12, 4, 36, hairShade);
    }
  }

  // --- ANIMATED GEN 4 DS MOOD EMOTE OVERLAYS ---
  const floatY = Math.round(Math.sin(tick * 0.14) * 2);
  if (mood === 'energized') {
    const sx = 78;
    const sySpark = 15 + floatY;
    rect(c, sx - 1, sySpark - 6, 3, 13, '#ffe97d');
    rect(c, sx - 6, sySpark - 1, 13, 3, '#ffe97d');
    rect(c, sx, sySpark - 4, 1, 9, '#ffffff');
    rect(c, sx - 4, sySpark, 9, 1, '#ffffff');
    // Secondary tiny sparkle
    rect(c, 15, 22 - floatY, 3, 3, '#fff6b8');
  } else if (mood === 'cozy') {
    // Warm pixel heart with glossy highlight
    const hx = 74;
    const hyHeart = 13 + floatY;
    rect(c, hx, hyHeart, 4, 4, '#e65c64');
    rect(c, hx + 6, hyHeart, 4, 4, '#e65c64');
    rect(c, hx + 1, hyHeart + 2, 8, 4, '#e65c64');
    rect(c, hx + 3, hyHeart + 6, 4, 2, '#e65c64');
    rect(c, hx + 4, hyHeart + 8, 2, 1, '#e65c64');
    rect(c, hx + 1, hyHeart + 1, 2, 2, '#ffb8bc');
  } else if (mood === 'tired') {
    // Floating pixel 'Z z'
    const zx = 74;
    const zy = 12 + floatY;
    rect(c, zx, zy, 8, 2, '#413e75');
    rect(c, zx + 4, zy + 2, 2, 2, '#413e75');
    rect(c, zx + 2, zy + 4, 2, 2, '#413e75');
    rect(c, zx, zy + 6, 8, 2, '#413e75');
    rect(c, zx - 6, zy + 10 - floatY, 5, 1, '#5d5996');
    px(c, zx - 4, zy + 11 - floatY, '#5d5996');
    rect(c, zx - 6, zy + 12 - floatY, 5, 1, '#5d5996');
  } else if (mood === 'focused') {
    // Crisp cyan focus glint diamond
    const gx = 77;
    const gy = 14 + floatY;
    rect(c, gx, gy - 4, 2, 10, '#e8fffb');
    rect(c, gx - 4, gy, 10, 2, '#e8fffb');
    rect(c, gx - 2, gy - 2, 6, 6, '#5cd6c8');
    rect(c, gx, gy, 2, 2, '#ffffff');
  } else if (mood === 'happy') {
    // Bouncing musical eighth note
    const nx = 76;
    const ny = 12 + floatY;
    rect(c, nx + 4, ny, 2, 11, '#d9535c');
    rect(c, nx + 4, ny, 7, 3, '#d9535c');
    rect(c, nx, ny + 8, 6, 4, '#d9535c');
    rect(c, nx + 1, ny + 9, 2, 1, '#ffb3b8');
  } else if (mood === 'reflective') {
    // Soft floating thought bubbles
    fillOval(c, 73, 25, 2, 2, '#ffffff');
    fillOval(c, 78, 19 + floatY, 3, 3, '#ffffff');
    fillOval(c, 83, 12 + floatY, 5, 4, '#ffffff');
    fillOval(c, 83, 12 + floatY, 3, 2, '#e6f0fa');
  }

  // Subtle crisp DS corner tick frame inside portrait
  ctxCornerTicks(c);

  targetCtx.imageSmoothingEnabled = false;
  targetCtx.clearRect(0, 0, canvas.width, canvas.height);
  targetCtx.drawImage(portraitScratchCanvas, 0, 0, canvas.width, canvas.height);
}

function ctxCornerTicks(c: CanvasRenderingContext2D): void {
  const tickCol = 'rgba(255, 255, 255, 0.45)';
  rect(c, 2, 2, 6, 1, tickCol);
  rect(c, 2, 2, 1, 6, tickCol);
  rect(c, 88, 2, 6, 1, tickCol);
  rect(c, 93, 2, 1, 6, tickCol);
  rect(c, 2, 93, 6, 1, tickCol);
  rect(c, 2, 88, 1, 6, tickCol);
  rect(c, 88, 93, 6, 1, tickCol);
  rect(c, 93, 88, 1, 6, tickCol);
}
