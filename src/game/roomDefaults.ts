import type { FurnitureItem, RoomLayout, StationId } from '../../shared/types';

export interface StationMeta {
  id: StationId;
  title: string;
  shortLabel: string;
  greeting: string;
  accent: string;
}

export const STATION_META: Record<StationId, StationMeta> = {
  desk_pc: {
    id: 'desk_pc',
    title: 'Desk & PC',
    shortLabel: 'Desk & PC',
    greeting: 'The retro monitor hums warmly. Checking today\'s quests & briefing...',
    accent: '#4ea873',
  },
  journal: {
    id: 'journal',
    title: 'Daily Journal',
    shortLabel: 'Journal',
    greeting: 'You flip open your leather notebook. A fresh page awaits.',
    accent: '#d98156',
  },
  moodboard: {
    id: 'moodboard',
    title: 'Mood Board',
    shortLabel: 'Mood Board',
    greeting: 'Snapshots, color swatches, and favorite quotes pinned to the cork.',
    accent: '#e06557',
  },
  bed: {
    id: 'bed',
    title: 'Rest & Check-In',
    shortLabel: 'Cozy Bed',
    greeting: 'Time for a quiet breath. How is your energy feeling right now?',
    accent: '#7470ab',
  },
  bookshelf: {
    id: 'bookshelf',
    title: 'Life Capsule',
    shortLabel: 'Bookshelf',
    greeting: 'Rows of dog-eared books, vinyl records, and treasured memories.',
    accent: '#5681b5',
  },
  window: {
    id: 'window',
    title: 'Window & Atmosphere',
    shortLabel: 'Window',
    greeting: 'You gaze out the window and adjust the room\'s mood and light.',
    accent: '#f0be4d',
  },
};

export interface FurnitureCatalogEntry {
  type: string;
  name: string;
  description: string;
  width: number;
  height: number;
  solid: boolean;
  wallMounted?: boolean;
  defaultStationId?: StationId;
  category: 'station' | 'decor';
  swatch: string;
}

export const FURNITURE_CATALOG: FurnitureCatalogEntry[] = [
  {
    type: 'desk_pc',
    name: 'Gilman Standing Desk',
    description: 'Wide 3×1 matte-black height-adjustable standing desk with ultrawide PC setup, daily tasks & assistant.',
    width: 3,
    height: 1,
    solid: true,
    defaultStationId: 'desk_pc',
    category: 'station',
    swatch: '#2d3542',
  },
  {
    type: 'journal_desk',
    name: 'Journal Nightstand',
    description: 'Open leather notebook for daily reflections.',
    width: 1,
    height: 1,
    solid: true,
    defaultStationId: 'journal',
    category: 'station',
    swatch: '#c87d4b',
  },
  {
    type: 'corkboard',
    name: 'Corkboard',
    description: 'Wall-mounted visual mood board with pinned inspirations.',
    width: 2,
    height: 1,
    solid: false,
    wallMounted: true,
    defaultStationId: 'moodboard',
    category: 'station',
    swatch: '#c9935b',
  },
  {
    type: 'bed',
    name: 'Cozy Bed',
    description: 'Classic Gen 3 quilted bed for mood & energy check-ins.',
    width: 2,
    height: 2,
    solid: true,
    defaultStationId: 'bed',
    category: 'station',
    swatch: '#d95d52',
  },
  {
    type: 'bookshelf',
    name: 'Bookshelf & Vinyl',
    description: 'Books, music, films, and life capsule memories.',
    width: 2,
    height: 2,
    solid: true,
    defaultStationId: 'bookshelf',
    category: 'station',
    swatch: '#8b5736',
  },
  {
    type: 'window',
    name: 'Sky Window',
    description: 'Dynamic window controlling time-of-day, weather, and lamp.',
    width: 2,
    height: 1,
    solid: false,
    wallMounted: true,
    defaultStationId: 'window',
    category: 'station',
    swatch: '#7dc1eb',
  },
  {
    type: 'desk_lamp',
    name: 'Osblek Floor Lamp',
    description: '65" slender matte-black floor lamp with tailored white linen shade.',
    width: 1,
    height: 1,
    solid: true,
    category: 'decor',
    swatch: '#ece8dc',
  },
  {
    type: 'plant',
    name: 'Potted Monstera',
    description: 'Lush pixel greenery in a warm terracotta pot.',
    width: 1,
    height: 1,
    solid: true,
    category: 'decor',
    swatch: '#4ea864',
  },
  {
    type: 'rug',
    name: 'Gicelle Abstract Rug',
    description: 'Distressed black & gray modern low-pile abstract area rug.',
    width: 3,
    height: 2,
    solid: false,
    category: 'decor',
    swatch: '#565e6b',
  },
  {
    type: 'workbench',
    name: 'Pi Workbench',
    description: 'Electronics & Raspberry Pi desk with glowing status LED & oscilloscope.',
    width: 2,
    height: 1,
    solid: true,
    category: 'decor',
    swatch: '#3c8c68',
  },
  {
    type: 'poster',
    name: 'Doberman Crochet Art',
    description: 'Framed black filet-crochet Doberman silhouette hanging above the desk.',
    width: 1,
    height: 1,
    solid: false,
    wallMounted: true,
    category: 'decor',
    swatch: '#1f232c',
  },
  {
    type: 'beanbag',
    name: 'Plush Beanbag',
    description: 'A soft corner seat for reading and daydreaming.',
    width: 1,
    height: 1,
    solid: true,
    category: 'decor',
    swatch: '#7da188',
  },
  {
    type: 'poang_chair',
    name: 'IKEA POÄNG Chair',
    description: 'Sculpted pale birch bentwood cantilever armchair with beige Knisa cushion.',
    width: 2,
    height: 1,
    solid: true,
    category: 'decor',
    swatch: '#d6cec0',
  },
  {
    type: 'nordkisa_nightstand',
    name: 'NORDKISA & Watchbox',
    description: 'IKEA NORDKISA bamboo nightstand topped with glass watch display box.',
    width: 1,
    height: 1,
    solid: true,
    defaultStationId: 'journal',
    category: 'station',
    swatch: '#d4ab6a',
  },
  {
    type: 'tv_cabinet',
    name: 'TV Cabinet',
    description: 'Sleek white modern cabinet with reed diffuser and angled flatscreen TV.',
    width: 1,
    height: 2,
    solid: true,
    defaultStationId: 'bookshelf',
    category: 'station',
    swatch: '#e8eef5',
  },
  {
    type: 'mini_fridge',
    name: 'Mini Fridge',
    description: 'Compact matte charcoal-silver bedroom mini fridge with magnet accents.',
    width: 1,
    height: 1,
    solid: true,
    category: 'decor',
    swatch: '#525f75',
  },
  {
    type: 'bathroom_door',
    name: 'Bathroom Door',
    description: 'Walkable doorway threshold leading into Owen\'s adjacent bathroom.',
    width: 1,
    height: 1,
    solid: false,
    category: 'decor',
    swatch: '#d6e2f0',
  },
];

export function getCatalogEntry(type: string): FurnitureCatalogEntry | undefined {
  return FURNITURE_CATALOG.find((entry) => entry.type === type);
}

const STARTER_ITEMS: FurnitureItem[] = [
  // Back wall (y = 1) — all reachable from y = 2
  {
    id: 'item-window',
    type: 'window',
    x: 0,
    y: 1,
    width: 2,
    height: 1,
    stationId: 'window',
    label: 'Bedroom Window',
    solid: true,
  },
  {
    id: 'item-corkboard',
    type: 'corkboard',
    x: 2,
    y: 1,
    width: 2,
    height: 1,
    stationId: 'moodboard',
    label: 'Mood Board',
    solid: true,
  },
  {
    id: 'item-poster',
    type: 'poster',
    x: 4,
    y: 1,
    width: 1,
    height: 1,
    label: 'Doberman Crochet Art',
    solid: true,
  },

  // Gicelle abstract rug underneath the wide 3x2 Gilman standing desk (walkable)
  {
    id: 'item-rug',
    type: 'rug',
    x: 2,
    y: 2,
    width: 5,
    height: 3,
    label: 'Gicelle Abstract Rug',
    solid: false,
  },

  // North wall (left to right): Wide 3x1 Gilman Standing Desk (x=3..5) -> Osblek Floor Lamp (x=6) -> IKEA POÄNG (x=7..8)
  {
    id: 'item-desk-pc',
    type: 'desk_pc',
    x: 3,
    y: 2,
    width: 3,
    height: 1,
    stationId: 'desk_pc',
    label: 'Gilman Standing Desk',
    solid: true,
  },
  {
    id: 'item-desk-lamp',
    type: 'desk_lamp',
    x: 6,
    y: 2,
    width: 1,
    height: 1,
    label: 'Osblek Floor Lamp',
    solid: true,
  },
  {
    id: 'item-poang',
    type: 'poang_chair',
    x: 7,
    y: 2,
    width: 2,
    height: 1,
    label: 'IKEA POÄNG Chair',
    solid: true,
  },

  // East wall: NORDKISA nightstand + watchbox (y = 3) -> Cozy Bed (y = 4..5)
  {
    id: 'item-nordkisa',
    type: 'nordkisa_nightstand',
    x: 8,
    y: 3,
    width: 1,
    height: 1,
    stationId: 'journal',
    label: 'NORDKISA & Watchbox',
    solid: true,
  },
  {
    id: 'item-bed',
    type: 'bed',
    x: 7,
    y: 4,
    width: 2,
    height: 2,
    stationId: 'bed',
    label: 'Cozy Bed',
    solid: true,
  },

  // West wall (directly across from bed): TV Cabinet (y = 3..4) -> Mini Fridge (y = 5) -> Bathroom Door (y = 6)
  {
    id: 'item-tv-cabinet',
    type: 'tv_cabinet',
    x: 0,
    y: 3,
    width: 1,
    height: 2,
    stationId: 'bookshelf',
    label: 'TV Cabinet',
    solid: true,
  },
  {
    id: 'item-mini-fridge',
    type: 'mini_fridge',
    x: 0,
    y: 5,
    width: 1,
    height: 1,
    label: 'Mini Fridge',
    solid: true,
  },
  {
    id: 'item-bathroom-door',
    type: 'bathroom_door',
    x: 0,
    y: 6,
    width: 1,
    height: 1,
    label: 'Bathroom Door',
    solid: false,
  },
];

export const DEFAULT_ROOM_LAYOUT: RoomLayout = {
  width: 9,
  height: 7,
  floorTheme: 'oak',
  wallTheme: 'sky',
  items: STARTER_ITEMS,
};

export function cloneDefaultRoomLayout(): RoomLayout {
  return {
    ...DEFAULT_ROOM_LAYOUT,
    items: DEFAULT_ROOM_LAYOUT.items.map((item) => ({ ...item })),
  };
}
