import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AmbientState,
  CharacterAppearance,
  FurnitureItem,
  MoodType,
  RoomLayout,
  StationId,
} from '../../shared/types';
import {
  DS_UI,
  FLOOR_THEMES,
  RAIN_ATMOSPHERE,
  TIME_OF_DAY_LIGHTING,
  WALL_THEMES,
  resolveTimeOfDay,
  type FloorThemeId,
  type ResolvedTimeOfDay,
  type WallThemeId,
} from './palette';
import {
  FURNITURE_CATALOG,
  STATION_META,
  cloneDefaultRoomLayout,
  getCatalogEntry,
  type FurnitureCatalogEntry,
} from './roomDefaults';
import {
  TILE_SIZE,
  renderBathroomBackdrop,
  renderCharacterSprite,
  renderFurnitureItem,
  renderRoomBackdrop,
  renderWallDetails,
  type Direction,
} from './sprites';
import {
  BATHROOM_ENTRY_SPAWN,
  BATHROOM_LAYOUT,
  BEDROOM_RETURN_SPAWN,
  getBathroomInteraction,
} from './bathroom';
import {
  ROTATION_LABELS,
  ROTATION_SHORT,
  canonDirToViewDir,
  canonToViewItem,
  canonToViewTile,
  getViewDimensions,
  nextRotation,
  viewDirToCanonDelta,
  viewDirToCanonDir,
  viewToCanonTile,
  type RoomRotation,
} from './rotation';
import {
  playBlip,
  playCancel,
  playConfirm,
  playStep,
  playSuccess,
  unlockAudio,
} from './audio';

export interface RoomCanvasProps {
  room: RoomLayout;
  appearance: CharacterAppearance;
  ambient: AmbientState;
  mood: MoodType;
  editorMode: boolean;
  onOpenStation: (stationId: StationId) => void;
  onSaveRoom: (room: RoomLayout) => void;
  onExitEditor: () => void;
}

interface GridPoint {
  x: number;
  y: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

interface PlayerState {
  tileX: number;
  tileY: number;
  fromX: number;
  fromY: number;
  targetX: number;
  targetY: number;
  moveProgress: number; // 0..1 when moving
  moving: boolean;
  facing: Direction;
  stepToggle: number;
  walkFrame: number; // 0 idle, 1 left stride, 2 passing, 3 right stride
  pathQueue: GridPoint[];
  pendingStation: FurnitureItem | null;
}

interface DialogueToast {
  title: string;
  text: string;
  accent: string;
  expiresAt: number;
}

type ActiveRoomId = 'bedroom' | 'bathroom';

interface RoomTransitionState {
  active: boolean;
  targetRoom: ActiveRoomId;
  elapsed: number;
  duration: number;
  swapped: boolean;
}

// TILE_SIZE = 32 -> 2x crisp integer pixel scale = 64px per tile
const INTERNAL_SCALE = 2;
const SCALED_TILE = TILE_SIZE * INTERNAL_SCALE;
const WALL_ITEM_Y_SHIFT = Math.round((10 / TILE_SIZE) * SCALED_TILE);
const POSTER_WALL_Y_SHIFT = Math.round((22 / TILE_SIZE) * SCALED_TILE);
const MOVE_TILES_PER_SEC = 5.4;

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function getWallItemShiftY(item: { type: string; y: number }): number {
  if (!isWallItem(item) || item.y !== 1) return 0;
  return item.type === 'poster' ? -POSTER_WALL_Y_SHIFT : -WALL_ITEM_Y_SHIFT;
}

const WALL_TYPES = new Set(['window', 'corkboard', 'poster', 'towel_rack']);

function isWallItem(item: { type: string; y?: number }): boolean {
  return WALL_TYPES.has(item.type) || (typeof item.y === 'number' && item.y <= 1);
}

function cloneRoom(r: RoomLayout): RoomLayout {
  return {
    ...r,
    items: r.items.map((item) => ({ ...item })),
  };
}

function isTileWalkable(room: RoomLayout, x: number, y: number): boolean {
  if (x < 0 || x >= room.width || y < 2 || y >= room.height) {
    return false;
  }
  for (const item of room.items) {
    if (!item.solid) continue;
    if (
      x >= item.x &&
      x < item.x + item.width &&
      y >= item.y &&
      y < item.y + item.height
    ) {
      return false;
    }
  }
  return true;
}

function findNearestWalkable(room: RoomLayout, startX: number, startY: number): GridPoint {
  const sx = Math.max(0, Math.min(room.width - 1, startX));
  const sy = Math.max(2, Math.min(room.height - 1, startY));
  if (isTileWalkable(room, sx, sy)) {
    return { x: sx, y: sy };
  }
  const visited = new Set<string>([`${sx},${sy}`]);
  const queue: GridPoint[] = [{ x: sx, y: sy }];
  const dirs: GridPoint[] = [
    { x: 0, y: 1 },
    { x: 0, y: -1 },
    { x: 1, y: 0 },
    { x: -1, y: 0 },
  ];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const d of dirs) {
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      const key = `${nx},${ny}`;
      if (nx < 0 || nx >= room.width || ny < 2 || ny >= room.height) continue;
      if (visited.has(key)) continue;
      if (isTileWalkable(room, nx, ny)) {
        return { x: nx, y: ny };
      }
      visited.add(key);
      queue.push({ x: nx, y: ny });
    }
  }
  return { x: Math.floor(room.width / 2), y: Math.max(2, Math.floor(room.height / 2)) };
}

function computeBfsPath(
  room: RoomLayout,
  start: GridPoint,
  goal: GridPoint
): GridPoint[] {
  if (start.x === goal.x && start.y === goal.y) return [];
  if (!isTileWalkable(room, goal.x, goal.y)) return [];

  const keyOf = (p: GridPoint) => `${p.x},${p.y}`;
  const queue: GridPoint[] = [start];
  const parent = new Map<string, GridPoint | null>();
  parent.set(keyOf(start), null);

  const dirs: GridPoint[] = [
    { x: 0, y: -1 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
    { x: 1, y: 0 },
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.x === goal.x && cur.y === goal.y) {
      const path: GridPoint[] = [];
      let node: GridPoint | null = cur;
      while (node && !(node.x === start.x && node.y === start.y)) {
        path.push(node);
        node = parent.get(keyOf(node)) ?? null;
      }
      path.reverse();
      return path;
    }
    for (const d of dirs) {
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      const nKey = `${nx},${ny}`;
      if (parent.has(nKey)) continue;
      if (!isTileWalkable(room, nx, ny)) continue;
      parent.set(nKey, cur);
      queue.push({ x: nx, y: ny });
    }
  }

  return [];
}

function getDirectionBetween(from: GridPoint, to: GridPoint): Direction {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx < 0 ? 'left' : 'right';
  }
  return dy < 0 ? 'up' : 'down';
}

function getDirectionTowardsItem(player: GridPoint, item: FurnitureItem): Direction {
  const centerX = item.x + (item.width - 1) / 2;
  const centerY = item.y + (item.height - 1) / 2;
  const dx = centerX - player.x;
  const dy = centerY - player.y;
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx < 0 ? 'left' : 'right';
  }
  return dy < 0 ? 'up' : 'down';
}

function findItemAtTile(room: RoomLayout, tx: number, ty: number): FurnitureItem | null {
  const priorityOf = (item: FurnitureItem): number => {
    if (item.type === 'rug' || item.type === 'bath_mat') return 0;
    if (item.type === 'bathroom_door' || item.type === 'bathroom_exit') return 1;
    return 2;
  };
  const ordered = [...room.items].sort((a, b) => priorityOf(b) - priorityOf(a));
  for (const item of ordered) {
    if (
      tx >= item.x &&
      tx < item.x + item.width &&
      ty >= item.y &&
      ty < item.y + item.height
    ) {
      return item;
    }
  }
  // Clicking row 0 directly above a row-1 wall item (drawn elevated on the wall) hits it cleanly
  if (ty === 0) {
    for (const item of ordered) {
      if (
        isWallItem(item) &&
        item.y === 1 &&
        tx >= item.x &&
        tx < item.x + item.width
      ) {
        return item;
      }
    }
  }
  return null;
}

function isInteractiveItem(item: FurnitureItem, roomId: ActiveRoomId): boolean {
  if (item.stationId) return true;
  if (roomId === 'bathroom' && getBathroomInteraction(item.type) !== null) {
    return true;
  }
  return false;
}

function getDoorDestinationAtTile(
  room: RoomLayout,
  x: number,
  y: number,
  roomId: ActiveRoomId
): ActiveRoomId | null {
  const targetType = roomId === 'bedroom' ? 'bathroom_door' : 'bathroom_exit';
  for (const item of room.items) {
    if (item.type !== targetType) continue;
    if (x >= item.x && x < item.x + item.width && y >= item.y && y < item.y + item.height) {
      return roomId === 'bedroom' ? 'bathroom' : 'bedroom';
    }
  }
  return null;
}

function getAdjacentWalkableTilesForItem(
  room: RoomLayout,
  item: FurnitureItem
): GridPoint[] {
  const candidates: GridPoint[] = [];
  const seen = new Set<string>();
  const add = (x: number, y: number) => {
    const key = `${x},${y}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (isTileWalkable(room, x, y)) {
      candidates.push({ x, y });
    }
  };

  if (isWallItem(item)) {
    for (let x = item.x; x < item.x + item.width; x++) {
      add(x, 2);
    }
    return candidates;
  }

  for (let x = item.x; x < item.x + item.width; x++) {
    add(x, item.y + item.height);
  }
  for (let y = item.y; y < item.y + item.height; y++) {
    add(item.x - 1, y);
    add(item.x + item.width, y);
  }
  for (let x = item.x; x < item.x + item.width; x++) {
    add(x, item.y - 1);
  }
  return candidates;
}

function findTargetedStation(
  room: RoomLayout,
  tileX: number,
  tileY: number,
  facing: Direction,
  roomId: ActiveRoomId = 'bedroom'
): FurnitureItem | null {
  const stationAt = (x: number, y: number): FurnitureItem | null => {
    for (const item of room.items) {
      if (!isInteractiveItem(item, roomId)) continue;
      if (
        x >= item.x &&
        x < item.x + item.width &&
        y >= item.y &&
        y < item.y + item.height
      ) {
        return item;
      }
    }
    return null;
  };

  const delta: Record<Direction, GridPoint> = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
  };

  const fx = tileX + delta[facing].x;
  const fy = tileY + delta[facing].y;
  const direct = stationAt(fx, fy);
  if (direct) return direct;

  if (facing === 'up' && tileY === 2) {
    const wallTop = stationAt(tileX, 0);
    if (wallTop) return wallTop;
  }

  const neighbors: GridPoint[] = [
    { x: tileX, y: tileY - 1 },
    { x: tileX, y: tileY + 1 },
    { x: tileX - 1, y: tileY },
    { x: tileX + 1, y: tileY },
  ];
  if (tileY === 2) {
    neighbors.unshift({ x: tileX, y: 0 });
  }
  for (const n of neighbors) {
    const found = stationAt(n.x, n.y);
    if (found) return found;
  }
  return null;
}

function canPlaceItem(
  room: RoomLayout,
  candidate: { x: number; y: number; width: number; height: number; type: string; solid: boolean },
  ignoreItemId?: string
): boolean {
  const wallMounted = WALL_TYPES.has(candidate.type);
  if (candidate.x < 0 || candidate.x + candidate.width > room.width) {
    return false;
  }
  if (wallMounted) {
    if (candidate.y < 0 || candidate.y + candidate.height > 2) return false;
  } else {
    if (candidate.y < 2 || candidate.y + candidate.height > room.height) return false;
  }

  for (const other of room.items) {
    if (ignoreItemId && other.id === ignoreItemId) continue;
    const candidateIsRug = candidate.type === 'rug';
    const otherIsRug = other.type === 'rug';
    if (candidateIsRug !== otherIsRug) continue;

    const overlapX =
      candidate.x < other.x + other.width && candidate.x + candidate.width > other.x;
    const overlapY =
      candidate.y < other.y + other.height && candidate.y + candidate.height > other.y;
    if (overlapX && overlapY) {
      return false;
    }
  }
  return true;
}

function createParticlePool(widthPx: number, heightPx: number): Particle[] {
  const list: Particle[] = [];
  for (let i = 0; i < 42; i++) {
    list.push({
      x: (((i * 73) % 997) / 997) * widthPx,
      y: (((i * 191) % 991) / 991) * heightPx,
      vx: -0.22 + ((i * 31) % 10) * 0.045,
      vy: 0.14 + ((i * 17) % 10) * 0.055,
      size: i % 3 === 0 ? 4 : 3,
      alpha: 0.34 + (i % 5) * 0.12,
      phase: (i * 0.87) % (Math.PI * 2),
    });
  }
  return list;
}

export const RoomCanvas: React.FC<RoomCanvasProps> = ({
  room,
  appearance,
  ambient,
  mood,
  editorMode,
  onOpenStation,
  onSaveRoom,
  onExitEditor,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageBounds, setStageBounds] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  // Room Layout Editor state
  const [draftRoom, setDraftRoom] = useState<RoomLayout>(() => cloneRoom(room));
  const [editorTool, setEditorTool] = useState<'select' | 'place' | 'move'>('select');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [placeCatalogType, setPlaceCatalogType] = useState<string>('plant');
  const [hoverTile, setHoverTile] = useState<GridPoint | null>(null);

  // Play mode interactive state
  const [activeRoom, setActiveRoom] = useState<ActiveRoomId>('bedroom');
  const [targetedStation, setTargetedStation] = useState<FurnitureItem | null>(null);
  const [dialogueToast, setDialogueToast] = useState<DialogueToast | null>(null);
  const [showTouchPad, setShowTouchPad] = useState<boolean>(false);
  const [rotation, setRotation] = useState<RoomRotation>(0);
  const [turnPulse, setTurnPulse] = useState<boolean>(false);

  const effectiveRoomId: ActiveRoomId = editorMode ? 'bedroom' : activeRoom;
  const activeLayout: RoomLayout = editorMode
    ? draftRoom
    : effectiveRoomId === 'bathroom'
      ? BATHROOM_LAYOUT
      : room;
  const activeRotation: RoomRotation =
    editorMode || effectiveRoomId === 'bathroom' ? 0 : rotation;

  // Refs synced for 60fps requestAnimationFrame loop
  const bedroomRoomRef = useRef<RoomLayout>(room);
  const activeRoomIdRef = useRef<ActiveRoomId>(effectiveRoomId);
  const activeRoomRef = useRef<RoomLayout>(activeLayout);
  const appearanceRef = useRef<CharacterAppearance>(appearance);
  const ambientRef = useRef<AmbientState>(ambient);
  const editorModeRef = useRef<boolean>(editorMode);
  const rotationRef = useRef<RoomRotation>(activeRotation);
  const editorToolRef = useRef<'select' | 'place' | 'move'>(editorTool);
  const selectedItemIdRef = useRef<string | null>(selectedItemId);
  const placeCatalogTypeRef = useRef<string>(placeCatalogType);
  const hoverTileRef = useRef<GridPoint | null>(hoverTile);
  const targetedStationRef = useRef<FurnitureItem | null>(targetedStation);
  const onOpenStationRef = useRef(onOpenStation);

  bedroomRoomRef.current = room;
  activeRoomIdRef.current = effectiveRoomId;
  activeRoomRef.current = activeLayout;
  appearanceRef.current = appearance;
  ambientRef.current = ambient;
  editorModeRef.current = editorMode;
  rotationRef.current = activeRotation;
  editorToolRef.current = editorTool;
  selectedItemIdRef.current = selectedItemId;
  placeCatalogTypeRef.current = placeCatalogType;
  hoverTileRef.current = hoverTile;
  targetedStationRef.current = targetedStation;
  onOpenStationRef.current = onOpenStation;

  // Smooth ~340ms room-entry transition state (Bedroom <-> Bathroom)
  const transitionRef = useRef<RoomTransitionState>({
    active: false,
    targetRoom: 'bedroom',
    elapsed: 0,
    duration: 0.34,
    swapped: false,
  });

  const pressedDirsRef = useRef<Direction[]>([]);
  const particlesRef = useRef<Particle[]>(
    createParticlePool(room.width * SCALED_TILE, room.height * SCALED_TILE)
  );

  const initialSpawn = findNearestWalkable(room, 4, 5);
  const playerRef = useRef<PlayerState>({
    tileX: initialSpawn.x,
    tileY: initialSpawn.y,
    fromX: initialSpawn.x,
    fromY: initialSpawn.y,
    targetX: initialSpawn.x,
    targetY: initialSpawn.y,
    moveProgress: 0,
    moving: false,
    facing: 'down',
    stepToggle: 0,
    walkFrame: 0,
    pathQueue: [],
    pendingStation: null,
  });

  // Track stage container size so the 9x7 (or any size) room fills the whole screen crisply
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageBounds((prev) =>
          Math.abs(prev.width - rect.width) < 1 && Math.abs(prev.height - rect.height) < 1
            ? prev
            : { width: rect.width, height: rect.height }
        );
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [editorMode]);

  // Rotate camera 90deg clockwise (N -> E -> S -> W -> N) with calm transition pulse (Bedroom only)
  const rotateRoomView = useCallback(() => {
    if (editorModeRef.current || activeRoomIdRef.current !== 'bedroom') return;
    unlockAudio();
    playBlip();
    pressedDirsRef.current = [];
    setRotation((prev) => nextRotation(prev));
    setTurnPulse(true);
  }, []);

  // Smooth ~340ms dungeon shadow/iris room transition between Bedroom <-> Bathroom
  const startRoomTransition = useCallback((targetRoom: ActiveRoomId) => {
    if (editorModeRef.current) return;
    if (transitionRef.current.active) return;
    if (activeRoomIdRef.current === targetRoom) return;
    unlockAudio();
    playConfirm();
    pressedDirsRef.current = [];
    playerRef.current.pathQueue = [];
    playerRef.current.pendingStation = null;
    setDialogueToast(null);
    transitionRef.current = {
      active: true,
      targetRoom,
      elapsed: 0,
      duration: 0.34,
      swapped: false,
    };
  }, []);

  useEffect(() => {
    if (!turnPulse) return;
    const id = window.setTimeout(() => setTurnPulse(false), 140);
    return () => window.clearTimeout(id);
  }, [turnPulse]);

  // Sync draftRoom & auto-reset to Bedroom North view whenever entering editorMode
  useEffect(() => {
    if (editorMode) {
      transitionRef.current.active = false;
      activeRoomIdRef.current = 'bedroom';
      setActiveRoom('bedroom');
      setRotation(0);
      setDraftRoom(cloneRoom(room));
      setEditorTool('select');
      setSelectedItemId(null);
      setHoverTile(null);
      playerRef.current.pathQueue = [];
      playerRef.current.pendingStation = null;
    }
  }, [editorMode, room]);

  // Ensure player never gets trapped inside furniture or out-of-bounds after room layout updates
  useEffect(() => {
    if (transitionRef.current.active) return;
    const p = playerRef.current;
    const outOfBounds =
      p.tileX < 0 ||
      p.tileX >= activeLayout.width ||
      p.tileY < 2 ||
      p.tileY >= activeLayout.height;
    if (outOfBounds || !isTileWalkable(activeLayout, p.tileX, p.tileY)) {
      const safe = outOfBounds
        ? findNearestWalkable(
            activeLayout,
            Math.min(4, activeLayout.width - 1),
            Math.min(5, activeLayout.height - 1)
          )
        : findNearestWalkable(activeLayout, p.tileX, p.tileY);
      p.tileX = safe.x;
      p.tileY = safe.y;
      p.fromX = safe.x;
      p.fromY = safe.y;
      p.targetX = safe.x;
      p.targetY = safe.y;
      p.moving = false;
      p.moveProgress = 0;
      p.pathQueue = [];
    }
    const near = findTargetedStation(activeLayout, p.tileX, p.tileY, p.facing, effectiveRoomId);
    setTargetedStation(near);
  }, [activeLayout, effectiveRoomId]);

  // Trigger a station or bathroom fixture interaction with crisp Gen 4 DS dialogue toast + callback
  const triggerStationInteract = useCallback((stationItem: FurnitureItem) => {
    if (stationItem.stationId) {
      pressedDirsRef.current = [];
      unlockAudio();
      playConfirm();
      const meta = STATION_META[stationItem.stationId];
      setDialogueToast({
        title: stationItem.label || meta.title,
        text: meta.greeting,
        accent: meta.accent,
        expiresAt: Date.now() + 3400,
      });
      onOpenStationRef.current(stationItem.stationId);
      return;
    }

    const bathMeta = getBathroomInteraction(stationItem.type);
    if (bathMeta) {
      pressedDirsRef.current = [];
      unlockAudio();
      playConfirm();
      setDialogueToast({
        title: stationItem.label || bathMeta.title,
        text: bathMeta.text,
        accent: bathMeta.accent,
        expiresAt: Date.now() + 3400,
      });
    }
  }, []);

  // Auto-dismiss dialogue toast
  useEffect(() => {
    if (!dialogueToast) return;
    const ms = Math.max(200, dialogueToast.expiresAt - Date.now());
    const id = window.setTimeout(() => setDialogueToast(null), ms);
    return () => window.clearTimeout(id);
  }, [dialogueToast]);

  // Keyboard controls (WASD / Arrow keys + E / Space / Enter) with open-modal dialog guard
  useEffect(() => {
    const keyToDir = (code: string, key: string): Direction | null => {
      if (code === 'ArrowUp' || code === 'KeyW' || key === 'w' || key === 'W') return 'up';
      if (code === 'ArrowDown' || code === 'KeyS' || key === 's' || key === 'S') return 'down';
      if (code === 'ArrowLeft' || code === 'KeyA' || key === 'a' || key === 'A') return 'left';
      if (code === 'ArrowRight' || code === 'KeyD' || key === 'd' || key === 'D') return 'right';
      return null;
    };

    const isInputFocused = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) {
        pressedDirsRef.current = [];
        return;
      }
      if (isInputFocused(e.target)) {
        pressedDirsRef.current = [];
        return;
      }

      if (editorModeRef.current) {
        if (e.key === 'Escape') {
          if (editorToolRef.current === 'move') {
            setEditorTool('select');
          } else {
            setSelectedItemId(null);
          }
        }
        return;
      }

      if (
        (e.key === 'r' || e.key === 'R') &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        if (activeRoomIdRef.current === 'bedroom') {
          e.preventDefault();
          rotateRoomView();
        }
        return;
      }

      if (transitionRef.current.active) {
        return;
      }

      const dir = keyToDir(e.code, e.key);
      if (dir) {
        e.preventDefault();
        unlockAudio();
        const dirs = pressedDirsRef.current;
        if (!dirs.includes(dir)) {
          dirs.push(dir);
        }
        playerRef.current.pathQueue = [];
        playerRef.current.pendingStation = null;
        return;
      }

      if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') {
        const station = targetedStationRef.current;
        if (station && isInteractiveItem(station, activeRoomIdRef.current)) {
          e.preventDefault();
          triggerStationInteract(station);
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const dir = keyToDir(e.code, e.key);
      if (dir) {
        pressedDirsRef.current = pressedDirsRef.current.filter((d) => d !== dir);
      }
    };

    const handleBlur = () => {
      pressedDirsRef.current = [];
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [triggerStationInteract, rotateRoomView]);

  // Convert pointer event to canonical room tile coordinates (rotation-aware!)
  const getTileFromPointer = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>): GridPoint | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rectBounds = canvas.getBoundingClientRect();
      if (rectBounds.width <= 0 || rectBounds.height <= 0) return null;

      const curRoom = activeRoomRef.current;
      const rot: RoomRotation = editorModeRef.current ? 0 : rotationRef.current;
      const viewDims = getViewDimensions(curRoom, rot);

      const normX = (e.clientX - rectBounds.left) / rectBounds.width;
      const normY = (e.clientY - rectBounds.top) / rectBounds.height;
      const vx = Math.floor(normX * viewDims.width);
      const vy = Math.floor(normY * viewDims.height);
      if (vx < 0 || vx >= viewDims.width || vy < 0 || vy >= viewDims.height) {
        return null;
      }

      if (rot === 0) {
        return { x: vx, y: vy };
      }

      // In rotated views, allow clicking the lower back-wall overhang (vy === 1) of tall front-wall furniture or the West-wall bathroom door
      if (vy < 2) {
        if (vy === 1) {
          const adjCanon = viewToCanonTile(vx, 2, curRoom, rot);
          const adjItem = findItemAtTile(curRoom, adjCanon.x, adjCanon.y);
          if (adjItem && (adjItem.solid || adjItem.type === 'bathroom_door')) {
            return adjCanon;
          }
        }
        return null;
      }

      return viewToCanonTile(vx, vy, curRoom, rot);
    },
    []
  );

  // Canvas click handler (Play Mode: walk/interact | Editor Mode: select/place/move)
  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      unlockAudio();
      const tile = getTileFromPointer(e);
      if (!tile) return;

      if (editorModeRef.current) {
        const currentDraft = activeRoomRef.current;

        if (editorToolRef.current === 'place') {
          const entry = getCatalogEntry(placeCatalogTypeRef.current);
          if (!entry) return;
          const candidate = {
            x: tile.x,
            y: tile.y,
            width: entry.width,
            height: entry.height,
            type: entry.type,
            solid: entry.solid,
          };
          if (!canPlaceItem(currentDraft, candidate)) {
            playCancel();
            return;
          }
          const newItem: FurnitureItem = {
            id: `item-${entry.type}-${Date.now().toString(36)}`,
            type: entry.type,
            x: tile.x,
            y: tile.y,
            width: entry.width,
            height: entry.height,
            stationId: entry.defaultStationId,
            label: entry.name,
            solid: entry.solid,
          };
          setDraftRoom((prev) => ({
            ...prev,
            items: [...prev.items, newItem],
          }));
          setSelectedItemId(newItem.id);
          playConfirm();
          return;
        }

        if (editorToolRef.current === 'move' && selectedItemIdRef.current) {
          const movingItem = currentDraft.items.find((i) => i.id === selectedItemIdRef.current);
          if (!movingItem) {
            setEditorTool('select');
            return;
          }
          const candidate = {
            x: tile.x,
            y: tile.y,
            width: movingItem.width,
            height: movingItem.height,
            type: movingItem.type,
            solid: movingItem.solid,
          };
          if (!canPlaceItem(currentDraft, candidate, movingItem.id)) {
            playCancel();
            return;
          }
          setDraftRoom((prev) => ({
            ...prev,
            items: prev.items.map((it) =>
              it.id === movingItem.id ? { ...it, x: tile.x, y: tile.y } : it
            ),
          }));
          setEditorTool('select');
          playConfirm();
          return;
        }

        // Select mode
        const hit = findItemAtTile(currentDraft, tile.x, tile.y);
        if (hit) {
          setSelectedItemId(hit.id);
          playBlip();
        } else {
          setSelectedItemId(null);
        }
        return;
      }

      // --- PLAY MODE ---
      if (transitionRef.current.active) return;
      const currentRoom = activeRoomRef.current;
      const curRoomId = activeRoomIdRef.current;
      const p = playerRef.current;
      const startPt: GridPoint = p.moving
        ? { x: p.targetX, y: p.targetY }
        : { x: p.tileX, y: p.tileY };

      const clickedItem = findItemAtTile(currentRoom, tile.x, tile.y);
      if (clickedItem && isInteractiveItem(clickedItem, curRoomId)) {
        const adjTiles = getAdjacentWalkableTilesForItem(currentRoom, clickedItem);
        const alreadyAdjacent = adjTiles.some(
          (t) => t.x === startPt.x && t.y === startPt.y
        );
        if (alreadyAdjacent) {
          p.facing = getDirectionTowardsItem(startPt, clickedItem);
          p.pathQueue = [];
          p.pendingStation = null;
          setTargetedStation(clickedItem);
          triggerStationInteract(clickedItem);
          return;
        }

        let bestPath: GridPoint[] | null = null;
        for (const adj of adjTiles) {
          const path = computeBfsPath(currentRoom, startPt, adj);
          if (path.length > 0 && (!bestPath || path.length < bestPath.length)) {
            bestPath = path;
          }
        }
        if (bestPath && bestPath.length > 0) {
          p.pathQueue = bestPath;
          p.pendingStation = clickedItem;
          playBlip();
        }
        return;
      }

      if (isTileWalkable(currentRoom, tile.x, tile.y)) {
        // Clicking the doorway tile while already standing on it enters/exits cleanly
        if (startPt.x === tile.x && startPt.y === tile.y) {
          const doorDest = getDoorDestinationAtTile(currentRoom, tile.x, tile.y, curRoomId);
          if (doorDest) {
            startRoomTransition(doorDest);
            return;
          }
        }
        const path = computeBfsPath(currentRoom, startPt, tile);
        if (path.length > 0) {
          p.pathQueue = path;
          p.pendingStation = null;
        }
      }
    },
    [getTileFromPointer, triggerStationInteract, startRoomTransition]
  );

  const handleCanvasMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!editorModeRef.current) return;
      const tile = getTileFromPointer(e);
      setHoverTile(tile);
    },
    [getTileFromPointer]
  );

  // Main 60fps Gen 4 DS Game & Atmosphere Loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let frameCount = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      frameCount += 1;

      let curRoom = activeRoomRef.current;
      let curRoomId = activeRoomIdRef.current;
      const curAmbient = ambientRef.current;
      const curAppearance = appearanceRef.current;
      const isEditing = editorModeRef.current;
      const p = playerRef.current;

      // 0. Advance smooth dungeon iris/shadow room transition (Bedroom <-> Bathroom)
      const tr = transitionRef.current;
      if (tr.active) {
        tr.elapsed += dt;
        const midpoint = tr.duration * 0.48;
        if (!tr.swapped && tr.elapsed >= midpoint) {
          tr.swapped = true;
          curRoomId = tr.targetRoom;
          activeRoomIdRef.current = tr.targetRoom;
          if (tr.targetRoom === 'bathroom') {
            curRoom = BATHROOM_LAYOUT;
            activeRoomRef.current = BATHROOM_LAYOUT;
            rotationRef.current = 0;
            p.tileX = BATHROOM_ENTRY_SPAWN.x;
            p.tileY = BATHROOM_ENTRY_SPAWN.y;
            p.fromX = BATHROOM_ENTRY_SPAWN.x;
            p.fromY = BATHROOM_ENTRY_SPAWN.y;
            p.targetX = BATHROOM_ENTRY_SPAWN.x;
            p.targetY = BATHROOM_ENTRY_SPAWN.y;
            p.facing = BATHROOM_ENTRY_SPAWN.facing;
          } else {
            curRoom = bedroomRoomRef.current;
            activeRoomRef.current = curRoom;
            p.tileX = BEDROOM_RETURN_SPAWN.x;
            p.tileY = BEDROOM_RETURN_SPAWN.y;
            p.fromX = BEDROOM_RETURN_SPAWN.x;
            p.fromY = BEDROOM_RETURN_SPAWN.y;
            p.targetX = BEDROOM_RETURN_SPAWN.x;
            p.targetY = BEDROOM_RETURN_SPAWN.y;
            p.facing = BEDROOM_RETURN_SPAWN.facing;
          }
          p.moving = false;
          p.moveProgress = 0;
          p.walkFrame = 0;
          p.pathQueue = [];
          p.pendingStation = null;
          setActiveRoom(tr.targetRoom);
          setTargetedStation(
            findTargetedStation(curRoom, p.tileX, p.tileY, p.facing, tr.targetRoom)
          );
        }
        if (tr.elapsed >= tr.duration) {
          tr.active = false;
        }
      }

      // 1. Update player movement (smooth 4-frame HGSS walk cycle)
      if (!isEditing && !tr.active) {
        if (p.moving) {
          p.moveProgress += dt * MOVE_TILES_PER_SEC;
          if (p.moveProgress >= 1) {
            p.tileX = p.targetX;
            p.tileY = p.targetY;
            p.fromX = p.tileX;
            p.fromY = p.tileY;
            p.moveProgress = 0;
            p.moving = false;
            p.walkFrame = 0;

            // Check if Owen stepped onto a room doorway threshold (bathroom_door / bathroom_exit)
            const doorDest = getDoorDestinationAtTile(curRoom, p.tileX, p.tileY, curRoomId);
            if (doorDest) {
              startRoomTransition(doorDest);
            } else {
              const nextNear = findTargetedStation(curRoom, p.tileX, p.tileY, p.facing, curRoomId);
              if (nextNear?.id !== targetedStationRef.current?.id) {
                setTargetedStation(nextNear);
              }

              if (p.pathQueue.length === 0 && p.pendingStation) {
                const stationToOpen = p.pendingStation;
                p.pendingStation = null;
                p.facing = getDirectionTowardsItem(
                  { x: p.tileX, y: p.tileY },
                  stationToOpen
                );
                setTargetedStation(stationToOpen);
                triggerStationInteract(stationToOpen);
              }
            }
          } else {
            // Smooth 4-frame stride cadence: stride -> passing -> stride
            const strideFrame = p.stepToggle % 2 === 0 ? 1 : 3;
            p.walkFrame = p.moveProgress < 0.68 ? strideFrame : 2;
          }
        }

        if (!p.moving && !transitionRef.current.active) {
          const dirs = pressedDirsRef.current;
          const activeDir = dirs.length > 0 ? dirs[dirs.length - 1] : null;
          const moveRot: RoomRotation = curRoomId === 'bathroom' ? 0 : rotationRef.current;

          if (activeDir) {
            const delta = viewDirToCanonDelta(activeDir, moveRot);
            const nextCanonFacing = viewDirToCanonDir(activeDir, moveRot);
            const prevFacing = p.facing;
            p.facing = nextCanonFacing;
            const nx = p.tileX + delta.x;
            const ny = p.tileY + delta.y;

            if (isTileWalkable(curRoom, nx, ny)) {
              p.fromX = p.tileX;
              p.fromY = p.tileY;
              p.targetX = nx;
              p.targetY = ny;
              p.moveProgress = 0;
              p.moving = true;
              p.stepToggle += 1;
              p.walkFrame = p.stepToggle % 2 === 0 ? 1 : 3;
              playStep();
            } else if (prevFacing !== nextCanonFacing) {
              const nextNear = findTargetedStation(curRoom, p.tileX, p.tileY, p.facing, curRoomId);
              if (nextNear?.id !== targetedStationRef.current?.id) {
                setTargetedStation(nextNear);
              }
            }
          } else if (p.pathQueue.length > 0) {
            const nextStep = p.pathQueue.shift()!;
            if (isTileWalkable(curRoom, nextStep.x, nextStep.y)) {
              p.facing = getDirectionBetween({ x: p.tileX, y: p.tileY }, nextStep);
              p.fromX = p.tileX;
              p.fromY = p.tileY;
              p.targetX = nextStep.x;
              p.targetY = nextStep.y;
              p.moveProgress = 0;
              p.moving = true;
              p.stepToggle += 1;
              p.walkFrame = p.stepToggle % 2 === 0 ? 1 : 3;
              playStep();
            } else {
              p.pathQueue = [];
              p.pendingStation = null;
            }
          }
        }
      }

      // 2. Render frame onto crisp 2x integer-scaled 32x32 Gen 4 DS canvas (rotation-aware!)
      const canvas = canvasRef.current;
      if (canvas) {
        const isBathroom = !isEditing && curRoomId === 'bathroom';
        const rot: RoomRotation = isEditing || isBathroom ? 0 : rotationRef.current;
        const viewDims = getViewDimensions(curRoom, rot);
        const widthPx = viewDims.width * SCALED_TILE;
        const heightPx = viewDims.height * SCALED_TILE;
        if (canvas.width !== widthPx || canvas.height !== heightPx) {
          canvas.width = widthPx;
          canvas.height = heightPx;
          particlesRef.current = createParticlePool(widthPx, heightPx);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = false;
          ctx.clearRect(0, 0, widthPx, heightPx);

          const resolvedTime: ResolvedTimeOfDay = resolveTimeOfDay(curAmbient.timeOfDay);
          const effectiveTime: ResolvedTimeOfDay =
            curAmbient.weather === 'clear_night' ? 'night' : resolvedTime;
          const lighting = TIME_OF_DAY_LIGHTING[effectiveTime];
          const isRain = curAmbient.weather === 'rain';

          // A. Room Backdrop (Bedroom oak/wallpaper OR Bathroom ceramic checkerboard & subway tiles!)
          const viewRoomShell: RoomLayout = {
            ...curRoom,
            width: viewDims.width,
            height: viewDims.height,
          };
          if (isBathroom) {
            renderBathroomBackdrop(ctx, viewRoomShell, SCALED_TILE);
          } else {
            renderRoomBackdrop(ctx, viewRoomShell, SCALED_TILE);
            renderWallDetails(ctx, viewDims.width, curRoom.wallTheme, rot, SCALED_TILE);
          }

          // B. Floor non-solid decor (Gicelle abstract rug rotated truthfully with the room!)
          const rugs = curRoom.items.filter((i) => !i.solid && !isWallItem(i));
          for (const rug of rugs) {
            const vRug = canonToViewItem(rug, curRoom, rot);
            if (vRug) {
              renderFurnitureItem(
                ctx,
                vRug,
                curAmbient,
                resolvedTime,
                frameCount,
                SCALED_TILE,
                rot
              );
            }
          }

          // C. Angled Volumetric Window Light Shafts (North wall view only)
          const windows = rot === 0 ? curRoom.items.filter((i) => i.type === 'window') : [];
          const sunbeamBoxes: Array<{ minX: number; maxX: number; minY: number; maxY: number }> = [];
          if (rot === 0 && windows.length > 0) {
            ctx.save();
            for (const win of windows) {
              const wx = win.x * SCALED_TILE + 14;
              const wy = 2 * SCALED_TILE;
              const ww = win.width * SCALED_TILE - 28;
              const maxReachTiles = Math.max(1.5, curRoom.height - 2.4);
              const reach =
                SCALED_TILE * Math.min(maxReachTiles, isRain ? 1.75 : lighting.windowBeamReach);
              const baseSkew = isRain ? lighting.windowBeamSkew * 0.45 : lighting.windowBeamSkew;
              const clampedSkew =
                win.x === 0
                  ? Math.max(0.28, baseSkew)
                  : win.x + win.width >= curRoom.width
                    ? Math.min(-0.28, baseSkew)
                    : baseSkew;
              const skewPx = SCALED_TILE * clampedSkew;

              const beamGrad = ctx.createLinearGradient(wx, wy, wx + skewPx, wy + reach);
              beamGrad.addColorStop(
                0,
                isRain ? RAIN_ATMOSPHERE.windowBeamColor : lighting.windowBeamColor
              );
              beamGrad.addColorStop(
                0.6,
                isRain ? RAIN_ATMOSPHERE.windowBeamCore : lighting.windowBeamCore
              );
              beamGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

              ctx.fillStyle = beamGrad;
              ctx.beginPath();
              ctx.moveTo(wx, wy);
              ctx.lineTo(wx + ww, wy);
              ctx.lineTo(wx + ww + skewPx + 18, wy + reach);
              ctx.lineTo(wx + skewPx - 12, wy + reach);
              ctx.closePath();
              ctx.fill();

              if (!isRain) {
                const coreGrad = ctx.createLinearGradient(wx, wy, wx + skewPx, wy + reach * 0.85);
                coreGrad.addColorStop(0, lighting.windowBeamCore);
                coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                ctx.fillStyle = coreGrad;
                const paneW = ww * 0.43;
                for (const offset of [2, ww * 0.55]) {
                  ctx.beginPath();
                  ctx.moveTo(wx + offset, wy);
                  ctx.lineTo(wx + offset + paneW, wy);
                  ctx.lineTo(wx + offset + paneW + skewPx * 0.88, wy + reach * 0.88);
                  ctx.lineTo(wx + offset + skewPx * 0.88, wy + reach * 0.88);
                  ctx.closePath();
                  ctx.fill();
                }
              }

              sunbeamBoxes.push({
                minX: Math.min(wx, wx + skewPx - 16),
                maxX: Math.max(wx + ww, wx + ww + skewPx + 18),
                minY: wy,
                maxY: wy + reach,
              });
            }
            ctx.restore();
          }

          // D. North wall-mounted items (window, corkboard, poster — visible in North view rot === 0)
          if (rot === 0) {
            const wallItems = curRoom.items.filter((i) => isWallItem(i));
            for (const wi of wallItems) {
              renderFurnitureItem(ctx, wi, curAmbient, resolvedTime, frameCount, SCALED_TILE, 0);
            }
          }

          // Subtle steady rain mist along window glass during rain (North view)
          if (isRain && windows.length > 0) {
            ctx.save();
            for (const win of windows) {
              const wyShift = win.y === 1 ? -WALL_ITEM_Y_SHIFT : 0;
              const wx = win.x * SCALED_TILE + 10;
              const wy = win.y * SCALED_TILE + wyShift + 8;
              const ww = win.width * SCALED_TILE - 20;
              const wh = win.height * SCALED_TILE - 12;
              ctx.fillStyle = 'rgba(196, 224, 248, 0.102)';
              ctx.fillRect(wx, wy, ww, wh);
            }
            ctx.restore();
          }

          // E. Subtle DS cyan-gold destination marker while click-walking
          if (!isEditing && p.pathQueue.length > 0) {
            const dest = p.pathQueue[p.pathQueue.length - 1];
            const vDest = canonToViewTile(dest.x, dest.y, curRoom, rot);
            const markerAlpha = 0.68 + 0.08 * Math.sin(frameCount * 0.03);
            ctx.strokeStyle = `rgba(72, 184, 201, ${markerAlpha.toFixed(2)})`;
            ctx.lineWidth = 3;
            ctx.strokeRect(
              vDest.x * SCALED_TILE + 12,
              vDest.y * SCALED_TILE + 12,
              SCALED_TILE - 24,
              SCALED_TILE - 24
            );
          }

          // F. Soft ambient occlusion contact under standing furniture (view-space transformed)
          const standingItems = curRoom.items
            .filter((i) => i.solid && !isWallItem(i))
            .map((i) => canonToViewItem(i, curRoom, rot))
            .filter((i): i is FurnitureItem => i !== null);

          ctx.save();
          ctx.fillStyle = 'rgba(18, 22, 42, 0.12)';
          for (const item of standingItems) {
            if (
              item.type === 'desk_lamp' ||
              item.type === 'lamp' ||
              item.type === 'poang_chair'
            ) {
              continue;
            }
            const ix = item.x * SCALED_TILE + 4;
            const iy = (item.y + item.height) * SCALED_TILE - 8;
            const iw = item.width * SCALED_TILE - 8;
            ctx.fillRect(ix, iy, iw, 10);
          }
          ctx.restore();

          // G. Y-depth sorted standing furniture + taller 32x44 DS character sprite (view-space!)
          const charCanonX = p.moving
            ? p.fromX + (p.targetX - p.fromX) * p.moveProgress
            : p.tileX;
          const charCanonY = p.moving
            ? p.fromY + (p.targetY - p.fromY) * p.moveProgress
            : p.tileY;
          const vChar = canonToViewTile(charCanonX, charCanonY, curRoom, rot);
          const renderCharX = vChar.x * SCALED_TILE;
          const renderCharY = vChar.y * SCALED_TILE;
          const visualFacing = canonDirToViewDir(p.facing, rot);

          type RenderEntry =
            | { kind: 'item'; sortY: number; item: FurnitureItem }
            | { kind: 'player'; sortY: number };

          const drawList: RenderEntry[] = standingItems.map((item) => ({
            kind: 'item',
            sortY: (item.y + item.height) * SCALED_TILE,
            item,
          }));
          drawList.push({
            kind: 'player',
            sortY: renderCharY + SCALED_TILE,
          });
          drawList.sort((a, b) => a.sortY - b.sortY);

          for (const entry of drawList) {
            if (entry.kind === 'player') {
              renderCharacterSprite(
                ctx,
                curAppearance,
                visualFacing,
                p.walkFrame,
                renderCharX,
                renderCharY,
                INTERNAL_SCALE
              );
            } else {
              renderFurnitureItem(
                ctx,
                entry.item,
                curAmbient,
                resolvedTime,
                frameCount,
                SCALED_TILE,
                rot
              );
            }
          }

          // H. Animated Micro-Details: Rising pixel steam wisps from coffee mug on Gilman Standing Desk (all 4 rotations!)
          const viewPcs = standingItems.filter((i) => i.type === 'desk_pc');
          ctx.save();
          for (const pc of viewPcs) {
            let mugX = pc.x * SCALED_TILE + 85 * INTERNAL_SCALE;
            let mugY = pc.y * SCALED_TILE - 4 * INTERNAL_SCALE;
            if (rot === 1) {
              mugX = pc.x * SCALED_TILE + 16 * INTERNAL_SCALE;
              mugY = pc.y * SCALED_TILE + 79 * INTERNAL_SCALE;
            } else if (rot === 2) {
              mugX = pc.x * SCALED_TILE + 11 * INTERNAL_SCALE;
              mugY = pc.y * SCALED_TILE - 4 * INTERNAL_SCALE;
            } else if (rot === 3) {
              mugX = pc.x * SCALED_TILE + 16 * INTERNAL_SCALE;
              mugY = pc.y * SCALED_TILE + 7 * INTERNAL_SCALE;
            }
            for (let s = 0; s < 3; s++) {
              const cycle = ((frameCount * 0.65 + s * 22) % 66) / 66;
              const wy = mugY - cycle * 26;
              const wx = mugX + Math.sin(cycle * Math.PI * 2.2 + s) * 5;
              const alpha = Math.sin(cycle * Math.PI) * 0.45;
              ctx.fillStyle = `rgba(255, 250, 240, ${alpha.toFixed(3)})`;
              ctx.fillRect(Math.round(wx), Math.round(wy), 4, 4);
              ctx.fillRect(Math.round(wx + 2), Math.round(wy - 3), 2, 2);
            }
          }
          // Subtle steady rising steam wisps inside the Bathroom glass shower!
          if (isBathroom) {
            const viewShowers = standingItems.filter((i) => i.type === 'shower_tub');
            for (const sh of viewShowers) {
              const baseX = sh.x * SCALED_TILE + 30 * INTERNAL_SCALE;
              const baseY = sh.y * SCALED_TILE + 24 * INTERNAL_SCALE;
              for (let s = 0; s < 4; s++) {
                const cycle = ((frameCount * 0.45 + s * 20) % 80) / 80;
                const wy = baseY - cycle * 34;
                const wx = baseX + (s - 1.5) * 14 + Math.sin(cycle * Math.PI * 2 + s) * 6;
                const alpha = Math.sin(cycle * Math.PI) * 0.34;
                ctx.fillStyle = `rgba(240, 250, 255, ${alpha.toFixed(3)})`;
                ctx.fillRect(Math.round(wx), Math.round(wy), 5, 4);
                ctx.fillRect(Math.round(wx + 2), Math.round(wy - 3), 3, 3);
              }
            }
          }
          ctx.restore();

          // I. Gen 4 DS Time-of-Day Ambient & Split-Tone Wash (Bedroom) / Bright Overhead Light (Bathroom)
          if (isBathroom) {
            // Keep the bathroom brightly & evenly lit with warm-white overhead lighting ("light on!")
            const overheadGrad = ctx.createRadialGradient(
              widthPx * 0.5,
              heightPx * 0.45,
              12,
              widthPx * 0.5,
              heightPx * 0.5,
              Math.max(widthPx, heightPx) * 0.72
            );
            overheadGrad.addColorStop(0, 'rgba(255, 253, 246, 0.08)');
            overheadGrad.addColorStop(1, 'rgba(242, 248, 255, 0.02)');
            ctx.fillStyle = overheadGrad;
            ctx.fillRect(0, 0, widthPx, heightPx);
          } else {
            ctx.fillStyle = lighting.tintColor;
            ctx.fillRect(0, 0, widthPx, heightPx);

            const splitGrad = ctx.createLinearGradient(0, 0, 0, heightPx);
            splitGrad.addColorStop(0, lighting.splitTopTint);
            splitGrad.addColorStop(1, lighting.splitBottomTint);
            ctx.fillStyle = splitGrad;
            ctx.fillRect(0, 0, widthPx, heightPx);

            if (isRain) {
              ctx.fillStyle = RAIN_ATMOSPHERE.tintOverlay;
              ctx.fillRect(0, 0, widthPx, heightPx);
            }
          }

          // J. Calm Steady Warm Tungsten Floor Lamp Halo & Soft Screen/Keypad/Workbench Glows
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';

          if (curAmbient.lampOn) {
            const viewLamps = standingItems.filter(
              (i) => i.type === 'desk_lamp' || i.type === 'lamp'
            );
            const strength = lighting.lampGlowStrength;
            for (const lamp of viewLamps) {
              const cx = (lamp.x + lamp.width / 2) * SCALED_TILE;
              const cy = (lamp.y - 0.38) * SCALED_TILE;

              const outerR = SCALED_TILE * 3.6;
              const outerGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, outerR);
              outerGrad.addColorStop(0, `rgba(255, 236, 160, ${(0.46 * strength).toFixed(3)})`);
              outerGrad.addColorStop(0.35, `rgba(255, 198, 102, ${(0.24 * strength).toFixed(3)})`);
              outerGrad.addColorStop(0.7, `rgba(255, 156, 68, ${(0.09 * strength).toFixed(3)})`);
              outerGrad.addColorStop(1, 'rgba(255, 140, 48, 0)');
              ctx.fillStyle = outerGrad;
              ctx.fillRect(cx - outerR, cy - outerR, outerR * 2, outerR * 2);

              const coreR = SCALED_TILE * 1.15;
              const coreGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, coreR);
              coreGrad.addColorStop(0, `rgba(255, 250, 214, ${(0.5 * strength).toFixed(3)})`);
              coreGrad.addColorStop(1, 'rgba(255, 214, 128, 0)');
              ctx.fillStyle = coreGrad;
              ctx.fillRect(cx - coreR, cy - coreR, coreR * 2, coreR * 2);

              const floorY = (lamp.y + 0.65) * SCALED_TILE;
              const floorR = SCALED_TILE * 1.55;
              const floorGrad = ctx.createRadialGradient(cx, floorY, 4, cx, floorY, floorR);
              floorGrad.addColorStop(0, `rgba(255, 216, 130, ${(0.18 * strength).toFixed(3)})`);
              floorGrad.addColorStop(1, 'rgba(255, 180, 90, 0)');
              ctx.fillStyle = floorGrad;
              ctx.fillRect(cx - floorR, floorY - floorR, floorR * 2, floorR * 2);
            }
          }

          // Steady cyan-teal dual-monitor & height keypad LED glow (rotation-aware, calm & steady!)
          for (const pc of viewPcs) {
            const screenStrength = lighting.screenGlowStrength;
            if (rot === 0) {
              // Dual silver-chin monitors centered at x = 36 and x = 60, y_sprite = 14 -> -10px
              const dualRadius = SCALED_TILE * 1.65;
              for (const mx of [36, 60]) {
                const cx = pc.x * SCALED_TILE + mx * INTERNAL_SCALE;
                const cy = pc.y * SCALED_TILE - 10 * INTERNAL_SCALE;
                const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, dualRadius);
                grad.addColorStop(0, `rgba(116, 224, 232, ${(0.3 * screenStrength).toFixed(3)})`);
                grad.addColorStop(0.5, `rgba(74, 172, 214, ${(0.1 * screenStrength).toFixed(3)})`);
                grad.addColorStop(1, 'rgba(74, 172, 214, 0)');
                ctx.fillStyle = grad;
                ctx.fillRect(cx - dualRadius, cy - dualRadius, dualRadius * 2, dualRadius * 2);
              }

              // Subtle steady micro-glow on front-right digital height-adjustment keypad
              const kx = pc.x * SCALED_TILE + 81 * INTERNAL_SCALE;
              const ky = pc.y * SCALED_TILE + 14 * INTERNAL_SCALE;
              const kR = SCALED_TILE * 0.42;
              const kGrad = ctx.createRadialGradient(kx, ky, 1, kx, ky, kR);
              kGrad.addColorStop(0, `rgba(118, 240, 255, ${(0.28 * screenStrength).toFixed(3)})`);
              kGrad.addColorStop(1, 'rgba(90, 200, 240, 0)');
              ctx.fillStyle = kGrad;
              ctx.fillRect(kx - kR, ky - kR, kR * 2, kR * 2);
            } else {
              let cx = pc.x * SCALED_TILE + 48 * INTERNAL_SCALE;
              let cy = pc.y * SCALED_TILE - 9 * INTERNAL_SCALE;
              let radius = SCALED_TILE * 1.8;
              let glowMult = 0.85;

              if (rot === 1) {
                cx = pc.x * SCALED_TILE + 18 * INTERNAL_SCALE;
                cy = pc.y * SCALED_TILE + 46 * INTERNAL_SCALE;
              } else if (rot === 2) {
                cx = pc.x * SCALED_TILE + 48 * INTERNAL_SCALE;
                cy = pc.y * SCALED_TILE - 9 * INTERNAL_SCALE;
                radius = SCALED_TILE * 1.6;
                glowMult = 0.5;
              } else if (rot === 3) {
                cx = pc.x * SCALED_TILE + 14 * INTERNAL_SCALE;
                cy = pc.y * SCALED_TILE + 46 * INTERNAL_SCALE;
              }

              const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
              grad.addColorStop(0, `rgba(116, 224, 232, ${(0.32 * screenStrength * glowMult).toFixed(3)})`);
              grad.addColorStop(0.5, `rgba(74, 172, 214, ${(0.1 * screenStrength * glowMult).toFixed(3)})`);
              grad.addColorStop(1, 'rgba(74, 172, 214, 0)');
              ctx.fillStyle = grad;
              ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
            }
          }

          // Calm, mostly steady soft glow on Raspberry Pi workbench & mini oscilloscope
          const viewBenches = standingItems.filter(
            (i) => i.type === 'workbench' || i.type === 'pi_workbench'
          );
          const benchGlow = 0.65 + 0.06 * Math.sin(frameCount * 0.02);
          for (const bench of viewBenches) {
            const ledStrength = (0.3 + lighting.screenGlowStrength * 0.65) * benchGlow;
            const ox = (bench.x + bench.width * 0.65) * SCALED_TILE;
            const oy = (bench.y + bench.height * 0.3) * SCALED_TILE;
            const oR = SCALED_TILE * 1.15;
            const oGrad = ctx.createRadialGradient(ox, oy, 2, ox, oy, oR);
            oGrad.addColorStop(0, `rgba(104, 248, 206, ${(0.36 * ledStrength).toFixed(3)})`);
            oGrad.addColorStop(1, 'rgba(64, 200, 168, 0)');
            ctx.fillStyle = oGrad;
            ctx.fillRect(ox - oR, oy - oR, oR * 2, oR * 2);
          }

          // Calm steady warm-white backlit vanity rim halo along bottom wall in Owen's Bathroom (zero flashing!)
          if (isBathroom) {
            const viewVanities = standingItems.filter((i) => i.type === 'vanity_sink');
            for (const vanity of viewVanities) {
              const vx = (vanity.x + vanity.width * 0.5) * SCALED_TILE;
              const vy = (vanity.y + 0.72) * SCALED_TILE;
              const vR = SCALED_TILE * 1.75;
              const vGrad = ctx.createRadialGradient(vx, vy, 6, vx, vy, vR);
              vGrad.addColorStop(0, 'rgba(248, 252, 255, 0.30)');
              vGrad.addColorStop(0.55, 'rgba(218, 238, 252, 0.11)');
              vGrad.addColorStop(1, 'rgba(196, 226, 248, 0)');
              ctx.fillStyle = vGrad;
              ctx.fillRect(vx - vR, vy - vR, vR * 2, vR * 2);
            }
          }
          ctx.restore();

          // K. Animated Atmosphere Particles (Bedroom only — outdoor rain/sunbeams/stardust)
          if (!isBathroom) {
            const particles = particlesRef.current;
            for (const pt of particles) {
              if (isRain) {
                pt.x -= 1.85;
                pt.y += 5.1;
                if (pt.y > heightPx) {
                  pt.y = -10;
                  pt.x = (pt.x + widthPx * 1.37) % widthPx;
                }
                if (pt.x < 0) pt.x += widthPx;
                ctx.fillStyle = `rgba(190, 222, 248, ${(pt.alpha * 0.44).toFixed(2)})`;
                ctx.fillRect(Math.round(pt.x), Math.round(pt.y), 2, 11);
              } else if (curAmbient.weather === 'clear_night' || effectiveTime === 'night') {
                pt.x += Math.sin(frameCount * 0.012 + pt.phase) * 0.14;
                pt.y -= 0.09;
                if (pt.y < 0) pt.y = heightPx;
                const softGlow = 0.68 + 0.16 * Math.sin(frameCount * 0.012 + pt.phase);
                ctx.fillStyle = `rgba(255, 244, 186, ${(pt.alpha * softGlow * 0.56).toFixed(2)})`;
                ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
              } else {
                // Floating golden dust motes — soft gentle opacity, warmer inside window sunbeams
                pt.x += Math.sin(frameCount * 0.012 + pt.phase) * 0.2 + 0.06;
                pt.y += Math.cos(frameCount * 0.01 + pt.phase) * 0.12 - 0.04;
                if (pt.x > widthPx) pt.x = 0;
                if (pt.y < 0) pt.y = heightPx;
                if (pt.y > heightPx) pt.y = 0;

                const inBeam = sunbeamBoxes.some(
                  (b) => pt.x >= b.minX && pt.x <= b.maxX && pt.y >= b.minY && pt.y <= b.maxY
                );
                const softOpacity = 0.68 + 0.14 * Math.sin(frameCount * 0.01 + pt.phase);
                const boost = inBeam ? 1.25 : 0.72;
                const alpha = Math.min(0.82, pt.alpha * softOpacity * boost);
                ctx.fillStyle = inBeam
                  ? `rgba(255, 246, 194, ${alpha.toFixed(2)})`
                  : `rgba(255, 230, 178, ${(alpha * 0.76).toFixed(2)})`;
                ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
              }
            }
          }

          // L. Gentle Gen 4 DS Evening/Night Atmospheric Edge Vignette (Bedroom only — keep Bathroom brightly lit!)
          if (!isBathroom && lighting.vignetteAlpha > 0.02) {
            ctx.save();
            const vigGrad = ctx.createRadialGradient(
              widthPx * 0.5,
              heightPx * 0.48,
              Math.min(widthPx, heightPx) * 0.34,
              widthPx * 0.5,
              heightPx * 0.5,
              Math.max(widthPx, heightPx) * 0.72
            );
            vigGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
            vigGrad.addColorStop(1, lighting.vignetteColor);
            ctx.globalAlpha = lighting.vignetteAlpha;
            ctx.fillStyle = vigGrad;
            ctx.fillRect(0, 0, widthPx, heightPx);
            ctx.restore();
          }

          // L2. Soft Warm Bedroom Doorway Threshold Glow in Bathroom (light stays ON — zero dark fog shroud or vignette!)
          if (isBathroom) {
            ctx.save();
            const doorGlow = ctx.createRadialGradient(
              widthPx - 6,
              5.5 * SCALED_TILE,
              4,
              widthPx - 6,
              5.5 * SCALED_TILE,
              SCALED_TILE * 1.15
            );
            doorGlow.addColorStop(0, 'rgba(255, 226, 158, 0.24)');
            doorGlow.addColorStop(1, 'rgba(255, 214, 130, 0)');
            ctx.fillStyle = doorGlow;
            ctx.fillRect(
              widthPx - SCALED_TILE * 1.3,
              4.3 * SCALED_TILE,
              SCALED_TILE * 1.3,
              SCALED_TILE * 2.2
            );
            ctx.restore();
          }

          // M. Gen 4 DS-Style Interactive Prompt Bubble above Targeted Station / Bathroom Fixture
          const nearStation = targetedStationRef.current;
          if (!isEditing && !tr.active && nearStation && isInteractiveItem(nearStation, curRoomId)) {
            const vStation = canonToViewItem(nearStation, curRoom, rot);
            let sx: number;
            let sy: number;
            let sw: number;
            let sh: number;

            if (vStation) {
              const wallShift =
                rot === 0 && isWallItem(vStation) && vStation.y === 1 ? -WALL_ITEM_Y_SHIFT : 0;
              sx = vStation.x * SCALED_TILE;
              sy = vStation.y * SCALED_TILE + wallShift;
              sw = vStation.width * SCALED_TILE;
              sh = vStation.height * SCALED_TILE;

              // Calm, steady cyan-gold highlight frame around targeted station
              const highlightAlpha = 0.68 + 0.08 * Math.sin(frameCount * 0.03);
              ctx.strokeStyle = `rgba(104, 212, 224, ${highlightAlpha.toFixed(2)})`;
              ctx.lineWidth = 3;
              ctx.strokeRect(sx + 2, sy + 2, sw - 4, sh - 4);
              ctx.strokeStyle = `rgba(244, 206, 102, ${(highlightAlpha * 0.85).toFixed(2)})`;
              ctx.lineWidth = 2;
              ctx.strokeRect(sx + 5, sy + 5, sw - 10, sh - 10);
            } else {
              // North-wall station while rotated away: anchor prompt cleanly above Owen!
              sx = renderCharX;
              sy = renderCharY - 12;
              sw = SCALED_TILE;
              sh = SCALED_TILE;
            }

            // Sleek Platinum/HGSS slate-and-pearl rounded pixel bubble with gentle bobbing arrow
            const stationMeta = nearStation.stationId ? STATION_META[nearStation.stationId] : null;
            const bathMeta = !stationMeta ? getBathroomInteraction(nearStation.type) : null;
            const keyText = 'E / SPACE';
            const titleText =
              nearStation.label || stationMeta?.shortLabel || bathMeta?.shortLabel || 'Inspect';
            ctx.font = 'bold 11px "Press Start 2P", monospace';
            const keyW = Math.ceil(ctx.measureText(keyText).width) + 14;
            ctx.font = 'bold 12px "Press Start 2P", monospace';
            const titleW = Math.ceil(ctx.measureText(titleText).width);

            const badgeW = keyW + titleW + 32;
            const badgeH = 38;
            const bobY = Math.round(Math.sin(frameCount * 0.05) * 2.5);
            let badgeX = Math.round(sx + sw / 2 - badgeW / 2);
            badgeX = Math.max(10, Math.min(widthPx - badgeW - 10, badgeX));
            const placeBelow = sy - badgeH - 18 < 8;
            const rawBadgeY = placeBelow ? sy + sh + 12 + bobY : sy - badgeH - 16 + bobY;
            const badgeY = Math.max(8, Math.min(heightPx - badgeH - 10, rawBadgeY));

            // Soft DS drop shadow
            ctx.fillStyle = 'rgba(14, 20, 36, 0.38)';
            ctx.fillRect(badgeX + 4, badgeY + 5, badgeW, badgeH);

            // Outer deep navy rounded-pixel frame
            ctx.fillStyle = DS_UI.navyBorder;
            ctx.fillRect(badgeX + 2, badgeY, badgeW - 4, badgeH);
            ctx.fillRect(badgeX, badgeY + 2, badgeW, badgeH - 4);

            // Beveled inner pearl-silver metallic rim
            ctx.fillStyle = DS_UI.bevelLight;
            ctx.fillRect(badgeX + 3, badgeY + 3, badgeW - 6, badgeH - 6);
            ctx.fillStyle = DS_UI.bevelShadow;
            ctx.fillRect(badgeX + 3, badgeY + badgeH - 5, badgeW - 6, 2);
            ctx.fillRect(badgeX + badgeW - 5, badgeY + 3, 2, badgeH - 6);

            // Pearl-white interior gradient
            const bubbleGrad = ctx.createLinearGradient(0, badgeY + 5, 0, badgeY + badgeH - 5);
            bubbleGrad.addColorStop(0, DS_UI.pearlTop);
            bubbleGrad.addColorStop(1, DS_UI.pearlBottom);
            ctx.fillStyle = bubbleGrad;
            ctx.fillRect(badgeX + 5, badgeY + 5, badgeW - 10, badgeH - 10);

            // Sleek slate-indigo keycap pill inside bubble
            const pillX = badgeX + 10;
            const pillY = badgeY + 9;
            const pillH = 20;
            ctx.fillStyle = DS_UI.headerTop;
            ctx.fillRect(pillX, pillY, keyW, pillH);
            ctx.fillStyle = DS_UI.cyanAccent;
            ctx.fillRect(pillX, pillY + pillH - 2, keyW, 2);

            ctx.font = 'bold 10px "Press Start 2P", monospace';
            ctx.fillStyle = '#ffffff';
            ctx.textBaseline = 'middle';
            ctx.fillText(keyText, pillX + 7, pillY + pillH / 2);

            ctx.font = 'bold 12px "Press Start 2P", monospace';
            ctx.fillStyle = DS_UI.ink;
            ctx.fillText(titleText, pillX + keyW + 10, badgeY + badgeH / 2 + 1);

            // Tiny bobbing Gen 4 DS cyan/gold pointer arrow
            const arrowCx = Math.max(
              badgeX + 14,
              Math.min(badgeX + badgeW - 14, Math.round(sx + sw / 2))
            );
            const arrowTipY = placeBelow ? badgeY - 7 : badgeY + badgeH + 7;
            const dirSign = placeBelow ? -1 : 1;
            ctx.fillStyle = DS_UI.navyBorder;
            ctx.beginPath();
            ctx.moveTo(arrowCx - 8, arrowTipY - dirSign * 7);
            ctx.lineTo(arrowCx + 8, arrowTipY - dirSign * 7);
            ctx.lineTo(arrowCx, arrowTipY + dirSign * 2);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = DS_UI.cyanAccent;
            ctx.beginPath();
            ctx.moveTo(arrowCx - 5, arrowTipY - dirSign * 6);
            ctx.lineTo(arrowCx + 5, arrowTipY - dirSign * 6);
            ctx.lineTo(arrowCx, arrowTipY);
            ctx.closePath();
            ctx.fill();
          }

          // N. Room Layout Editor Grid, Selection & Placement Preview (32x32 accurate)
          if (isEditing) {
            // Subtle wall zone indicator (rows 0..1)
            ctx.fillStyle = 'rgba(98, 174, 232, 0.09)';
            ctx.fillRect(0, 0, widthPx, 2 * SCALED_TILE);

            // Crisp tile grid
            ctx.strokeStyle = 'rgba(240, 246, 255, 0.24)';
            ctx.lineWidth = 1;
            for (let gx = 0; gx <= curRoom.width; gx++) {
              ctx.beginPath();
              ctx.moveTo(gx * SCALED_TILE + 0.5, 0);
              ctx.lineTo(gx * SCALED_TILE + 0.5, heightPx);
              ctx.stroke();
            }
            for (let gy = 0; gy <= curRoom.height; gy++) {
              ctx.beginPath();
              ctx.moveTo(0, gy * SCALED_TILE + 0.5);
              ctx.lineTo(widthPx, gy * SCALED_TILE + 0.5);
              ctx.stroke();
            }

            // Highlight selected item
            if (selectedItemIdRef.current) {
              const sel = curRoom.items.find((i) => i.id === selectedItemIdRef.current);
              if (sel) {
                const selWallShift = getWallItemShiftY(sel);
                ctx.strokeStyle = DS_UI.goldAccent;
                ctx.lineWidth = 4;
                ctx.strokeRect(
                  sel.x * SCALED_TILE + 2,
                  sel.y * SCALED_TILE + selWallShift + 2,
                  sel.width * SCALED_TILE - 4,
                  sel.height * SCALED_TILE - 4
                );
              }
            }

            // Placement / Move hover ghost preview
            const ht = hoverTileRef.current;
            if (ht) {
              let previewSpec:
                | { x: number; y: number; width: number; height: number; type: string; solid: boolean }
                | null = null;
              let ignoreId: string | undefined;

              if (editorToolRef.current === 'place') {
                const entry = getCatalogEntry(placeCatalogTypeRef.current);
                if (entry) {
                  previewSpec = {
                    x: ht.x,
                    y: ht.y,
                    width: entry.width,
                    height: entry.height,
                    type: entry.type,
                    solid: entry.solid,
                  };
                }
              } else if (editorToolRef.current === 'move' && selectedItemIdRef.current) {
                const sel = curRoom.items.find((i) => i.id === selectedItemIdRef.current);
                if (sel) {
                  ignoreId = sel.id;
                  previewSpec = {
                    x: ht.x,
                    y: ht.y,
                    width: sel.width,
                    height: sel.height,
                    type: sel.type,
                    solid: sel.solid,
                  };
                }
              }

              if (previewSpec) {
                const valid = canPlaceItem(curRoom, previewSpec, ignoreId);
                const previewWallShift = getWallItemShiftY(previewSpec);
                ctx.save();
                ctx.globalAlpha = 0.74;
                renderFurnitureItem(
                  ctx,
                  {
                    id: 'preview',
                    ...previewSpec,
                  },
                  curAmbient,
                  resolvedTime,
                  frameCount,
                  SCALED_TILE
                );
                ctx.restore();
                ctx.fillStyle = valid
                  ? 'rgba(72, 198, 134, 0.25)'
                  : 'rgba(224, 86, 78, 0.34)';
                ctx.fillRect(
                  previewSpec.x * SCALED_TILE,
                  previewSpec.y * SCALED_TILE + previewWallShift,
                  previewSpec.width * SCALED_TILE,
                  previewSpec.height * SCALED_TILE
                );
                ctx.strokeStyle = valid ? '#48c686' : '#e0564e';
                ctx.lineWidth = 3;
                ctx.strokeRect(
                  previewSpec.x * SCALED_TILE + 2,
                  previewSpec.y * SCALED_TILE + previewWallShift + 2,
                  previewSpec.width * SCALED_TILE - 4,
                  previewSpec.height * SCALED_TILE - 4
                );
              }
            }
          }
          // O. Smooth Cozy Dungeon Iris / Shadow Transition Overlay (~340ms, zero flashing!)
          if (tr.active) {
            const midpoint = tr.duration * 0.48;
            const rawPhase =
              tr.elapsed < midpoint
                ? tr.elapsed / midpoint
                : Math.max(0, 1 - (tr.elapsed - midpoint) / (tr.duration - midpoint));
            const phase = smoothstep(rawPhase);
            const maxR = Math.hypot(widthPx, heightPx);
            const irisCx = renderCharX + SCALED_TILE * 0.5;
            const irisCy = renderCharY + SCALED_TILE * 0.4;
            const holeR = Math.max(0, maxR * (1 - phase * 0.92));

            ctx.save();
            const irisGrad = ctx.createRadialGradient(
              irisCx,
              irisCy,
              holeR * 0.45,
              irisCx,
              irisCy,
              Math.max(12, holeR)
            );
            irisGrad.addColorStop(0, `rgba(10, 14, 24, ${(phase * 0.92).toFixed(3)})`);
            irisGrad.addColorStop(1, `rgba(10, 14, 24, ${Math.min(1, phase * 1.15).toFixed(3)})`);
            ctx.fillStyle = irisGrad;
            ctx.fillRect(0, 0, widthPx, heightPx);
            ctx.restore();
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [triggerStationInteract, startRoomTransition]);

  // Editor helpers
  const selectedItem = useMemo(
    () => draftRoom.items.find((i) => i.id === selectedItemId) ?? null,
    [draftRoom.items, selectedItemId]
  );

  const placedStationIds = useMemo(() => {
    const s = new Set<StationId>();
    for (const it of draftRoom.items) {
      if (it.stationId) s.add(it.stationId);
    }
    return s;
  }, [draftRoom.items]);

  const handleDeleteSelected = () => {
    if (!selectedItemId) return;
    playCancel();
    setDraftRoom((prev) => ({
      ...prev,
      items: prev.items.filter((i) => i.id !== selectedItemId),
    }));
    setSelectedItemId(null);
    setEditorTool('select');
  };

  const handleResetDefault = () => {
    playBlip();
    setDraftRoom(cloneDefaultRoomLayout());
    setSelectedItemId(null);
    setEditorTool('select');
  };

  const handleSaveEditor = () => {
    playSuccess();
    onSaveRoom(cloneRoom(draftRoom));
  };

  // Touch D-Pad helpers
  const startTouchDir = (dir: Direction) => {
    unlockAudio();
    playerRef.current.pathQueue = [];
    playerRef.current.pendingStation = null;
    if (!pressedDirsRef.current.includes(dir)) {
      pressedDirsRef.current.push(dir);
    }
  };

  const stopTouchDir = (dir: Direction) => {
    pressedDirsRef.current = pressedDirsRef.current.filter((d) => d !== dir);
  };

  const floorThemeEntries = Object.values(FLOOR_THEMES);
  const wallThemeEntries = Object.values(WALL_THEMES);

  // Compute crisp full-screen fitted dimensions for the framed room canvas (rotation-aware!)
  const activeViewDims = getViewDimensions(activeLayout, activeRotation);
  const roomAspect = activeViewDims.width / Math.max(1, activeViewDims.height);
  const framePaddingPx = 22; // 8px padding * 2 + 3px border * 2
  const fittedCanvasStyle = useMemo<React.CSSProperties>(() => {
    if (stageBounds.width > 40 && stageBounds.height > 40) {
      const availW = Math.max(200, stageBounds.width - framePaddingPx);
      const availH = Math.max(160, stageBounds.height - framePaddingPx);
      let cw = availW;
      let ch = cw / roomAspect;
      if (ch > availH) {
        ch = availH;
        cw = ch * roomAspect;
      }
      return {
        width: `${Math.floor(cw)}px`,
        height: `${Math.floor(ch)}px`,
      };
    }
    return {
      width: '100%',
      height: 'auto',
      aspectRatio: `${activeViewDims.width} / ${activeViewDims.height}`,
    };
  }, [
    stageBounds.width,
    stageBounds.height,
    roomAspect,
    activeViewDims.width,
    activeViewDims.height,
  ]);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        height: '100%',
        minHeight: 0,
        gap: editorMode ? '10px' : '0px',
        padding: editorMode ? '6px 10px 10px' : '4px 8px 6px',
        position: 'relative',
      }}
    >
      {/* Main Playable / Editable Room Viewport (Fills Entire Stage Crisply at Any Aspect Ratio) */}
      <div
        ref={stageRef}
        style={{
          position: 'relative',
          flex: '1 1 0%',
          minHeight: 0,
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            position: 'relative',
            padding: '8px',
            background: 'linear-gradient(180deg, #2d3e59 0%, #1c273b 100%)',
            border: `3px solid ${DS_UI.navyBorder}`,
            boxShadow:
              'inset 0 2px 0 rgba(231, 240, 250, 0.25), inset 0 -2px 0 rgba(12, 18, 30, 0.55), 0 12px 28px rgba(10, 15, 28, 0.48)',
            borderRadius: '10px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            maxWidth: '100%',
            maxHeight: '100%',
          }}
        >
          <canvas
            ref={canvasRef}
            className="pixelated"
            onClick={handleCanvasClick}
            onMouseMove={handleCanvasMouseMove}
            onMouseLeave={() => setHoverTile(null)}
            style={{
              display: 'block',
              ...fittedCanvasStyle,
              cursor: editorMode
                ? editorTool === 'place' || editorTool === 'move'
                  ? 'crosshair'
                  : 'pointer'
                : 'pointer',
              borderRadius: '5px',
              background: '#161d2e',
              userSelect: 'none',
              opacity: turnPulse ? 0.92 : 1,
              transition: 'opacity 140ms ease',
            }}
          />

          {/* Sleek Gen 4 DS Compass (Bedroom) OR Bathroom Badge + Return Button (Bathroom) */}
          {!editorMode ? (
            effectiveRoomId === 'bathroom' ? (
              <div
                style={{
                  position: 'absolute',
                  left: '16px',
                  top: '16px',
                  zIndex: 8,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <span
                  className="gba-badge"
                  style={{
                    pointerEvents: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: 'linear-gradient(180deg, rgba(246, 251, 255, 0.94) 0%, rgba(230, 240, 250, 0.94) 100%)',
                    borderColor: DS_UI.navyBorder,
                    color: DS_UI.ink,
                    fontSize: '9px',
                    padding: '5px 9px',
                    boxShadow: 'inset 0 1px 0 #ffffff, 0 3px 8px rgba(15, 22, 38, 0.38)',
                  }}
                >
                  <span aria-hidden="true">🛁</span>
                  <span>Bathroom</span>
                </span>
                <button
                  type="button"
                  onClick={() => startRoomTransition('bedroom')}
                  className="gba-badge"
                  title="Return to Bedroom"
                  style={{
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    background: 'linear-gradient(180deg, #48b8c9 0%, #318ea0 100%)',
                    borderColor: DS_UI.navyBorder,
                    color: '#ffffff',
                    fontSize: '9px',
                    padding: '5px 10px',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.4), 0 3px 8px rgba(15, 22, 38, 0.42)',
                  }}
                >
                  <span>← Bedroom</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={rotateRoomView}
                className="gba-badge"
                title={`Rotate Room (R) — Viewing ${ROTATION_LABELS[activeRotation]}`}
                style={{
                  position: 'absolute',
                  left: '16px',
                  top: '16px',
                  zIndex: 8,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'linear-gradient(180deg, rgba(250, 253, 255, 0.94) 0%, rgba(235, 241, 248, 0.94) 100%)',
                  borderColor: DS_UI.navyBorder,
                  color: DS_UI.ink,
                  fontSize: '9px',
                  padding: '5px 9px',
                  boxShadow: 'inset 0 1px 0 #ffffff, 0 3px 8px rgba(15, 22, 38, 0.38)',
                }}
              >
                <span aria-hidden="true">🧭</span>
                <span>{ROTATION_SHORT[activeRotation]}</span>
                <span style={{ color: DS_UI.inkMuted }}>·</span>
                <span style={{ color: '#2b7c8f' }}>[R]</span>
              </button>
            )
          ) : (
            <span
              className="gba-badge"
              style={{
                position: 'absolute',
                left: '16px',
                top: '16px',
                zIndex: 8,
                pointerEvents: 'none',
                background: 'rgba(248, 251, 255, 0.9)',
                borderColor: DS_UI.navyBorder,
                color: DS_UI.inkMuted,
                fontSize: '8.5px',
              }}
            >
              🧭 North View (Edit)
            </span>
          )}

          {/* Subtle bottom-left DS movement hint pill in Play Mode */}
          {!editorMode && (
            <div
              style={{
                position: 'absolute',
                left: '16px',
                bottom: '16px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                flexWrap: 'wrap',
                pointerEvents: 'none',
              }}
            >
              <span
                className="gba-badge"
                style={{
                  background: 'rgba(248, 251, 255, 0.92)',
                  borderColor: DS_UI.navyBorder,
                  color: DS_UI.ink,
                  fontSize: '9px',
                  boxShadow: 'inset 0 1px 0 #ffffff, 0 3px 8px rgba(15, 22, 38, 0.36)',
                }}
              >
                {effectiveRoomId === 'bathroom'
                  ? 'WASD / Click · Click Fixtures to Inspect'
                  : 'WASD / Click · [R] Rotate View'}
              </span>
              {targetedStation && isInteractiveItem(targetedStation, effectiveRoomId) && (
                <button
                  type="button"
                  onClick={() => triggerStationInteract(targetedStation)}
                  className="gba-badge"
                  style={{
                    pointerEvents: 'auto',
                    cursor: 'pointer',
                    background: 'linear-gradient(180deg, #48b8c9 0%, #318ea0 100%)',
                    borderColor: DS_UI.navyBorder,
                    color: '#ffffff',
                    fontSize: '9px',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.4), 0 3px 8px rgba(15, 22, 38, 0.42)',
                  }}
                >
                  [E] {targetedStation.stationId ? 'Open' : 'Inspect'}{' '}
                  {targetedStation.label ||
                    (targetedStation.stationId
                      ? STATION_META[targetedStation.stationId].shortLabel
                      : getBathroomInteraction(targetedStation.type)?.shortLabel || 'Item')}
                </button>
              )}
            </div>
          )}

          {/* Optional Touch D-Pad toggle in bottom-right */}
          {!editorMode && (
            <button
              type="button"
              onClick={() => {
                playBlip();
                setShowTouchPad((v) => !v);
              }}
              className="gba-badge"
              title="Toggle on-screen DS D-Pad"
              style={{
                position: 'absolute',
                right: '16px',
                bottom: '16px',
                cursor: 'pointer',
                background: showTouchPad
                  ? 'linear-gradient(180deg, #3b5882 0%, #263a59 100%)'
                  : 'rgba(248, 251, 255, 0.92)',
                borderColor: DS_UI.navyBorder,
                color: showTouchPad ? '#ffffff' : DS_UI.ink,
                fontSize: '9px',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45), 0 3px 8px rgba(15, 22, 38, 0.36)',
              }}
            >
              {showTouchPad ? 'Hide D-Pad' : 'D-Pad'}
            </button>
          )}

          {/* Gen 4 DS Platinum/HGSS Double-Beveled Flavor Dialogue Toast */}
          {!editorMode && dialogueToast && (
            <div
              style={{
                position: 'absolute',
                left: '50%',
                bottom: '54px',
                transform: 'translateX(-50%)',
                width: 'min(92%, 540px)',
                padding: '11px 16px',
                zIndex: 10,
                pointerEvents: 'none',
                borderRadius: '8px',
                background: `linear-gradient(180deg, ${DS_UI.pearlTop} 0%, ${DS_UI.pearlBottom} 100%)`,
                border: `3px solid ${DS_UI.navyBorder}`,
                boxShadow: `inset 0 0 0 2px #ffffff, inset 0 0 0 4px ${DS_UI.bevelShadow}, 0 8px 20px rgba(12, 18, 34, 0.45)`,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  marginBottom: '4px',
                }}
              >
                <span
                  style={{
                    width: '9px',
                    height: '9px',
                    borderRadius: '2px',
                    background: dialogueToast.accent,
                    border: `1px solid ${DS_UI.navyBorder}`,
                    display: 'inline-block',
                  }}
                />
                <span className="font-pixel" style={{ fontSize: '10px', color: DS_UI.ink }}>
                  {dialogueToast.title}
                </span>
                <span
                  className="font-pixel"
                  style={{ fontSize: '8px', color: DS_UI.inkMuted, marginLeft: 'auto' }}
                >
                  {appearance.name} • {mood}
                </span>
              </div>
              <div
                className="font-retro"
                style={{ fontSize: '21px', lineHeight: 1.15, color: DS_UI.ink }}
              >
                {dialogueToast.text}
              </div>
            </div>
          )}

          {/* On-Screen DS Touch D-Pad + A Button Overlay */}
          {!editorMode && showTouchPad && (
            <div
              style={{
                position: 'absolute',
                left: '16px',
                right: '16px',
                bottom: '52px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-end',
                pointerEvents: 'none',
                zIndex: 12,
              }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, 38px)',
                  gridTemplateRows: 'repeat(3, 38px)',
                  gap: '3px',
                  pointerEvents: 'auto',
                }}
              >
                <div />
                <button
                  type="button"
                  aria-label="Walk Up"
                  onPointerDown={() => startTouchDir('up')}
                  onPointerUp={() => stopTouchDir('up')}
                  onPointerLeave={() => stopTouchDir('up')}
                  className="gba-card font-pixel"
                  style={{ cursor: 'pointer', fontSize: '12px' }}
                >
                  ▲
                </button>
                <div />
                <button
                  type="button"
                  aria-label="Walk Left"
                  onPointerDown={() => startTouchDir('left')}
                  onPointerUp={() => stopTouchDir('left')}
                  onPointerLeave={() => stopTouchDir('left')}
                  className="gba-card font-pixel"
                  style={{ cursor: 'pointer', fontSize: '12px' }}
                >
                  ◀
                </button>
                <div
                  style={{
                    background: DS_UI.headerBottom,
                    borderRadius: '4px',
                    opacity: 0.78,
                  }}
                />
                <button
                  type="button"
                  aria-label="Walk Right"
                  onPointerDown={() => startTouchDir('right')}
                  onPointerUp={() => stopTouchDir('right')}
                  onPointerLeave={() => stopTouchDir('right')}
                  className="gba-card font-pixel"
                  style={{ cursor: 'pointer', fontSize: '12px' }}
                >
                  ▶
                </button>
                <div />
                <button
                  type="button"
                  aria-label="Walk Down"
                  onPointerDown={() => startTouchDir('down')}
                  onPointerUp={() => stopTouchDir('down')}
                  onPointerLeave={() => stopTouchDir('down')}
                  className="gba-card font-pixel"
                  style={{ cursor: 'pointer', fontSize: '12px' }}
                >
                  ▼
                </button>
                <div />
              </div>

              <button
                type="button"
                aria-label="Interact"
                disabled={!targetedStation}
                onClick={() => {
                  if (targetedStation) triggerStationInteract(targetedStation);
                }}
                className="font-pixel"
                style={{
                  pointerEvents: 'auto',
                  width: '54px',
                  height: '54px',
                  borderRadius: '50%',
                  border: `3px solid ${DS_UI.navyBorder}`,
                  background: targetedStation
                    ? 'linear-gradient(180deg, #48b8c9 0%, #2d8799 100%)'
                    : '#8da1b9',
                  color: '#ffffff',
                  fontSize: '14px',
                  cursor: targetedStation ? 'pointer' : 'not-allowed',
                  boxShadow: 'inset 0 2px 0 rgba(255,255,255,0.4), 0 4px 10px rgba(15, 22, 38, 0.5)',
                }}
              >
                A
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Built-in Gen 4 DS Room Layout Editor Dock */}
      {editorMode && (
        <div
          style={{
            width: '100%',
            maxWidth: '920px',
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            borderRadius: '10px',
            background: `linear-gradient(180deg, ${DS_UI.pearlTop} 0%, ${DS_UI.pearlBottom} 100%)`,
            border: `3px solid ${DS_UI.navyBorder}`,
            boxShadow: `inset 0 0 0 2px #ffffff, inset 0 0 0 4px ${DS_UI.bevelShadow}, 0 8px 22px rgba(12, 18, 34, 0.35)`,
          }}
        >
          {/* Editor Header & Action Row */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="font-pixel" style={{ fontSize: '11px', color: DS_UI.ink }}>
                ROOM LAYOUT EDITOR
              </span>
              <button
                type="button"
                onClick={() => {
                  playBlip();
                  setEditorTool('select');
                }}
                className="gba-badge"
                style={{
                  cursor: 'pointer',
                  background: editorTool !== 'place' ? DS_UI.headerTop : '#e8eff7',
                  borderColor: DS_UI.navyBorder,
                  color: editorTool !== 'place' ? '#ffffff' : DS_UI.ink,
                }}
              >
                Select / Move
              </button>
              <button
                type="button"
                onClick={() => {
                  playBlip();
                  setEditorTool('place');
                }}
                className="gba-badge"
                style={{
                  cursor: 'pointer',
                  background: editorTool === 'place' ? DS_UI.headerTop : '#e8eff7',
                  borderColor: DS_UI.navyBorder,
                  color: editorTool === 'place' ? '#ffffff' : DS_UI.ink,
                }}
              >
                + Place Furniture
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleResetDefault}
                className="gba-badge"
                style={{ cursor: 'pointer', background: '#e8eff7', borderColor: DS_UI.navyBorder }}
              >
                Reset Default
              </button>
              <button
                type="button"
                onClick={() => {
                  playCancel();
                  onExitEditor();
                }}
                className="gba-badge"
                style={{ cursor: 'pointer', background: '#dfe6f0', borderColor: DS_UI.navyBorder }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEditor}
                className="gba-badge"
                style={{
                  cursor: 'pointer',
                  background: 'linear-gradient(180deg, #43a87a 0%, #2f8560 100%)',
                  borderColor: DS_UI.navyBorder,
                  color: '#ffffff',
                }}
              >
                Save Room
              </button>
            </div>
          </div>

          {/* Selected Item Controls (in Select / Move Mode) */}
          {editorTool !== 'place' && (
            <div
              className="gba-card"
              style={{
                padding: '8px 10px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                fontSize: '13px',
                background: '#f7fafd',
                borderColor: DS_UI.bevelShadow,
              }}
            >
              {selectedItem ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <strong>{selectedItem.label || selectedItem.type}</strong>
                    <span style={{ color: DS_UI.inkMuted, fontSize: '12px' }}>
                      ({selectedItem.width}×{selectedItem.height} at tile {selectedItem.x},{' '}
                      {selectedItem.y})
                    </span>
                    {selectedItem.stationId && (
                      <span
                        className="gba-badge"
                        style={{
                          fontSize: '8px',
                          background: '#fdf0c8',
                          borderColor: DS_UI.navyBorder,
                        }}
                      >
                        Station: {STATION_META[selectedItem.stationId].shortLabel}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        playBlip();
                        setEditorTool(editorTool === 'move' ? 'select' : 'move');
                      }}
                      className="gba-badge"
                      style={{
                        cursor: 'pointer',
                        background: editorTool === 'move' ? DS_UI.goldAccent : '#e8eff7',
                        borderColor: DS_UI.navyBorder,
                      }}
                    >
                      {editorTool === 'move' ? 'Click Tile to Place...' : 'Move Item'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteSelected}
                      className="gba-badge"
                      style={{
                        cursor: 'pointer',
                        background: '#c94a4a',
                        borderColor: DS_UI.navyBorder,
                        color: '#ffffff',
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </>
              ) : (
                <span style={{ color: DS_UI.inkMuted, fontSize: '12px' }}>
                  Click any furniture item on the room grid to select, move, or delete it — or
                  switch to <strong>+ Place Furniture</strong> to add new pieces.
                </span>
              )}
            </div>
          )}

          {/* Furniture Catalog Palette (in Place Mode) */}
          {editorTool === 'place' && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
                gap: '6px',
                maxHeight: '148px',
                overflowY: 'auto',
                paddingRight: '4px',
              }}
            >
              {FURNITURE_CATALOG.map((entry: FurnitureCatalogEntry) => {
                const active = placeCatalogType === entry.type;
                const stationPlaced =
                  entry.defaultStationId && placedStationIds.has(entry.defaultStationId);
                return (
                  <button
                    key={entry.type}
                    type="button"
                    onClick={() => {
                      playBlip();
                      setPlaceCatalogType(entry.type);
                    }}
                    className="gba-card"
                    style={{
                      textAlign: 'left',
                      padding: '6px 8px',
                      cursor: 'pointer',
                      background: active ? '#e2f1fa' : '#ffffff',
                      borderColor: active ? DS_UI.cyanAccent : DS_UI.bevelShadow,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '12px',
                        fontWeight: 600,
                      }}
                    >
                      <span
                        style={{
                          width: '10px',
                          height: '10px',
                          borderRadius: '2px',
                          background: entry.swatch,
                          border: `1px solid ${DS_UI.navyBorder}`,
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {entry.name}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: '10px',
                        color: DS_UI.inkMuted,
                        display: 'flex',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span>
                        {entry.width}×{entry.height} {entry.wallMounted ? 'Wall' : 'Floor'}
                      </span>
                      {entry.defaultStationId && (
                        <span style={{ color: stationPlaced ? '#2e8a6b' : '#c94a4a' }}>
                          {stationPlaced ? 'Placed' : 'Station'}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Floor & Wall Theme Pickers */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '14px',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: '4px',
              borderTop: '1px dashed rgba(50, 68, 96, 0.24)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span className="font-pixel" style={{ fontSize: '9px', color: DS_UI.inkMuted }}>
                FLOOR:
              </span>
              {floorThemeEntries.map((theme) => {
                const selected = draftRoom.floorTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => {
                      playBlip();
                      setDraftRoom((prev) => ({
                        ...prev,
                        floorTheme: theme.id as FloorThemeId,
                      }));
                    }}
                    className="gba-badge"
                    style={{
                      cursor: 'pointer',
                      fontSize: '9px',
                      background: selected ? '#e2f1fa' : '#ffffff',
                      borderColor: selected ? DS_UI.navyBorder : DS_UI.bevelShadow,
                    }}
                  >
                    <span
                      style={{
                        width: '10px',
                        height: '10px',
                        background: theme.swatch,
                        border: `1px solid ${DS_UI.navyBorder}`,
                        display: 'inline-block',
                      }}
                    />
                    {theme.name}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span className="font-pixel" style={{ fontSize: '9px', color: DS_UI.inkMuted }}>
                WALL:
              </span>
              {wallThemeEntries.map((theme) => {
                const selected = draftRoom.wallTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => {
                      playBlip();
                      setDraftRoom((prev) => ({
                        ...prev,
                        wallTheme: theme.id as WallThemeId,
                      }));
                    }}
                    className="gba-badge"
                    style={{
                      cursor: 'pointer',
                      fontSize: '9px',
                      background: selected ? '#e2f1fa' : '#ffffff',
                      borderColor: selected ? DS_UI.navyBorder : DS_UI.bevelShadow,
                    }}
                  >
                    <span
                      style={{
                        width: '10px',
                        height: '10px',
                        background: theme.swatch,
                        border: `1px solid ${DS_UI.navyBorder}`,
                        display: 'inline-block',
                      }}
                    />
                    {theme.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RoomCanvas;
