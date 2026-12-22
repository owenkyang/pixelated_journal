import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AmbientState,
  AssistantSettings,
  BootstrapState,
  CapsuleItem,
  CharacterAppearance,
  JournalEntry,
  MoodPin,
  MoodType,
  RoomLayout,
  StationId,
  TaskItem,
  WsMessage,
} from '../shared/types';
import { CharacterCustomizer } from './components/CharacterCustomizer';
import { SettingsModal } from './components/SettingsModal';
import { DeskOsView } from './desk/DeskOsView';
import './desk/appHud.css';
import {
  playBlip,
  playConfirm,
  playSuccess,
  setAudioEnabled,
  unlockAudio,
} from './game/audio';
import { RoomCanvas } from './game/RoomCanvas';
import { api, connectSanctuaryWs, type WsConnectionStatus } from './lib/api';
import { BedStation } from './stations/BedStation';
import { BookshelfStation } from './stations/BookshelfStation';
import { DeskPcStation } from './stations/DeskPcStation';
import { JournalStation } from './stations/JournalStation';
import { MoodBoardStation } from './stations/MoodBoardStation';
import { WindowStation } from './stations/WindowStation';

type RoutePath = '/' | '/desk';

function getCurrentRoute(): RoutePath {
  return window.location.pathname.startsWith('/desk') ? '/desk' : '/';
}

const MOOD_EMOJI: Record<MoodType, string> = {
  energized: '⚡',
  cozy: '☕',
  focused: '🎯',
  tired: '💤',
  reflective: '🌙',
  happy: '✨',
};

const QUICK_STATIONS: Array<{ id: StationId; icon: string; label: string }> = [
  { id: 'desk_pc', icon: '💻', label: 'Desk' },
  { id: 'journal', icon: '📓', label: 'Journal' },
  { id: 'moodboard', icon: '📌', label: 'Board' },
  { id: 'bed', icon: '🛏️', label: 'Mood' },
  { id: 'bookshelf', icon: '📚', label: 'Shelf' },
  { id: 'window', icon: '🪟', label: 'Window' },
];

export const App: React.FC = () => {
  const [route, setRoute] = useState<RoutePath>(() => getCurrentRoute());
  const [state, setState] = useState<BootstrapState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeStation, setActiveStation] = useState<StationId | null>(null);
  const [showCustomizer, setShowCustomizer] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [editorMode, setEditorMode] = useState(false);

  const [wsStatus, setWsStatus] = useState<WsConnectionStatus>('connecting');
  const [lastWsEvent, setLastWsEvent] = useState<WsMessage | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const navigate = useCallback((nextRoute: RoutePath) => {
    playBlip();
    if (window.location.pathname !== nextRoute) {
      window.history.pushState({}, '', nextRoute);
    }
    setRoute(nextRoute);
    if (nextRoute === '/desk') {
      setActiveStation(null);
      setShowCustomizer(false);
      setShowSettings(false);
      setEditorMode(false);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(getCurrentRoute());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const fetchBootstrap = useCallback(async () => {
    try {
      const data = await api.getState();
      setState(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to Sanctuary server');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchBootstrap();
  }, [fetchBootstrap]);

  // Sync Web Audio with ambient.audioEnabled & unlock safely on first user gesture
  useEffect(() => {
    if (!state) return;
    setAudioEnabled(state.ambient.audioEnabled);
  }, [state?.ambient.audioEnabled]);

  useEffect(() => {
    const handleGesture = () => {
      unlockAudio();
    };
    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, []);

  // Real-time WebSocket sync across tabs, Desk OS, and Raspberry Pi GPIO hardware
  useEffect(() => {
    const disconnect = connectSanctuaryWs(
      (msg) => {
        setLastWsEvent(msg);

        if (msg.scope === 'hardware') {
          const payload = msg.payload as { detail?: string; action?: string } | undefined;
          if (payload?.detail) {
            showToast(`📡 ${payload.detail}`);
          }
        }

        // Refresh the latest state from the server so all views stay strictly in sync
        void fetchBootstrap();
      },
      (status) => {
        setWsStatus(status);
      }
    );

    return () => {
      disconnect();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [fetchBootstrap, showToast]);

  const currentMood: MoodType = useMemo(() => {
    return state?.checkIns[0]?.mood ?? 'cozy';
  }, [state?.checkIns]);

  const completedTasks = useMemo(
    () => (state ? state.tasks.filter((t) => t.completed).length : 0),
    [state]
  );
  const totalTasks = state?.tasks.length ?? 0;

  // --- Mutation handlers ---

  const handleSaveCharacter = useCallback(
    async (appearance: CharacterAppearance) => {
      const updated = await api.saveCharacter(appearance);
      setState((prev) => (prev ? { ...prev, appearance: updated } : prev));
      playSuccess();
      showToast(`✨ Saved ${updated.name}'s look!`);
    },
    [showToast]
  );

  const handleSaveRoom = useCallback(
    async (room: RoomLayout) => {
      const updated = await api.saveRoom(room);
      setState((prev) => (prev ? { ...prev, room: updated } : prev));
      setEditorMode(false);
      playSuccess();
      showToast('🏠 Room layout saved!');
    },
    [showToast]
  );

  const handleUpdateAmbient = useCallback(async (patch: Partial<AmbientState>) => {
    const updated = await api.updateAmbient(patch);
    setState((prev) => (prev ? { ...prev, ambient: updated } : prev));
    if (patch.audioEnabled !== undefined) {
      unlockAudio();
      setAudioEnabled(patch.audioEnabled);
    }
    playBlip();
  }, []);

  const handleAddTask = useCallback(
    async (task: { title: string; priority: TaskItem['priority']; timeBlock?: string }) => {
      const created = await api.createTask(task);
      setState((prev) => (prev ? { ...prev, tasks: [created, ...prev.tasks] } : prev));
      playConfirm();
    },
    []
  );

  const handleToggleTask = useCallback(async (id: string, completed: boolean) => {
    const updated = await api.updateTask(id, { completed });
    setState((prev) =>
      prev
        ? { ...prev, tasks: prev.tasks.map((t) => (t.id === id ? updated : t)) }
        : prev
    );
    if (completed) {
      playSuccess();
    } else {
      playBlip();
    }
  }, []);

  const handleDeleteTask = useCallback(async (id: string) => {
    await api.deleteTask(id);
    setState((prev) =>
      prev ? { ...prev, tasks: prev.tasks.filter((t) => t.id !== id) } : prev
    );
    playBlip();
  }, []);

  const handleSaveJournal = useCallback(
    async (entry: Omit<JournalEntry, 'id' | 'updatedAt'> & { id?: string }) => {
      if (entry.id) {
        const { id, ...rest } = entry;
        const updated = await api.updateJournalEntry(id, rest);
        setState((prev) =>
          prev
            ? {
                ...prev,
                journal: prev.journal.map((j) => (j.id === id ? updated : j)),
              }
            : prev
        );
      } else {
        const created = await api.createJournalEntry(entry);
        setState((prev) =>
          prev ? { ...prev, journal: [created, ...prev.journal] } : prev
        );
      }
      playSuccess();
      showToast('📓 Journal entry saved!');
    },
    [showToast]
  );

  const handleDeleteJournal = useCallback(async (id: string) => {
    await api.deleteJournalEntry(id);
    setState((prev) =>
      prev ? { ...prev, journal: prev.journal.filter((j) => j.id !== id) } : prev
    );
    playBlip();
  }, []);

  const handleAddMoodPin = useCallback(
    async (pin: Omit<MoodPin, 'id' | 'createdAt'>) => {
      const created = await api.createMoodPin(pin);
      setState((prev) =>
        prev ? { ...prev, moodboard: [created, ...prev.moodboard] } : prev
      );
      playConfirm();
    },
    []
  );

  const handleUploadMoodImage = useCallback(async (file: File): Promise<string> => {
    return api.uploadMoodImage(file);
  }, []);

  const handleDeleteMoodPin = useCallback(async (id: string) => {
    await api.deleteMoodPin(id);
    setState((prev) =>
      prev ? { ...prev, moodboard: prev.moodboard.filter((p) => p.id !== id) } : prev
    );
    playBlip();
  }, []);

  const handleLogMood = useCallback(
    async (m: { mood: MoodType; energy: number; note: string }) => {
      const created = await api.createMoodCheckIn(m);
      setState((prev) =>
        prev ? { ...prev, checkIns: [created, ...prev.checkIns] } : prev
      );
      playSuccess();
      showToast(`${MOOD_EMOJI[m.mood]} Mood logged: ${m.mood}`);
    },
    [showToast]
  );

  const handleAddCapsule = useCallback(
    async (item: Omit<CapsuleItem, 'id' | 'updatedAt'>) => {
      const created = await api.createCapsuleItem(item);
      setState((prev) =>
        prev ? { ...prev, capsule: [created, ...prev.capsule] } : prev
      );
      playConfirm();
    },
    []
  );

  const handleUpdateCapsule = useCallback(
    async (id: string, patch: Partial<CapsuleItem>) => {
      const updated = await api.updateCapsuleItem(id, patch);
      setState((prev) =>
        prev
          ? {
              ...prev,
              capsule: prev.capsule.map((c) => (c.id === id ? updated : c)),
            }
          : prev
      );
      playBlip();
    },
    []
  );

  const handleDeleteCapsule = useCallback(async (id: string) => {
    await api.deleteCapsuleItem(id);
    setState((prev) =>
      prev ? { ...prev, capsule: prev.capsule.filter((c) => c.id !== id) } : prev
    );
    playBlip();
  }, []);

  const handleSaveSettings = useCallback(
    async (settings: AssistantSettings) => {
      const updated = await api.saveSettings(settings);
      setState((prev) => (prev ? { ...prev, settings: updated } : prev));
      playSuccess();
      showToast('⚙️ Companion settings saved!');
    },
    [showToast]
  );

  const handleAssistantChat = useCallback(async (message: string) => {
    return api.chatWithAssistant(message);
  }, []);

  // --- Route: /desk (Dedicated Raspberry Pi Desk OS) ---
  if (route === '/desk') {
    return (
      <DeskOsView
        wsStatus={wsStatus}
        lastWsEvent={lastWsEvent}
        onBackToRoom={() => navigate('/')}
        onSyncState={() => void fetchBootstrap()}
      />
    );
  }

  // --- Route: / (Pixel Room Sanctuary) ---
  if (loading && !state) {
    return (
      <div className="sanctuary-loading">
        <div>LOADING PIXEL ROOM SANCTUARY...</div>
      </div>
    );
  }

  if (error && !state) {
    return (
      <div className="sanctuary-loading">
        <div>COULD NOT REACH SANCTUARY SERVER</div>
        <div style={{ fontFamily: 'var(--font-sans)', fontSize: '13px', color: '#a8b7c9' }}>
          {error}
        </div>
        <button
          type="button"
          className="hud-btn hud-btn--accent"
          onClick={() => void fetchBootstrap()}
        >
          Retry
        </button>
      </div>
    );
  }

  if (!state) return null;

  return (
    <div className="sanctuary-app">
      {/* Top Sleek Pokémon Gen 4 DS (Platinum / HGSS) HUD Bar */}
      <header className="sanctuary-hud">
        <div className="sanctuary-hud__left">
          <div className="hud-identity">
            <span className="hud-identity__name">
              <span className="hud-identity__star">★</span> {state.appearance.name}
            </span>
            <span className="hud-mood-pill" title="Current Mood">
              <span>{MOOD_EMOJI[currentMood]}</span>
              <span>{currentMood}</span>
            </span>
          </div>

          <button
            type="button"
            className="hud-counter-pill"
            onClick={() => {
              playConfirm();
              setEditorMode(false);
              setActiveStation('desk_pc');
            }}
            title="Open Daily Quests & Personal Assistant"
          >
            <span className={`hud-ws-dot hud-ws-dot--${wsStatus}`} />
            <span>
              QUESTS{' '}
              <span className="hud-counter-count">
                {completedTasks}/{totalTasks}
              </span>
            </span>
          </button>
        </div>

        {/* Quick Station Jump Icons (alongside walking around the room!) */}
        <nav className="sanctuary-hud__center" aria-label="Quick Station Jump">
          <div className="hud-station-strip">
            {QUICK_STATIONS.map((st) => (
              <button
                key={st.id}
                type="button"
                className={`hud-station-btn ${
                  activeStation === st.id ? 'hud-station-btn--active' : ''
                }`}
                onClick={() => {
                  playConfirm();
                  setEditorMode(false);
                  setActiveStation(st.id);
                }}
                title={`Open ${st.label}`}
              >
                <span>{st.icon}</span>
                <span className="hud-station-btn__label">{st.label}</span>
              </button>
            ))}
          </div>
        </nav>

        <div className="sanctuary-hud__right">
          <button
            type="button"
            className="hud-btn"
            onClick={() => {
              playBlip();
              setShowCustomizer(true);
            }}
          >
            🎨 Character
          </button>

          <button
            type="button"
            className={`hud-btn ${editorMode ? 'hud-btn--coral' : 'hud-btn--gold'}`}
            onClick={() => {
              playBlip();
              setActiveStation(null);
              setEditorMode((v) => !v);
            }}
          >
            {editorMode ? '✕ Exit Edit' : '🪑 Edit Room'}
          </button>

          <button
            type="button"
            className="hud-btn hud-btn--accent"
            onClick={() => navigate('/desk')}
            title="Switch to full-screen Raspberry Pi Desk OS"
          >
            🖥️ Desk OS
          </button>

          <button
            type="button"
            className="hud-btn hud-btn--dark"
            onClick={() =>
              void handleUpdateAmbient({ audioEnabled: !state.ambient.audioEnabled })
            }
            title={state.ambient.audioEnabled ? 'Mute Cozy Audio' : 'Enable Cozy Audio'}
            aria-label="Toggle Audio"
          >
            {state.ambient.audioEnabled ? '🔊' : '🔇'}
          </button>

          <button
            type="button"
            className="hud-btn hud-btn--dark"
            onClick={() => {
              playBlip();
              setShowSettings(true);
            }}
            title="Assistant & Desk OS Settings"
          >
            ⚙️
          </button>
        </div>
      </header>

      {/* Playable Pokémon Gen 3 Room Canvas */}
      <main className="sanctuary-stage">
        <RoomCanvas
          room={state.room}
          appearance={state.appearance}
          ambient={state.ambient}
          mood={currentMood}
          editorMode={editorMode}
          onOpenStation={(stationId) => {
            playConfirm();
            setActiveStation(stationId);
          }}
          onSaveRoom={(updatedRoom) => {
            void handleSaveRoom(updatedRoom);
          }}
          onExitEditor={() => setEditorMode(false)}
        />
      </main>

      {/* 6 Interactive Life Station Modals */}
      {activeStation === 'desk_pc' && (
        <DeskPcStation
          tasks={state.tasks}
          appearance={state.appearance}
          mood={currentMood}
          onAddTask={handleAddTask}
          onToggleTask={handleToggleTask}
          onDeleteTask={handleDeleteTask}
          onChat={handleAssistantChat}
          onOpenDeskOs={() => navigate('/desk')}
          onClose={() => setActiveStation(null)}
        />
      )}

      {activeStation === 'journal' && (
        <JournalStation
          entries={state.journal}
          onSaveEntry={handleSaveJournal}
          onDeleteEntry={handleDeleteJournal}
          onClose={() => setActiveStation(null)}
        />
      )}

      {activeStation === 'moodboard' && (
        <MoodBoardStation
          pins={state.moodboard}
          onAddPin={handleAddMoodPin}
          onUploadImage={handleUploadMoodImage}
          onDeletePin={handleDeleteMoodPin}
          onClose={() => setActiveStation(null)}
        />
      )}

      {activeStation === 'bed' && (
        <BedStation
          checkIns={state.checkIns}
          ambient={state.ambient}
          onLogMood={handleLogMood}
          onUpdateAmbient={handleUpdateAmbient}
          onClose={() => setActiveStation(null)}
        />
      )}

      {activeStation === 'bookshelf' && (
        <BookshelfStation
          items={state.capsule}
          onAddItem={handleAddCapsule}
          onUpdateItem={handleUpdateCapsule}
          onDeleteItem={handleDeleteCapsule}
          onClose={() => setActiveStation(null)}
        />
      )}

      {activeStation === 'window' && (
        <WindowStation
          ambient={state.ambient}
          onUpdateAmbient={handleUpdateAmbient}
          onClose={() => setActiveStation(null)}
        />
      )}

      {/* Character Customizer Modal */}
      {showCustomizer && (
        <CharacterCustomizer
          appearance={state.appearance}
          mood={currentMood}
          onSave={handleSaveCharacter}
          onClose={() => setShowCustomizer(false)}
        />
      )}

      {/* Assistant & Desk OS Settings Modal */}
      {showSettings && (
        <SettingsModal
          settings={state.settings}
          onSave={handleSaveSettings}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Subtle GBA Toast Notification */}
      {toast && (
        <div className="sanctuary-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
};

export default App;
