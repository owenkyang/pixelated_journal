export type StationId =
  | 'desk_pc'
  | 'journal'
  | 'moodboard'
  | 'bed'
  | 'bookshelf'
  | 'window';

export type TimeOfDay = 'auto' | 'morning' | 'afternoon' | 'evening' | 'night';

export type WeatherMode = 'sunny' | 'rain' | 'clear_night' | 'cozy';

export type MoodType =
  | 'energized'
  | 'cozy'
  | 'focused'
  | 'tired'
  | 'reflective'
  | 'happy';

export interface CharacterAppearance {
  name: string;
  skinTone: string;
  hairStyle: 'spiky' | 'bob' | 'long' | 'cap' | 'curtains';
  hairColor: string;
  shirtColor: string;
  pantsColor: string;
  accentColor: string;
}

export interface FurnitureItem {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  stationId?: StationId;
  label?: string;
  solid: boolean;
}

export interface RoomLayout {
  width: number;
  height: number;
  floorTheme: 'oak' | 'tatami' | 'slate' | 'cream';
  wallTheme: 'sage' | 'cream' | 'sky' | 'warm_wood';
  items: FurnitureItem[];
}

export interface TaskItem {
  id: string;
  title: string;
  completed: boolean;
  priority: 'low' | 'medium' | 'high';
  timeBlock?: string;
  dueDate: string;
  createdAt: string;
}

export interface JournalEntry {
  id: string;
  date: string;
  title: string;
  content: string;
  mood: MoodType;
  energy: number;
  tags: string[];
  updatedAt: string;
}

export interface MoodPin {
  id: string;
  kind: 'image' | 'quote' | 'color';
  title: string;
  content: string;
  color?: string;
  tags: string[];
  createdAt: string;
}

export interface MoodCheckIn {
  id: string;
  mood: MoodType;
  energy: number;
  note: string;
  createdAt: string;
}

export interface CapsuleItem {
  id: string;
  category: 'reading' | 'listening' | 'watching' | 'memory';
  title: string;
  creator?: string;
  status: 'active' | 'completed' | 'wishlist';
  rating?: number;
  notes: string;
  updatedAt: string;
}

export interface AmbientState {
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  lampOn: boolean;
  audioEnabled: boolean;
}

export interface AssistantSettings {
  provider: 'local' | 'gemini' | 'openai' | 'ollama';
  apiKey?: string;
  hasApiKey?: boolean;
  model?: string;
  ollamaUrl?: string;
  personaName: string;
}

export interface PomodoroState {
  active: boolean;
  mode: 'focus' | 'break';
  remainingSeconds: number;
}

export interface DeskSummary {
  greeting: string;
  briefing: string;
  characterMood: MoodType;
  tasks: TaskItem[];
  completedToday: number;
  totalToday: number;
  journalStreak: number;
  latestCheckIn: MoodCheckIn | null;
  ambient: AmbientState;
  pomodoro: PomodoroState;
  appearance: CharacterAppearance;
  lastHardwareEvent?: { action: string; timestamp: string };
}

export interface BootstrapState {
  appearance: CharacterAppearance;
  room: RoomLayout;
  ambient: AmbientState;
  tasks: TaskItem[];
  journal: JournalEntry[];
  moodboard: MoodPin[];
  checkIns: MoodCheckIn[];
  capsule: CapsuleItem[];
  settings: AssistantSettings;
}

export interface WsMessage {
  type: 'state_updated';
  scope:
    | 'tasks'
    | 'journal'
    | 'moodboard'
    | 'mood'
    | 'capsule'
    | 'room'
    | 'character'
    | 'ambient'
    | 'hardware';
  payload?: unknown;
}
