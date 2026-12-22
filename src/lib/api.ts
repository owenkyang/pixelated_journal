import type {
  AmbientState,
  AssistantSettings,
  BootstrapState,
  CapsuleItem,
  CharacterAppearance,
  DeskSummary,
  JournalEntry,
  MoodCheckIn,
  MoodPin,
  MoodType,
  RoomLayout,
  TaskItem,
  WsMessage,
} from '../../shared/types';

export type HardwareAction =
  | 'complete_top_task'
  | 'next_task'
  | 'toggle_pomodoro'
  | 'cycle_mood'
  | 'toggle_lamp'
  | 'ping';

export interface AssistantChatResponse {
  reply: string;
  providerUsed: string;
}

export interface HardwareEventResponse {
  ok: boolean;
  action: string;
  timestamp?: string;
  detail?: string;
  message?: string;
  summary?: DeskSummary;
  [key: string]: unknown;
}

export interface PomodoroControlResponse {
  pomodoro: DeskSummary['pomodoro'];
  summary: DeskSummary;
}

export type WsConnectionStatus = 'connecting' | 'connected' | 'disconnected';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...init,
    headers,
  });

  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const errBody = await res.json();
      if (errBody && typeof errBody.error === 'string') {
        detail = errBody.error;
      } else if (errBody && typeof errBody.message === 'string') {
        detail = errBody.message;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(`API error (${path}): ${detail}`);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export const api = {
  // Bootstrap
  getState: (): Promise<BootstrapState> => request<BootstrapState>('/api/state'),

  // Character
  getCharacter: (): Promise<CharacterAppearance> => request<CharacterAppearance>('/api/character'),
  saveCharacter: (appearance: CharacterAppearance): Promise<CharacterAppearance> =>
    request<CharacterAppearance>('/api/character', {
      method: 'PUT',
      body: JSON.stringify(appearance),
    }),

  // Room Layout
  getRoom: (): Promise<RoomLayout> => request<RoomLayout>('/api/room'),
  saveRoom: (room: RoomLayout): Promise<RoomLayout> =>
    request<RoomLayout>('/api/room', {
      method: 'PUT',
      body: JSON.stringify(room),
    }),

  // Ambient Atmosphere
  getAmbient: (): Promise<AmbientState> => request<AmbientState>('/api/ambient'),
  updateAmbient: (patch: Partial<AmbientState>): Promise<AmbientState> =>
    request<AmbientState>('/api/ambient', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  // Tasks
  getTasks: (): Promise<TaskItem[]> => request<TaskItem[]>('/api/tasks'),
  createTask: (task: {
    title: string;
    priority?: TaskItem['priority'];
    timeBlock?: string;
    dueDate?: string;
  }): Promise<TaskItem> =>
    request<TaskItem>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(task),
    }),
  updateTask: (id: string, patch: Partial<TaskItem>): Promise<TaskItem> =>
    request<TaskItem>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteTask: (id: string): Promise<void> =>
    request<void>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Journal
  getJournal: (): Promise<JournalEntry[]> => request<JournalEntry[]>('/api/journal'),
  createJournalEntry: (
    entry: Omit<JournalEntry, 'id' | 'updatedAt'>
  ): Promise<JournalEntry> =>
    request<JournalEntry>('/api/journal', {
      method: 'POST',
      body: JSON.stringify(entry),
    }),
  updateJournalEntry: (
    id: string,
    entry: Partial<Omit<JournalEntry, 'id' | 'updatedAt'>>
  ): Promise<JournalEntry> =>
    request<JournalEntry>(`/api/journal/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(entry),
    }),
  deleteJournalEntry: (id: string): Promise<void> =>
    request<void>(`/api/journal/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Moodboard
  getMoodboard: (): Promise<MoodPin[]> => request<MoodPin[]>('/api/moodboard'),
  createMoodPin: (pin: Omit<MoodPin, 'id' | 'createdAt'>): Promise<MoodPin> =>
    request<MoodPin>('/api/moodboard', {
      method: 'POST',
      body: JSON.stringify(pin),
    }),
  uploadMoodImage: async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append('image', file);
    const data = await request<{ url?: string; path?: string }>('/api/moodboard/upload', {
      method: 'POST',
      body: formData,
    });
    const url = data.url ?? data.path;
    if (!url) {
      throw new Error('Upload succeeded but no image URL was returned.');
    }
    return url;
  },
  deleteMoodPin: (id: string): Promise<void> =>
    request<void>(`/api/moodboard/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Mood Check-ins
  getMoodCheckIns: (): Promise<MoodCheckIn[]> => request<MoodCheckIn[]>('/api/mood'),
  createMoodCheckIn: (checkIn: {
    mood: MoodType;
    energy: number;
    note: string;
  }): Promise<MoodCheckIn> =>
    request<MoodCheckIn>('/api/mood', {
      method: 'POST',
      body: JSON.stringify(checkIn),
    }),

  // Life Capsule / Bookshelf
  getCapsule: (): Promise<CapsuleItem[]> => request<CapsuleItem[]>('/api/capsule'),
  createCapsuleItem: (
    item: Omit<CapsuleItem, 'id' | 'updatedAt'>
  ): Promise<CapsuleItem> =>
    request<CapsuleItem>('/api/capsule', {
      method: 'POST',
      body: JSON.stringify(item),
    }),
  updateCapsuleItem: (
    id: string,
    patch: Partial<CapsuleItem>
  ): Promise<CapsuleItem> =>
    request<CapsuleItem>(`/api/capsule/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteCapsuleItem: (id: string): Promise<void> =>
    request<void>(`/api/capsule/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Assistant Settings
  getSettings: (): Promise<AssistantSettings> => request<AssistantSettings>('/api/settings'),
  saveSettings: (settings: AssistantSettings): Promise<AssistantSettings> =>
    request<AssistantSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  // Personal Assistant Chat
  chatWithAssistant: (message: string): Promise<AssistantChatResponse> =>
    request<AssistantChatResponse>('/api/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),

  // Desk OS Summary, Pomodoro & Hardware Link
  getDeskSummary: (): Promise<DeskSummary> => request<DeskSummary>('/api/desk/summary'),
  controlPomodoro: (
    payload:
      | { action: 'toggle' | 'reset' | 'switch_mode' }
      | { active?: boolean; mode?: 'focus' | 'break'; remainingSeconds?: number }
  ): Promise<PomodoroControlResponse> =>
    request<PomodoroControlResponse>('/api/pomodoro', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  sendHardwareEvent: (
    action: HardwareAction,
    meta?: Record<string, unknown>
  ): Promise<HardwareEventResponse> =>
    request<HardwareEventResponse>('/api/hardware/event', {
      method: 'POST',
      body: JSON.stringify({ action, ...meta }),
    }),
};

/**
 * Connects to the Pixel Sanctuary WebSocket hub (`ws(s)://<host>/ws`)
 * with automatic exponential-backoff reconnection.
 * Returns a cleanup function that closes the socket permanently.
 */
export function connectSanctuaryWs(
  onMessage: (msg: WsMessage) => void,
  onStatusChange?: (status: WsConnectionStatus) => void
): () => void {
  let closed = false;
  let socket: WebSocket | null = null;
  let retryTimer: number | null = null;
  let attempt = 0;

  const getWsUrl = (): string => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  };

  const scheduleReconnect = () => {
    if (closed) return;
    attempt += 1;
    const delayMs = Math.min(1000 * Math.pow(1.6, attempt - 1), 10000);
    retryTimer = window.setTimeout(() => {
      connect();
    }, delayMs);
  };

  const connect = () => {
    if (closed) return;
    onStatusChange?.('connecting');
    try {
      socket = new WebSocket(getWsUrl());
    } catch {
      onStatusChange?.('disconnected');
      scheduleReconnect();
      return;
    }

    socket.onopen = () => {
      attempt = 0;
      onStatusChange?.('connected');
    };

    socket.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as WsMessage;
        if (parsed && parsed.type === 'state_updated') {
          onMessage(parsed);
        }
      } catch {
        // ignore malformed frames
      }
    };

    socket.onerror = () => {
      // let onclose handle reconnect
    };

    socket.onclose = () => {
      socket = null;
      if (!closed) {
        onStatusChange?.('disconnected');
        scheduleReconnect();
      }
    };
  };

  connect();

  return () => {
    closed = true;
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (socket) {
      socket.onclose = null;
      socket.close();
      socket = null;
    }
  };
}
