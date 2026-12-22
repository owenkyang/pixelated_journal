import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AmbientState,
  AssistantSettings,
  BootstrapState,
  CapsuleItem,
  CharacterAppearance,
  JournalEntry,
  MoodCheckIn,
  MoodPin,
  MoodType,
  PomodoroState,
  RoomLayout,
  TaskItem,
} from '../shared/types';

export interface StoredPomodoro extends PomodoroState {
  updatedAtMs: number;
}

export interface HardwareEventRecord {
  action: string;
  timestamp: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = process.env.SANCTUARY_DB_PATH
  ? path.resolve(process.env.SANCTUARY_DB_PATH)
  : path.join(DATA_DIR, 'sanctuary.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function todayIsoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const DEFAULT_APPEARANCE: CharacterAppearance = {
  name: 'Owen',
  skinTone: '#e6b995', // warm light-medium neutral East Asian tone
  hairStyle: 'curtains', // signature fluffy jet-black middle-part curtain hair
  hairColor: '#1b1d24', // deep jet-black / charcoal
  shirtColor: '#1f232b', // minimalist black crewneck tee
  pantsColor: '#2d3748', // dark charcoal/slate trousers
  accentColor: '#d93d46', // tiny crimson heart chest emblem accent
};

export const DEFAULT_ROOM: RoomLayout = {
  width: 9,
  height: 7,
  floorTheme: 'oak',
  wallTheme: 'sky',
  items: [
    // Back wall (y = 1) — both fully reachable from y = 2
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

    // Gicelle abstract rug underneath the Gilman standing desk (walkable)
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

    // North wall (left to right): Gilman Standing Desk (3x1) -> Osblek Floor Lamp -> IKEA POÄNG Chair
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

    // Right wall (East wall, top to middle): POÄNG (y=2) -> NORDKISA nightstand + watchbox (y=3) -> Bed (y=4..5)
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

    // Left wall (West wall, directly across from bed): TV Cabinet (y=3..4) -> Mini Fridge (y=5) -> Bathroom Door (y=6)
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
  ],
};

export const DEFAULT_AMBIENT: AmbientState = {
  timeOfDay: 'auto',
  weather: 'cozy',
  lampOn: true,
  audioEnabled: false,
};

export const DEFAULT_SETTINGS: AssistantSettings = {
  provider: 'local',
  model: '',
  ollamaUrl: 'http://localhost:11434',
  personaName: 'Pip',
};

export const DEFAULT_POMODORO: StoredPomodoro = {
  active: false,
  mode: 'focus',
  remainingSeconds: 25 * 60,
  updatedAtMs: Date.now(),
};

function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS kv_store (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      priority TEXT NOT NULL DEFAULT 'medium',
      time_block TEXT,
      due_date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS journal_entries (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      mood TEXT NOT NULL,
      energy INTEGER NOT NULL DEFAULT 3,
      tags TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mood_pins (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      color TEXT,
      tags TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mood_check_ins (
      id TEXT PRIMARY KEY,
      mood TEXT NOT NULL,
      energy INTEGER NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS capsule_items (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      creator TEXT,
      status TEXT NOT NULL,
      rating INTEGER,
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );
  `);
}

function getKv<T>(key: string, fallback: T): T {
  const row = db
    .prepare('SELECT value FROM kv_store WHERE key = ?')
    .get(key) as { value?: string } | undefined;
  if (!row || typeof row.value !== 'string') return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

function setKv(key: string, value: unknown): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO kv_store (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(key, JSON.stringify(value), now);
}

function seedIfNeeded(): void {
  const seeded = db
    .prepare('SELECT value FROM kv_store WHERE key = ?')
    .get('seeded') as { value?: string } | undefined;
  if (seeded) return;

  const now = new Date().toISOString();
  const today = todayIsoDate(0);
  const yesterday = todayIsoDate(-1);

  setKv('appearance', DEFAULT_APPEARANCE);
  setKv('room', DEFAULT_ROOM);
  setKv('ambient', DEFAULT_AMBIENT);
  setKv('settings', DEFAULT_SETTINGS);
  setKv('pomodoro', DEFAULT_POMODORO);

  const insertTask = db.prepare(
    `INSERT INTO tasks (id, title, completed, priority, time_block, due_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const starterTasks: TaskItem[] = [
    {
      id: 'task-seed-1',
      title: 'Brew tea & pick today’s top 3 quests',
      completed: true,
      priority: 'high',
      timeBlock: '09:00',
      dueDate: today,
      createdAt: new Date(Date.now() - 3600_000 * 3).toISOString(),
    },
    {
      id: 'task-seed-2',
      title: 'Deep focus sprint: build & polish personal project',
      completed: false,
      priority: 'high',
      timeBlock: '10:30',
      dueDate: today,
      createdAt: new Date(Date.now() - 3600_000 * 2).toISOString(),
    },
    {
      id: 'task-seed-3',
      title: 'Take a sunlit walk & stretch away from screens',
      completed: false,
      priority: 'medium',
      timeBlock: '14:30',
      dueDate: today,
      createdAt: new Date(Date.now() - 3600_000).toISOString(),
    },
    {
      id: 'task-seed-4',
      title: 'Write a 5-minute evening check-in in the journal',
      completed: false,
      priority: 'low',
      timeBlock: '20:30',
      dueDate: today,
      createdAt: now,
    },
  ];
  for (const t of starterTasks) {
    insertTask.run(
      t.id,
      t.title,
      t.completed ? 1 : 0,
      t.priority,
      t.timeBlock ?? null,
      t.dueDate,
      t.createdAt,
    );
  }

  const insertJournal = db.prepare(
    `INSERT INTO journal_entries (id, date, title, content, mood, energy, tags, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const starterJournals: JournalEntry[] = [
    {
      id: 'journal-seed-1',
      date: today,
      title: 'Setting up the Pixel Sanctuary',
      content:
        '## Morning Notes\n\nOpened the sanctuary with warm lamp light and lo-fi chords. Having one calm place for daily quests, reflections, and creative pins already makes the desk feel lighter.\n\n- **Focus:** Keep momentum steady without rushing.\n- **Grateful for:** Quiet mornings and small handmade tools.',
      mood: 'cozy',
      energy: 4,
      tags: ['sanctuary', 'morning', 'focus'],
      updatedAt: now,
    },
    {
      id: 'journal-seed-2',
      date: yesterday,
      title: 'Ideas for the Desk Companion Display',
      content:
        'Sketched out how a small Raspberry Pi screen beside the monitor could show my pixel character, focus timer, and next quest.\n\nEven a single tactile arcade button to check off the top task feels delightfully physical.',
      mood: 'reflective',
      energy: 4,
      tags: ['hardware', 'raspberry-pi', 'ideas'],
      updatedAt: new Date(Date.now() - 86400_000).toISOString(),
    },
  ];
  for (const j of starterJournals) {
    insertJournal.run(
      j.id,
      j.date,
      j.title,
      j.content,
      j.mood,
      j.energy,
      JSON.stringify(j.tags),
      j.updatedAt,
    );
  }

  const insertPin = db.prepare(
    `INSERT INTO mood_pins (id, kind, title, content, color, tags, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const starterPins: MoodPin[] = [
    {
      id: 'pin-seed-1',
      kind: 'quote',
      title: 'Slow Craft Reminder',
      content:
        'Make a small room you genuinely love returning to every single day.',
      color: '#f7efd8',
      tags: ['mindset', 'craft'],
      createdAt: new Date(Date.now() - 86400_000 * 2).toISOString(),
    },
    {
      id: 'pin-seed-2',
      kind: 'color',
      title: 'GBA Emerald Sage',
      content: '#4E8D7C · #8BB89B · #F8F3E3 · #323C4A',
      color: '#4e8d7c',
      tags: ['palette', 'gba'],
      createdAt: new Date(Date.now() - 86400_000).toISOString(),
    },
    {
      id: 'pin-seed-3',
      kind: 'quote',
      title: 'Studio Rhythm',
      content:
        'One finished tiny thing beats ten half-imagined masterpieces. Start the 25-minute timer.',
      color: '#fdebd0',
      tags: ['focus', 'momentum'],
      createdAt: new Date(Date.now() - 3600_000 * 5).toISOString(),
    },
    {
      id: 'pin-seed-4',
      kind: 'color',
      title: 'FireRed Sunset Lamp',
      content: '#E06A4E · #E6B655 · #3B4D6B · #FDF6E3',
      color: '#e06a4e',
      tags: ['palette', 'warmth'],
      createdAt: now,
    },
  ];
  for (const p of starterPins) {
    insertPin.run(
      p.id,
      p.kind,
      p.title,
      p.content,
      p.color ?? null,
      JSON.stringify(p.tags),
      p.createdAt,
    );
  }

  db.prepare(
    `INSERT INTO mood_check_ins (id, mood, energy, note, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    'mood-seed-1',
    'cozy',
    4,
    'Desk lamp on, tea steaming, ready for a calm and productive stretch.',
    now,
  );

  const insertCapsule = db.prepare(
    `INSERT INTO capsule_items (id, category, title, creator, status, rating, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const starterCapsule: CapsuleItem[] = [
    {
      id: 'capsule-seed-1',
      category: 'reading',
      title: 'The Creative Act: A Way of Being',
      creator: 'Rick Rubin',
      status: 'active',
      rating: 5,
      notes: 'Short chapters that pair nicely with morning coffee before opening code.',
      updatedAt: now,
    },
    {
      id: 'capsule-seed-2',
      category: 'listening',
      title: 'Pokémon Emerald — Littleroot & Verdanturf Lo-Fi Mix',
      creator: 'Go Ichinose / Cozy Remixes',
      status: 'active',
      rating: 5,
      notes: 'Instant calm nostalgia whenever deep work begins.',
      updatedAt: now,
    },
    {
      id: 'capsule-seed-3',
      category: 'watching',
      title: 'Whisper of the Heart',
      creator: 'Studio Ghibli',
      status: 'completed',
      rating: 5,
      notes: 'Ultimate cozy creative energy and warm room lighting inspiration.',
      updatedAt: new Date(Date.now() - 86400_000 * 3).toISOString(),
    },
    {
      id: 'capsule-seed-4',
      category: 'memory',
      title: 'First late-night rainstorm with the warm desk lamp',
      creator: 'Personal Capsule',
      status: 'completed',
      rating: 5,
      notes: 'Kept the window cracked, heard the rain, and sketched out the sanctuary room.',
      updatedAt: new Date(Date.now() - 86400_000 * 5).toISOString(),
    },
  ];
  for (const c of starterCapsule) {
    insertCapsule.run(
      c.id,
      c.category,
      c.title,
      c.creator ?? null,
      c.status,
      c.rating ?? null,
      c.notes,
      c.updatedAt,
    );
  }

  setKv('seeded', true);
}

const LEGACY_FURNITURE_LABELS: Record<string, { from: string; to: string }> = {
  desk_pc: { from: 'Desk & PC', to: 'Gilman Standing Desk' },
  desk_lamp: { from: 'Warm Desk Lamp', to: 'Osblek Floor Lamp' },
  rug: { from: 'Cozy Woven Rug', to: 'Gicelle Abstract Rug' },
};

function migrateLegacyFurnitureLabels(): void {
  const room = getKv<RoomLayout | null>('room', null);
  if (!room || !Array.isArray(room.items)) return;

  let changed = false;
  const items = room.items.map((item) => {
    const rule = LEGACY_FURNITURE_LABELS[item.type];
    if (rule && item.label === rule.from) {
      changed = true;
      return { ...item, label: rule.to };
    }
    return item;
  });

  if (changed) {
    setKv('room', { ...room, items });
  }
}

function migrateLegacyAppearance(): void {
  const appearance = getKv<CharacterAppearance | null>('appearance', null);
  if (!appearance) return;
  if (appearance.hairStyle === 'spiky' && appearance.shirtColor === '#4e8d7c') {
    setKv('appearance', {
      ...DEFAULT_APPEARANCE,
      name: appearance.name || DEFAULT_APPEARANCE.name,
    });
  }
}

function migrateLegacyRoomLayout(): void {
  const room = getKv<RoomLayout | null>('room', null);
  if (!room) return;
  if (room.width === 16 && room.height === 12) {
    setKv('room', {
      ...DEFAULT_ROOM,
      floorTheme: room.floorTheme ?? DEFAULT_ROOM.floorTheme,
      wallTheme: room.wallTheme ?? DEFAULT_ROOM.wallTheme,
      items: DEFAULT_ROOM.items.map((item) => ({ ...item })),
    });
  }
}

function migrateDefaultWallTheme(): void {
  if (getKv<boolean>('migrated_wall_theme_sky', false)) return;
  const room = getKv<RoomLayout | null>('room', null);
  if (room && room.wallTheme === 'sage') {
    setKv('room', { ...room, wallTheme: 'sky' });
  }
  setKv('migrated_wall_theme_sky', true);
}

function migrateWideStandingDesk(): void {
  if (getKv<boolean>('migrated_wide_standing_desk', false)) return;
  const room = getKv<RoomLayout | null>('room', null);
  if (room && Array.isArray(room.items)) {
    let changed = false;
    const items = room.items.map((item) => {
      if (item.id === 'item-desk-pc' && item.width === 2 && item.x === 4) {
        changed = true;
        return { ...item, x: 3, width: 3 };
      }
      if (item.id === 'item-rug' && item.x === 3 && item.width === 4) {
        changed = true;
        return { ...item, x: 2, width: 5 };
      }
      return item;
    });
    if (changed) {
      setKv('room', { ...room, items });
    }
  }
  setKv('migrated_wide_standing_desk', true);
}

function migrateCompactStandingDesk(): void {
  if (getKv<boolean>('migrated_compact_standing_desk', false)) return;
  const room = getKv<RoomLayout | null>('room', null);
  if (room && Array.isArray(room.items)) {
    let changed = false;
    const items = room.items.map((item) => {
      if (item.id === 'item-desk-pc' && item.width === 3 && item.height === 2 && item.y === 2) {
        changed = true;
        return { ...item, height: 1 };
      }
      return item;
    });
    if (changed) {
      setKv('room', { ...room, items });
    }
  }
  setKv('migrated_compact_standing_desk', true);
}

function migrateDobermanPoster(): void {
  if (getKv<boolean>('migrated_doberman_poster', false)) return;
  const room = getKv<RoomLayout | null>('room', null);
  if (room && Array.isArray(room.items)) {
    let changed = false;
    const items = room.items.map((item) => {
      if (
        item.id === 'item-poster' &&
        item.x === 5 &&
        item.y === 1 &&
        item.label === 'Pixel Poster'
      ) {
        changed = true;
        return { ...item, x: 4, label: 'Doberman Crochet Art' };
      }
      return item;
    });
    if (changed) {
      setKv('room', { ...room, items });
    }
  }
  setKv('migrated_doberman_poster', true);
}

function migrateBathroomDoorway(): void {
  if (getKv<boolean>('migrated_bathroom_doorway', false)) return;
  const room = getKv<RoomLayout | null>('room', null);
  if (room && Array.isArray(room.items)) {
    let changed = false;
    const items = room.items.map((item) => {
      if (item.id === 'item-tv-cabinet' && item.x === 0 && item.y === 4) {
        changed = true;
        return { ...item, y: 3 };
      }
      if (item.id === 'item-mini-fridge' && item.x === 0 && item.y === 6) {
        changed = true;
        return { ...item, y: 5 };
      }
      return item;
    });
    const hasDoor = items.some(
      (item) => item.id === 'item-bathroom-door' || item.type === 'bathroom_door',
    );
    if (!hasDoor) {
      items.push({
        id: 'item-bathroom-door',
        type: 'bathroom_door',
        x: 0,
        y: 6,
        width: 1,
        height: 1,
        label: 'Bathroom Door',
        solid: false,
      });
      changed = true;
    }
    if (changed) {
      setKv('room', { ...room, items });
    }
  }
  setKv('migrated_bathroom_doorway', true);
}

initSchema();
seedIfNeeded();
migrateLegacyRoomLayout();
migrateLegacyFurnitureLabels();
migrateDefaultWallTheme();
migrateWideStandingDesk();
migrateCompactStandingDesk();
migrateDobermanPoster();
migrateBathroomDoorway();
migrateLegacyAppearance();

function safeParseStringArray(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

// --- Appearance, Room, Ambient, Settings ---

export function getAppearance(): CharacterAppearance {
  return getKv<CharacterAppearance>('appearance', DEFAULT_APPEARANCE);
}

export function saveAppearance(patch: Partial<CharacterAppearance>): CharacterAppearance {
  const current = getAppearance();
  const updated: CharacterAppearance = { ...current, ...patch };
  setKv('appearance', updated);
  return updated;
}

export function getRoom(): RoomLayout {
  return getKv<RoomLayout>('room', DEFAULT_ROOM);
}

export function saveRoom(room: RoomLayout): RoomLayout {
  setKv('room', room);
  return room;
}

export function getAmbient(): AmbientState {
  return getKv<AmbientState>('ambient', DEFAULT_AMBIENT);
}

export function saveAmbient(patch: Partial<AmbientState>): AmbientState {
  const current = getAmbient();
  const updated: AmbientState = { ...current, ...patch };
  setKv('ambient', updated);
  return updated;
}

export function getRawSettings(): AssistantSettings {
  return getKv<AssistantSettings>('settings', DEFAULT_SETTINGS);
}

export function getPublicSettings(): AssistantSettings {
  const raw = getRawSettings();
  return {
    provider: raw.provider,
    hasApiKey: Boolean(raw.apiKey && raw.apiKey.trim().length > 0),
    model: raw.model ?? '',
    ollamaUrl: raw.ollamaUrl ?? 'http://localhost:11434',
    personaName: raw.personaName || 'Pip',
  };
}

export function saveSettings(
  patch: Partial<AssistantSettings> & { clearApiKey?: boolean },
): AssistantSettings {
  const current = getRawSettings();
  let nextApiKey = current.apiKey;
  if (patch.clearApiKey) {
    nextApiKey = undefined;
  } else if (typeof patch.apiKey === 'string' && patch.apiKey.trim().length > 0) {
    nextApiKey = patch.apiKey.trim();
  }

  const updated: AssistantSettings = {
    provider: patch.provider ?? current.provider,
    apiKey: nextApiKey,
    model: patch.model !== undefined ? patch.model : current.model,
    ollamaUrl: patch.ollamaUrl !== undefined ? patch.ollamaUrl : current.ollamaUrl,
    personaName:
      patch.personaName !== undefined && patch.personaName.trim().length > 0
        ? patch.personaName.trim()
        : current.personaName || 'Pip',
  };
  setKv('settings', updated);
  return getPublicSettings();
}

// --- Pomodoro & Hardware State ---

export function getPomodoro(): PomodoroState {
  const stored = getKv<StoredPomodoro>('pomodoro', DEFAULT_POMODORO);
  if (!stored.active) {
    return {
      active: false,
      mode: stored.mode,
      remainingSeconds: stored.remainingSeconds,
    };
  }

  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - stored.updatedAtMs) / 1000));
  const remaining = Math.max(0, stored.remainingSeconds - elapsedSeconds);
  if (remaining === 0) {
    const finished: StoredPomodoro = {
      active: false,
      mode: stored.mode === 'focus' ? 'break' : 'focus',
      remainingSeconds: stored.mode === 'focus' ? 5 * 60 : 25 * 60,
      updatedAtMs: Date.now(),
    };
    setKv('pomodoro', finished);
    return {
      active: finished.active,
      mode: finished.mode,
      remainingSeconds: finished.remainingSeconds,
    };
  }

  return {
    active: true,
    mode: stored.mode,
    remainingSeconds: remaining,
  };
}

export function savePomodoro(next: PomodoroState): PomodoroState {
  const stored: StoredPomodoro = {
    ...next,
    updatedAtMs: Date.now(),
  };
  setKv('pomodoro', stored);
  return {
    active: stored.active,
    mode: stored.mode,
    remainingSeconds: stored.remainingSeconds,
  };
}

export function getLastHardwareEvent(): HardwareEventRecord | undefined {
  return getKv<HardwareEventRecord | undefined>('last_hardware_event', undefined);
}

export function saveLastHardwareEvent(action: string): HardwareEventRecord {
  const record: HardwareEventRecord = {
    action,
    timestamp: new Date().toISOString(),
  };
  setKv('last_hardware_event', record);
  return record;
}

// --- Tasks ---

function mapTaskRow(row: Record<string, unknown>): TaskItem {
  return {
    id: String(row.id),
    title: String(row.title),
    completed: Boolean(row.completed),
    priority: (row.priority as TaskItem['priority']) || 'medium',
    timeBlock: row.time_block ? String(row.time_block) : undefined,
    dueDate: String(row.due_date),
    createdAt: String(row.created_at),
  };
}

export function listTasks(): TaskItem[] {
  const rows = db
    .prepare(
      `SELECT * FROM tasks
       ORDER BY completed ASC,
                CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END ASC,
                created_at ASC`,
    )
    .all() as Record<string, unknown>[];
  return rows.map(mapTaskRow);
}

export function createTask(input: {
  title: string;
  priority?: TaskItem['priority'];
  timeBlock?: string;
  dueDate?: string;
  completed?: boolean;
}): TaskItem {
  const item: TaskItem = {
    id: `task-${crypto.randomUUID().slice(0, 8)}`,
    title: input.title.trim(),
    completed: Boolean(input.completed),
    priority: input.priority ?? 'medium',
    timeBlock: input.timeBlock?.trim() || undefined,
    dueDate: input.dueDate || todayIsoDate(0),
    createdAt: new Date().toISOString(),
  };
  db.prepare(
    `INSERT INTO tasks (id, title, completed, priority, time_block, due_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    item.id,
    item.title,
    item.completed ? 1 : 0,
    item.priority,
    item.timeBlock ?? null,
    item.dueDate,
    item.createdAt,
  );
  return item;
}

export function updateTask(
  id: string,
  patch: Partial<Omit<TaskItem, 'id' | 'createdAt'>>,
): TaskItem | null {
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return null;
  const current = mapTaskRow(existing);
  const updated: TaskItem = {
    ...current,
    title: patch.title !== undefined ? patch.title.trim() : current.title,
    completed: patch.completed !== undefined ? Boolean(patch.completed) : current.completed,
    priority: patch.priority ?? current.priority,
    timeBlock: patch.timeBlock !== undefined ? patch.timeBlock || undefined : current.timeBlock,
    dueDate: patch.dueDate ?? current.dueDate,
  };
  db.prepare(
    `UPDATE tasks
     SET title = ?, completed = ?, priority = ?, time_block = ?, due_date = ?
     WHERE id = ?`,
  ).run(
    updated.title,
    updated.completed ? 1 : 0,
    updated.priority,
    updated.timeBlock ?? null,
    updated.dueDate,
    id,
  );
  return updated;
}

export function deleteTask(id: string): boolean {
  const res = db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

// --- Journal ---

function mapJournalRow(row: Record<string, unknown>): JournalEntry {
  return {
    id: String(row.id),
    date: String(row.date),
    title: String(row.title),
    content: String(row.content),
    mood: (row.mood as MoodType) || 'cozy',
    energy: Number(row.energy ?? 3),
    tags: safeParseStringArray(row.tags),
    updatedAt: String(row.updated_at),
  };
}

export function listJournalEntries(): JournalEntry[] {
  const rows = db
    .prepare('SELECT * FROM journal_entries ORDER BY date DESC, updated_at DESC')
    .all() as Record<string, unknown>[];
  return rows.map(mapJournalRow);
}

export function createJournalEntry(
  input: Omit<JournalEntry, 'id' | 'updatedAt'>,
): JournalEntry {
  const item: JournalEntry = {
    id: `journal-${crypto.randomUUID().slice(0, 8)}`,
    date: input.date || todayIsoDate(0),
    title: input.title.trim() || 'Untitled Reflection',
    content: input.content ?? '',
    mood: input.mood || 'cozy',
    energy: Math.min(5, Math.max(1, Number(input.energy ?? 3))),
    tags: Array.isArray(input.tags) ? input.tags.map((t) => t.trim()).filter(Boolean) : [],
    updatedAt: new Date().toISOString(),
  };
  db.prepare(
    `INSERT INTO journal_entries (id, date, title, content, mood, energy, tags, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    item.id,
    item.date,
    item.title,
    item.content,
    item.mood,
    item.energy,
    JSON.stringify(item.tags),
    item.updatedAt,
  );
  return item;
}

export function updateJournalEntry(
  id: string,
  patch: Partial<Omit<JournalEntry, 'id' | 'updatedAt'>>,
): JournalEntry | null {
  const existing = db.prepare('SELECT * FROM journal_entries WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return null;
  const current = mapJournalRow(existing);
  const updated: JournalEntry = {
    ...current,
    date: patch.date ?? current.date,
    title: patch.title !== undefined ? patch.title.trim() || current.title : current.title,
    content: patch.content !== undefined ? patch.content : current.content,
    mood: patch.mood ?? current.mood,
    energy:
      patch.energy !== undefined
        ? Math.min(5, Math.max(1, Number(patch.energy)))
        : current.energy,
    tags: Array.isArray(patch.tags)
      ? patch.tags.map((t) => t.trim()).filter(Boolean)
      : current.tags,
    updatedAt: new Date().toISOString(),
  };
  db.prepare(
    `UPDATE journal_entries
     SET date = ?, title = ?, content = ?, mood = ?, energy = ?, tags = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    updated.date,
    updated.title,
    updated.content,
    updated.mood,
    updated.energy,
    JSON.stringify(updated.tags),
    updated.updatedAt,
    id,
  );
  return updated;
}

export function deleteJournalEntry(id: string): boolean {
  const res = db.prepare('DELETE FROM journal_entries WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

export function computeJournalStreak(): number {
  const rows = db
    .prepare('SELECT DISTINCT date FROM journal_entries ORDER BY date DESC')
    .all() as { date?: string }[];
  const dateSet = new Set(rows.map((r) => String(r.date ?? '')));
  if (dateSet.size === 0) return 0;

  let streak = 0;
  let offset = dateSet.has(todayIsoDate(0)) ? 0 : -1;
  while (dateSet.has(todayIsoDate(offset))) {
    streak++;
    offset--;
  }
  return streak;
}

// --- Moodboard ---

function mapPinRow(row: Record<string, unknown>): MoodPin {
  return {
    id: String(row.id),
    kind: (row.kind as MoodPin['kind']) || 'quote',
    title: String(row.title),
    content: String(row.content),
    color: row.color ? String(row.color) : undefined,
    tags: safeParseStringArray(row.tags),
    createdAt: String(row.created_at),
  };
}

export function listMoodPins(): MoodPin[] {
  const rows = db
    .prepare('SELECT * FROM mood_pins ORDER BY created_at DESC')
    .all() as Record<string, unknown>[];
  return rows.map(mapPinRow);
}

export function createMoodPin(input: Omit<MoodPin, 'id' | 'createdAt'>): MoodPin {
  const item: MoodPin = {
    id: `pin-${crypto.randomUUID().slice(0, 8)}`,
    kind: input.kind || 'quote',
    title: input.title.trim() || 'Untitled Pin',
    content: input.content ?? '',
    color: input.color || undefined,
    tags: Array.isArray(input.tags) ? input.tags.map((t) => t.trim()).filter(Boolean) : [],
    createdAt: new Date().toISOString(),
  };
  db.prepare(
    `INSERT INTO mood_pins (id, kind, title, content, color, tags, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    item.id,
    item.kind,
    item.title,
    item.content,
    item.color ?? null,
    JSON.stringify(item.tags),
    item.createdAt,
  );
  return item;
}

export function deleteMoodPin(id: string): boolean {
  const res = db.prepare('DELETE FROM mood_pins WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

// --- Mood Check-ins ---

function mapCheckInRow(row: Record<string, unknown>): MoodCheckIn {
  return {
    id: String(row.id),
    mood: (row.mood as MoodType) || 'cozy',
    energy: Number(row.energy ?? 3),
    note: String(row.note ?? ''),
    createdAt: String(row.created_at),
  };
}

export function listMoodCheckIns(): MoodCheckIn[] {
  const rows = db
    .prepare('SELECT * FROM mood_check_ins ORDER BY created_at DESC LIMIT 50')
    .all() as Record<string, unknown>[];
  return rows.map(mapCheckInRow);
}

export function createMoodCheckIn(input: {
  mood: MoodType;
  energy: number;
  note?: string;
}): MoodCheckIn {
  const item: MoodCheckIn = {
    id: `mood-${crypto.randomUUID().slice(0, 8)}`,
    mood: input.mood || 'cozy',
    energy: Math.min(5, Math.max(1, Number(input.energy ?? 3))),
    note: (input.note ?? '').trim(),
    createdAt: new Date().toISOString(),
  };
  db.prepare(
    `INSERT INTO mood_check_ins (id, mood, energy, note, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(item.id, item.mood, item.energy, item.note, item.createdAt);
  return item;
}

// --- Life Capsule ---

function mapCapsuleRow(row: Record<string, unknown>): CapsuleItem {
  return {
    id: String(row.id),
    category: (row.category as CapsuleItem['category']) || 'reading',
    title: String(row.title),
    creator: row.creator ? String(row.creator) : undefined,
    status: (row.status as CapsuleItem['status']) || 'active',
    rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : undefined,
    notes: String(row.notes ?? ''),
    updatedAt: String(row.updated_at),
  };
}

export function listCapsuleItems(): CapsuleItem[] {
  const rows = db
    .prepare('SELECT * FROM capsule_items ORDER BY updated_at DESC')
    .all() as Record<string, unknown>[];
  return rows.map(mapCapsuleRow);
}

export function createCapsuleItem(
  input: Omit<CapsuleItem, 'id' | 'updatedAt'>,
): CapsuleItem {
  const item: CapsuleItem = {
    id: `capsule-${crypto.randomUUID().slice(0, 8)}`,
    category: input.category || 'reading',
    title: input.title.trim(),
    creator: input.creator?.trim() || undefined,
    status: input.status || 'active',
    rating:
      input.rating !== undefined && input.rating !== null
        ? Math.min(5, Math.max(1, Number(input.rating)))
        : undefined,
    notes: (input.notes ?? '').trim(),
    updatedAt: new Date().toISOString(),
  };
  db.prepare(
    `INSERT INTO capsule_items (id, category, title, creator, status, rating, notes, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    item.id,
    item.category,
    item.title,
    item.creator ?? null,
    item.status,
    item.rating ?? null,
    item.notes,
    item.updatedAt,
  );
  return item;
}

export function updateCapsuleItem(
  id: string,
  patch: Partial<Omit<CapsuleItem, 'id' | 'updatedAt'>>,
): CapsuleItem | null {
  const existing = db.prepare('SELECT * FROM capsule_items WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) return null;
  const current = mapCapsuleRow(existing);
  const updated: CapsuleItem = {
    ...current,
    category: patch.category ?? current.category,
    title: patch.title !== undefined ? patch.title.trim() || current.title : current.title,
    creator: patch.creator !== undefined ? patch.creator.trim() || undefined : current.creator,
    status: patch.status ?? current.status,
    rating:
      patch.rating !== undefined
        ? patch.rating === null
          ? undefined
          : Math.min(5, Math.max(1, Number(patch.rating)))
        : current.rating,
    notes: patch.notes !== undefined ? patch.notes : current.notes,
    updatedAt: new Date().toISOString(),
  };
  db.prepare(
    `UPDATE capsule_items
     SET category = ?, title = ?, creator = ?, status = ?, rating = ?, notes = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    updated.category,
    updated.title,
    updated.creator ?? null,
    updated.status,
    updated.rating ?? null,
    updated.notes,
    updated.updatedAt,
    id,
  );
  return updated;
}

export function deleteCapsuleItem(id: string): boolean {
  const res = db.prepare('DELETE FROM capsule_items WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

// --- Aggregate State ---

export function getBootstrapState(): BootstrapState {
  return {
    appearance: getAppearance(),
    room: getRoom(),
    ambient: getAmbient(),
    tasks: listTasks(),
    journal: listJournalEntries(),
    moodboard: listMoodPins(),
    checkIns: listMoodCheckIns(),
    capsule: listCapsuleItems(),
    settings: getPublicSettings(),
  };
}
