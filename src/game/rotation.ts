import type { FurnitureItem, RoomLayout } from '../../shared/types';
import type { Direction } from './sprites';

/**
 * Camera rotation index:
 * - `0`: North (Top) wall visible at back of room (canonical layout)
 * - `1`: East (Right) wall rotated to top of screen
 * - `2`: South (Bottom) wall rotated to top of screen
 * - `3`: West (Left) wall rotated to top of screen
 */
export type RoomRotation = 0 | 1 | 2 | 3;

export const ROTATION_LABELS: Record<RoomRotation, string> = {
  0: 'North Wall',
  1: 'East Wall',
  2: 'South Wall',
  3: 'West Wall',
};

export const ROTATION_SHORT: Record<RoomRotation, string> = {
  0: 'N',
  1: 'E',
  2: 'S',
  3: 'W',
};

export interface ViewDimensions {
  width: number;
  height: number;
  floorW: number;
  floorH: number;
}

export interface TileCoord {
  x: number;
  y: number;
}

const WALL_ROWS = 2;
const CLOCKWISE_DIRS: Direction[] = ['up', 'right', 'down', 'left'];

export function nextRotation(rot: RoomRotation): RoomRotation {
  return ((rot + 1) % 4) as RoomRotation;
}

export function getViewDimensions(
  room: Pick<RoomLayout, 'width' | 'height'>,
  rot: RoomRotation
): ViewDimensions {
  const W = room.width;
  const FH = Math.max(1, room.height - WALL_ROWS);
  if (rot % 2 === 0) {
    return {
      width: W,
      height: FH + WALL_ROWS,
      floorW: W,
      floorH: FH,
    };
  }
  return {
    width: FH,
    height: W + WALL_ROWS,
    floorW: FH,
    floorH: W,
  };
}

/**
 * Exact bijection from canonical floor tile `(tx, ty)` (`ty >= 2`) to view-space tile `(vx, vy)`.
 * Also supports fractional coordinates `(tx, ty)` for smooth character interpolation.
 * - `rot = 0`: North wall (`ty = 2`) at `vy = 2`
 * - `rot = 1`: East wall (`tx = W - 1`) at `vy = 2`
 * - `rot = 2`: South wall (`ty = H - 1`) at `vy = 2`
 * - `rot = 3`: West wall (`tx = 0`) at `vy = 2`
 */
export function canonToViewTile(
  tx: number,
  ty: number,
  room: Pick<RoomLayout, 'width' | 'height'>,
  rot: RoomRotation
): TileCoord {
  if (rot === 0) {
    return { x: tx, y: ty };
  }
  const W = room.width;
  const FH = Math.max(1, room.height - WALL_ROWS);
  const fx = tx;
  const fy = ty - WALL_ROWS;

  let vfx: number;
  let vfy: number;
  if (rot === 1) {
    vfx = fy;
    vfy = W - 1 - fx;
  } else if (rot === 2) {
    vfx = W - 1 - fx;
    vfy = FH - 1 - fy;
  } else {
    // rot === 3
    vfx = FH - 1 - fy;
    vfy = fx;
  }
  return { x: vfx, y: vfy + WALL_ROWS };
}

/**
 * Exact inverse of `canonToViewTile` for floor tiles (`vy >= 2`).
 * For back-wall clicks (`vy < 2`) when `rot === 0`, passes through directly;
 * when `rot !== 0`, maps to the adjacent canonical floor row along the visible back wall.
 */
export function viewToCanonTile(
  vx: number,
  vy: number,
  room: Pick<RoomLayout, 'width' | 'height'>,
  rot: RoomRotation
): TileCoord {
  if (rot === 0) {
    return { x: vx, y: vy };
  }
  const W = room.width;
  const FH = Math.max(1, room.height - WALL_ROWS);
  const vfx = vx;
  const vfy = vy - WALL_ROWS;

  let fx: number;
  let fy: number;
  if (rot === 1) {
    fx = W - 1 - vfy;
    fy = vfx;
  } else if (rot === 2) {
    fx = W - 1 - vfx;
    fy = FH - 1 - vfy;
  } else {
    // rot === 3
    fx = vfy;
    fy = FH - 1 - vfx;
  }
  return { x: fx, y: fy + WALL_ROWS };
}

/**
 * Transforms a canonical `FurnitureItem` bounding box into view-space coordinates.
 * Returns `null` for North-wall-mounted items (`y <= 1`) when `rot !== 0`,
 * because they belong to the North wall rather than the currently visible back wall.
 */
export function canonToViewItem(
  item: FurnitureItem,
  room: Pick<RoomLayout, 'width' | 'height'>,
  rot: RoomRotation
): FurnitureItem | null {
  if (item.y < WALL_ROWS) {
    if (rot !== 0) return null;
    return { ...item };
  }
  if (rot === 0) {
    return { ...item };
  }

  const c1 = canonToViewTile(item.x, item.y, room, rot);
  const c2 = canonToViewTile(
    item.x + Math.max(1, item.width) - 1,
    item.y + Math.max(1, item.height) - 1,
    room,
    rot
  );

  const minX = Math.min(c1.x, c2.x);
  const maxX = Math.max(c1.x, c2.x);
  const minY = Math.min(c1.y, c2.y);
  const maxY = Math.max(c1.y, c2.y);

  return {
    ...item,
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

/**
 * Maps a canonical facing direction to the visual screen direction in `rot`.
 */
export function canonDirToViewDir(dir: Direction, rot: RoomRotation): Direction {
  const idx = CLOCKWISE_DIRS.indexOf(dir);
  return CLOCKWISE_DIRS[(idx - rot + 4) % 4];
}

/**
 * Maps a visual screen direction (e.g. WASD / Arrow key) to canonical facing direction.
 */
export function viewDirToCanonDir(dir: Direction, rot: RoomRotation): Direction {
  const idx = CLOCKWISE_DIRS.indexOf(dir);
  return CLOCKWISE_DIRS[(idx + rot) % 4];
}

/**
 * Maps a visual screen direction (WASD / Arrow) to a canonical grid step `(dx, dy)`
 * so pressing Up/Left/Down/Right ALWAYS moves the character visually Up/Left/Down/Right!
 */
export function viewDirToCanonDelta(dir: Direction, rot: RoomRotation): TileCoord {
  const canonDir = viewDirToCanonDir(dir, rot);
  switch (canonDir) {
    case 'up':
      return { x: 0, y: -1 };
    case 'right':
      return { x: 1, y: 0 };
    case 'down':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
  }
}
