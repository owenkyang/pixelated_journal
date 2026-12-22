import type { FurnitureItem, RoomLayout } from '../../shared/types';
import type { Direction } from './sprites';

export interface RoomSpawnPoint {
  x: number;
  y: number;
  facing: Direction;
}

export interface BathroomInteractionMeta {
  title: string;
  shortLabel: string;
  text: string;
  accent: string;
}

export const BATHROOM_DOOR_TILE = { x: 0, y: 6 } as const;
export const BATHROOM_EXIT_TILE = { x: 5, y: 5 } as const;

/** Spawn inside the bathroom immediately adjacent to the (5, 5) exit door (zero bounce-loop). */
export const BATHROOM_ENTRY_SPAWN: RoomSpawnPoint = {
  x: 4,
  y: 5,
  facing: 'left',
};

/** Spawn back inside the bedroom immediately adjacent to the (0, 6) bathroom door (zero bounce-loop). */
export const BEDROOM_RETURN_SPAWN: RoomSpawnPoint = {
  x: 1,
  y: 6,
  facing: 'right',
};

export const BATHROOM_ITEMS: FurnitureItem[] = [
  {
    id: 'bath-towel-rack',
    type: 'towel_rack',
    x: 4,
    y: 1,
    width: 1,
    height: 1,
    label: 'Towel Rack',
    solid: false,
  },
  {
    id: 'bath-shower',
    type: 'shower_tub',
    x: 0,
    y: 2,
    width: 2,
    height: 2,
    label: 'Glass Shower',
    solid: true,
  },
  {
    id: 'bath-vanity',
    type: 'vanity_sink',
    x: 2,
    y: 5,
    width: 2,
    height: 1,
    label: 'Vanity & Mirror',
    solid: true,
  },
  {
    id: 'bath-toilet',
    type: 'toilet',
    x: 4,
    y: 2,
    width: 1,
    height: 1,
    label: 'Toilet',
    solid: true,
  },
  {
    id: 'bath-mat',
    type: 'bath_mat',
    x: 0,
    y: 4,
    width: 2,
    height: 1,
    label: 'Bath Mat',
    solid: false,
  },
  {
    id: 'bath-plant',
    type: 'bath_plant',
    x: 0,
    y: 5,
    width: 1,
    height: 1,
    label: 'Bathroom Fern',
    solid: true,
  },
  {
    id: 'bath-exit-door',
    type: 'bathroom_exit',
    x: 5,
    y: 5,
    width: 1,
    height: 1,
    label: 'Back to Bedroom',
    solid: false,
  },
];

export const BATHROOM_LAYOUT: RoomLayout = {
  width: 6,
  height: 6,
  floorTheme: 'slate',
  wallTheme: 'sky',
  items: BATHROOM_ITEMS,
};

export const BATHROOM_INTERACTIONS: Record<string, BathroomInteractionMeta> = {
  vanity_sink: {
    title: 'Vanity & Mirror',
    shortLabel: 'Vanity',
    text: 'You splash cool water on your face. Feeling fresh!',
    accent: '#48b8c9',
  },
  shower_tub: {
    title: 'Glass Shower',
    shortLabel: 'Shower',
    text: "The water's warm and steamy! Pure post-coding bliss.",
    accent: '#68b8e8',
  },
  toilet: {
    title: 'Porcelain Toilet',
    shortLabel: 'Toilet',
    text: 'Spotless porcelain. Everything neatly in its place.',
    accent: '#7a8da6',
  },
  bath_plant: {
    title: 'Bathroom Fern',
    shortLabel: 'Eucalyptus',
    text: 'Minty eucalyptus scent! It thrives in the cozy shower steam.',
    accent: '#4ea873',
  },
};

export function getBathroomInteraction(type: string): BathroomInteractionMeta | null {
  return BATHROOM_INTERACTIONS[type] ?? null;
}

/** Creates a fresh 6×6 dungeon shadow fog grid initialized to 1.0 (fully shrouded). */
export function createInitialBathroomFog(
  width = BATHROOM_LAYOUT.width,
  height = BATHROOM_LAYOUT.height
): number[][] {
  return Array.from({ length: height }, () => Array.from({ length: width }, () => 1.0));
}
