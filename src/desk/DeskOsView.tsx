import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DeskSummary,
  MoodType,
  TimeOfDay,
  WsMessage,
} from '../../shared/types';
import { renderCharacterPortrait } from '../game/sprites';
import {
  api,
  type HardwareAction,
  type WsConnectionStatus,
} from '../lib/api';
import './deskOs.css';

export interface DeskOsViewProps {
  wsStatus: WsConnectionStatus;
  lastWsEvent: WsMessage | null;
  onBackToRoom: () => void;
  onSyncState?: () => void;
}

type ViewportPreview = 'full' | '800x480' | '480x320';

const MOOD_OPTIONS: Array<{ id: MoodType; emoji: string; label: string }> = [
  { id: 'energized', emoji: '⚡', label: 'Energized' },
  { id: 'focused', emoji: '🎯', label: 'Focused' },
  { id: 'cozy', emoji: '☕', label: 'Cozy' },
  { id: 'happy', emoji: '✨', label: 'Happy' },
  { id: 'reflective', emoji: '🌙', label: 'Reflective' },
  { id: 'tired', emoji: '💤', label: 'Tired' },
];

const STARS = [
  { top: '10%', left: '14%', delay: '0s', large: true },
  { top: '18%', left: '72%', delay: '0.7s', large: false },
  { top: '26%', left: '42%', delay: '1.3s', large: true },
  { top: '14%', left: '86%', delay: '0.3s', large: false },
  { top: '34%', left: '22%', delay: '1.8s', large: false },
  { top: '28%', left: '62%', delay: '1.0s', large: true },
  { top: '20%', left: '28%', delay: '0.5s', large: false },
];

const CLOUDS = [
  { top: '24%', left: '12%', width: 42, height: 12, delay: '0s', duration: '20s' },
  { top: '36%', left: '58%', width: 34, height: 10, delay: '-6s', duration: '24s' },
  { top: '16%', left: '68%', width: 26, height: 8, delay: '-11s', duration: '17s' },
];

const RAIN_DROPS = Array.from({ length: 14 }, (_, idx) => ({
  left: `${(idx * 7.5 + 4) % 98}%`,
  delay: `${(idx * 0.13) % 0.9}s`,
  duration: `${0.75 + (idx % 3) * 0.16}s`,
}));

function resolveLocalTimeOfDay(mode: TimeOfDay): 'morning' | 'afternoon' | 'evening' | 'night' {
  if (mode !== 'auto') return mode;
  const hour = new Date().getHours();
  if (hour >= 6 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

function formatClock(date: Date): { time: string; dateStr: string } {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const dateStr = date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return { time: `${hh}:${mm}`, dateStr };
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = String(Math.floor(safe / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function formatHardwareTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

export const DeskOsView: React.FC<DeskOsViewProps> = ({
  wsStatus,
  lastWsEvent,
  onBackToRoom,
  onSyncState,
}) => {
  const isKiosk = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('kiosk') === '1';
  }, []);

  const [preview, setPreview] = useState<ViewportPreview>('full');
  const [summary, setSummary] = useState<DeskSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Live clock
  const [now, setNow] = useState(() => new Date());

  // Pomodoro state
  const [pomoMode, setPomoMode] = useState<'focus' | 'break'>('focus');
  const [pomoSeconds, setPomoSeconds] = useState(25 * 60);
  const [pomoActive, setPomoActive] = useState(false);

  // GBA Typewriter dialogue
  const [fullLine, setFullLine] = useState('Booting Desk OS... syncing your sanctuary!');
  const [typedLine, setTypedLine] = useState('');
  const [assistantBusy, setAssistantBusy] = useState(false);
  const [chatInput, setChatInput] = useState('');

  // Hardware test drawer
  const [hwDrawerOpen, setHwDrawerOpen] = useState(false);
  const [hwBusy, setHwBusy] = useState(false);

  // Portrait canvas ref
  const portraitCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hasLoadedGreetingRef = useRef(false);

  const speak = useCallback((line: string) => {
    setFullLine(line);
  }, []);

  const fetchSummary = useCallback(
    async (announceIfInitial = false) => {
      try {
        const data = await api.getDeskSummary();
        setSummary(data);
        setError(null);

        // Sync Pomodoro from backend on initial load or when server state changes
        if (data.pomodoro) {
          setPomoMode(data.pomodoro.mode);
          setPomoActive(data.pomodoro.active);
          if (typeof data.pomodoro.remainingSeconds === 'number') {
            setPomoSeconds(data.pomodoro.remainingSeconds);
          }
        }

        if (announceIfInitial && !hasLoadedGreetingRef.current) {
          hasLoadedGreetingRef.current = true;
          const initialText = data.briefing
            ? `${data.greeting} ${data.briefing}`
            : data.greeting;
          speak(initialText);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load Desk OS summary');
      } finally {
        setLoading(false);
      }
    },
    [speak]
  );

  useEffect(() => {
    void fetchSummary(true);
  }, [fetchSummary]);

  // React to WebSocket updates from Room or Physical Hardware
  useEffect(() => {
    if (!lastWsEvent) return;
    void fetchSummary(false);

    if (lastWsEvent.scope === 'hardware') {
      const payload = lastWsEvent.payload as
        | { action?: string; detail?: string; message?: string }
        | undefined;
      const text = payload?.detail ?? payload?.message;
      if (text) {
        speak(text);
      } else if (payload?.action) {
        const actionLabels: Record<string, string> = {
          complete_top_task: 'Physical button pressed! Top quest cleared — awesome momentum!',
          next_task: 'Locked onto your next active quest. Ready when you are!',
          toggle_pomodoro: 'Hardware switch flipped the Pomodoro timer!',
          cycle_mood: 'Vibe shifted via hardware button! Feeling refreshed.',
          toggle_lamp: 'Click! Toggled your cozy desk lamp.',
          ping: 'Hardware link ping received! Signal is loud and clear.',
        };
        speak(actionLabels[payload.action] ?? `Hardware event received: ${payload.action}`);
      }
    }
  }, [lastWsEvent, fetchSummary, speak]);

  // Live clock interval (1s)
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Pomodoro local countdown tick
  useEffect(() => {
    if (!pomoActive) return;
    const id = window.setInterval(() => {
      setPomoSeconds((prev) => {
        if (prev <= 1) {
          setPomoActive(false);
          if (pomoMode === 'focus') {
            setPomoMode('break');
            speak('Focus session complete! Take a well-earned 5-minute break.');
            return 5 * 60;
          }
          setPomoMode('focus');
          speak('Break finished! Ready for another cozy focus sprint?');
          return 25 * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [pomoActive, pomoMode, speak]);

  // GBA Typewriter animation
  const isTyping = typedLine.length < fullLine.length;
  useEffect(() => {
    setTypedLine('');
    if (!fullLine) return;
    let index = 0;
    const id = window.setInterval(() => {
      index += 2;
      if (index >= fullLine.length) {
        setTypedLine(fullLine);
        window.clearInterval(id);
      } else {
        setTypedLine(fullLine.slice(0, index));
      }
    }, 18);
    return () => window.clearInterval(id);
  }, [fullLine]);

  // Live animated Gen 4 DS pixel character portrait (96x96 base sprite scaled crisply to 192x192)
  const isTypingRef = useRef(isTyping);
  isTypingRef.current = isTyping;

  useEffect(() => {
    const canvas = portraitCanvasRef.current;
    if (!canvas || !summary) return;
    let rafId = 0;
    let frame = 0;
    let lastTime = performance.now();

    const step = (nowMs: number) => {
      const dt = Math.min(100, nowMs - lastTime);
      lastTime = nowMs;
      // ~24 ticks/sec idle, ~36 ticks/sec while companion is speaking
      frame += (dt / 1000) * (isTypingRef.current ? 36 : 24);
      try {
        renderCharacterPortrait(canvas, summary.appearance, summary.characterMood, frame);
      } catch {
        // Guard against any partial canvas context failure
      }
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [summary]);

  // Handlers
  const handleToggleTask = async (taskId: string, currentlyCompleted: boolean, title: string) => {
    const nextCompleted = !currentlyCompleted;
    setSummary((prev) => {
      if (!prev) return prev;
      const tasks = prev.tasks.map((t) =>
        t.id === taskId ? { ...t, completed: nextCompleted } : t
      );
      const completedToday = tasks.filter((t) => t.completed).length;
      return { ...prev, tasks, completedToday };
    });

    try {
      await api.updateTask(taskId, { completed: nextCompleted });
      if (nextCompleted) {
        speak(`Quest complete: "${title}"! +10 Cozy XP earned!`);
      } else {
        speak(`Re-opened "${title}" on your quest list.`);
      }
      onSyncState?.();
    } catch {
      void fetchSummary(false);
    }
  };

  const handleQuickMood = async (mood: MoodType) => {
    setSummary((prev) => (prev ? { ...prev, characterMood: mood } : prev));
    try {
      await api.createMoodCheckIn({
        mood,
        energy: mood === 'energized' ? 5 : mood === 'tired' ? 2 : 4,
        note: 'Quick check-in from Desk OS',
      });
      speak(`Mood logged as ${mood}. I updated your sanctuary vibe to match!`);
      onSyncState?.();
    } catch {
      void fetchSummary(false);
    }
  };

  const handleToggleLamp = async () => {
    if (!summary) return;
    const nextLamp = !summary.ambient.lampOn;
    setSummary((prev) =>
      prev ? { ...prev, ambient: { ...prev.ambient, lampOn: nextLamp } } : prev
    );
    try {
      await api.updateAmbient({ lampOn: nextLamp });
      speak(nextLamp ? 'Click! Warm desk lamp is glowing.' : 'Desk lamp switched off.');
      onSyncState?.();
    } catch {
      void fetchSummary(false);
    }
  };

  const handleTogglePomodoro = async () => {
    const nextActive = !pomoActive;
    setPomoActive(nextActive);
    speak(
      nextActive
        ? `${pomoMode === 'focus' ? 'Focus timer' : 'Break timer'} started! You've got this.`
        : 'Pomodoro timer paused.'
    );
    try {
      await api.controlPomodoro({ action: 'toggle' });
    } catch {
      // local timer still runs smoothly
    }
  };

  const handleResetPomodoro = () => {
    setPomoActive(false);
    const resetSecs = pomoMode === 'focus' ? 25 * 60 : 5 * 60;
    setPomoSeconds(resetSecs);
    speak('Timer reset and ready whenever you are!');
    void api.controlPomodoro({ action: 'reset' }).catch(() => {});
  };

  const handleSwitchPomoMode = (mode: 'focus' | 'break') => {
    setPomoMode(mode);
    setPomoActive(false);
    const secs = mode === 'focus' ? 25 * 60 : 5 * 60;
    setPomoSeconds(secs);
    void api.controlPomodoro({ active: false, mode, remainingSeconds: secs }).catch(() => {});
  };

  const handleQuickAsk = async (kind: 'briefing' | 'next' | 'motivate') => {
    if (assistantBusy) return;
    if (kind === 'briefing' && summary) {
      setAssistantBusy(true);
      try {
        const fresh = await api.getDeskSummary();
        setSummary(fresh);
        speak(`${fresh.greeting} ${fresh.briefing}`);
      } catch {
        speak(summary.briefing || summary.greeting);
      } finally {
        setAssistantBusy(false);
      }
      return;
    }

    const prompt =
      kind === 'next'
        ? 'Based on my current tasks and mood, what single next step should I tackle right now in 1-2 short sentences?'
        : 'Give me a warm, Pokémon-companion style pep talk in 1-2 short sentences!';

    setAssistantBusy(true);
    speak('Thinking...');
    try {
      const res = await api.chatWithAssistant(prompt);
      speak(res.reply);
    } catch {
      speak('Take a deep breath and knock out just the first tiny step — momentum follows action!');
    } finally {
      setAssistantBusy(false);
    }
  };

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || assistantBusy) return;
    setChatInput('');
    setAssistantBusy(true);
    speak('Thinking...');
    try {
      const res = await api.chatWithAssistant(trimmed);
      speak(res.reply);
    } catch {
      speak('Offline link hiccup — try again in a second!');
    } finally {
      setAssistantBusy(false);
    }
  };

  const handleTriggerHardware = async (action: HardwareAction) => {
    if (hwBusy) return;
    setHwBusy(true);
    try {
      const res = await api.sendHardwareEvent(action, { source: 'browser-test' });
      const msg = res.detail ?? res.message;
      if (msg) {
        speak(msg);
      }
      if (res.summary) {
        setSummary(res.summary);
        if (res.summary.pomodoro) {
          setPomoMode(res.summary.pomodoro.mode);
          setPomoActive(res.summary.pomodoro.active);
          setPomoSeconds(res.summary.pomodoro.remainingSeconds);
        }
      } else {
        await fetchSummary(false);
      }
      onSyncState?.();
    } catch (err) {
      speak(err instanceof Error ? err.message : 'Hardware event failed');
    } finally {
      setHwBusy(false);
    }
  };

  const { time, dateStr } = formatClock(now);
  const resolvedSky = resolveLocalTimeOfDay(summary?.ambient.timeOfDay ?? 'auto');
  const isRain = summary?.ambient.weather === 'rain';
  const isStarry = resolvedSky === 'night' || summary?.ambient.weather === 'clear_night';
  const showClouds = !isStarry && !isRain;

  const pomoTotalSecs = pomoMode === 'focus' ? 25 * 60 : 5 * 60;
  const pomoPct = Math.max(0, Math.min(100, Math.round((pomoSeconds / pomoTotalSecs) * 100)));

  const completedCount = summary?.completedToday ?? 0;
  const totalCount = summary?.totalToday ?? 0;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 100;

  const activeMoodMeta =
    MOOD_OPTIONS.find((m) => m.id === summary?.characterMood) ?? MOOD_OPTIONS[2];

  const isBezel = !isKiosk && preview !== 'full';
  const frameClass = [
    'desk-frame',
    isBezel ? 'desk-frame--bezel' : '',
    !isKiosk && preview === '800x480' ? 'desk-frame--800' : '',
    !isKiosk && preview === '480x320' ? 'desk-frame--480' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={`desk-shell ${isBezel ? 'desk-shell--preview' : ''}`}>
      {/* Subtle top-right preview switcher + Back to Room (auto-hidden when ?kiosk=1) */}
      {!isKiosk && (
        <div className="desk-topbar">
          <div className="desk-topbar__group">
            <button type="button" className="desk-top-btn" onClick={onBackToRoom}>
              ← Back to Room
            </button>
          </div>
          <div className="desk-topbar__group" aria-label="Raspberry Pi Viewport Preview">
            <span className="desk-top-label">DISPLAY</span>
            {(['full', '800x480', '480x320'] as ViewportPreview[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`desk-top-btn ${preview === mode ? 'desk-top-btn--active' : ''}`}
                onClick={() => setPreview(mode)}
              >
                {mode === 'full' ? 'Full' : mode === '800x480' ? '800×480' : '480×320'}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={frameClass}>
        {loading && !summary ? (
          <div className="sanctuary-loading">
            <div>LOADING DESK OS...</div>
          </div>
        ) : error && !summary ? (
          <div className="sanctuary-loading">
            <div>{error}</div>
            <button
              type="button"
              className="desk-touch-btn desk-touch-btn--primary"
              onClick={() => void fetchSummary(true)}
            >
              Retry Connection
            </button>
          </div>
        ) : summary ? (
          <div
            className={`desk-os ${!isKiosk && !isBezel ? 'desk-os--with-topbar' : ''} ${
              isBezel ? 'desk-os--bezel-child' : ''
            }`}
          >
            {/* LEFT HERO COLUMN */}
            <aside className="desk-hero">
              <div className={`desk-portrait-card desk-sky--${resolvedSky}`}>
                <div
                  className={`desk-window-beam desk-window-beam--${resolvedSky}`}
                  aria-hidden="true"
                />

                {showClouds && (
                  <div className="desk-clouds" aria-hidden="true">
                    {CLOUDS.map((cloud, idx) => (
                      <span
                        key={idx}
                        className="desk-cloud"
                        style={{
                          top: cloud.top,
                          left: cloud.left,
                          width: `${cloud.width}px`,
                          height: `${cloud.height}px`,
                          animationDelay: cloud.delay,
                          animationDuration: cloud.duration,
                        }}
                      />
                    ))}
                  </div>
                )}

                {isStarry && (
                  <div className="desk-stars" aria-hidden="true">
                    {STARS.map((star, idx) => (
                      <span
                        key={idx}
                        className={`desk-star ${star.large ? 'desk-star--lg' : ''}`}
                        style={{
                          top: star.top,
                          left: star.left,
                          animationDelay: star.delay,
                        }}
                      />
                    ))}
                  </div>
                )}

                {isRain && (
                  <div className="desk-rain" aria-hidden="true">
                    {RAIN_DROPS.map((drop, idx) => (
                      <span
                        key={idx}
                        className="desk-rain-drop"
                        style={{
                          left: drop.left,
                          animationDelay: drop.delay,
                          animationDuration: drop.duration,
                        }}
                      />
                    ))}
                  </div>
                )}

                {summary.ambient.lampOn && <div className="desk-lamp-glow" aria-hidden="true" />}

                <div className="desk-clock-row">
                  <div className="desk-clock-box">
                    <div className="desk-clock-time">{time}</div>
                    <div className="desk-clock-date">{dateStr}</div>
                  </div>
                  <div className="desk-hero-badges">
                    <span className="desk-pill" title="Current Mood">
                      <span>{activeMoodMeta.emoji}</span>
                      <span>{activeMoodMeta.label}</span>
                    </span>
                    <span className="desk-pill desk-pill--streak" title="Journal Streak">
                      <span>🔥</span>
                      <span>{summary.journalStreak}d Streak</span>
                    </span>
                  </div>
                </div>

                <div className="desk-portrait-stage">
                  <canvas
                    ref={portraitCanvasRef}
                    width={192}
                    height={192}
                    className="desk-portrait-canvas pixelated"
                    aria-label={`${summary.appearance.name} companion portrait`}
                  />
                </div>

                <div className="desk-nameplate">
                  <span>★ {summary.appearance.name}</span>
                  <span>{summary.ambient.lampOn ? '💡 ON' : '🌙 DIM'}</span>
                </div>
              </div>

              {/* Interactive Pomodoro Focus Timer */}
              <div className="desk-pomo-card">
                <div className="desk-pomo-header">
                  <span className="desk-pomo-title">⏱ POMODORO</span>
                  <div className="desk-pomo-modes">
                    <button
                      type="button"
                      className={`desk-pomo-mode-btn ${
                        pomoMode === 'focus' ? 'desk-pomo-mode-btn--active' : ''
                      }`}
                      onClick={() => handleSwitchPomoMode('focus')}
                    >
                      25m
                    </button>
                    <button
                      type="button"
                      className={`desk-pomo-mode-btn ${
                        pomoMode === 'break' ? 'desk-pomo-mode-btn--active' : ''
                      }`}
                      onClick={() => handleSwitchPomoMode('break')}
                    >
                      5m
                    </button>
                  </div>
                </div>

                <div className="desk-pomo-body">
                  <div
                    className={`desk-pomo-digits ${
                      pomoActive ? 'desk-pomo-digits--active' : ''
                    }`}
                  >
                    {formatTimer(pomoSeconds)}
                  </div>
                  <div className="desk-pomo-controls">
                    <button
                      type="button"
                      className={`desk-touch-btn ${
                        pomoActive ? 'desk-touch-btn--coral' : 'desk-touch-btn--primary'
                      }`}
                      onClick={() => void handleTogglePomodoro()}
                    >
                      {pomoActive ? 'Pause' : 'Start'}
                    </button>
                    <button
                      type="button"
                      className="desk-touch-btn desk-touch-btn--cream"
                      onClick={handleResetPomodoro}
                      title="Reset timer"
                    >
                      ↺
                    </button>
                  </div>
                </div>

                <div className="desk-pomo-progress" aria-hidden="true">
                  <div
                    className="desk-pomo-progress__fill"
                    style={{ width: `${pomoPct}%` }}
                  />
                </div>
              </div>
            </aside>

            {/* RIGHT COLUMN: QUESTS + QUICK MOOD + HARDWARE LINK */}
            <section className="desk-right">
              <div className="desk-quests-card">
                <div className="desk-quests-header">
                  <span className="desk-quests-title">📋 TODAY&apos;S QUESTS</span>
                  <div className="desk-quests-progress">
                    <span className="desk-quests-title">
                      {completedCount}/{totalCount}
                    </span>
                    <div className="desk-hp-bar" aria-label={`Quest progress ${progressPct}%`}>
                      <div className="desk-hp-fill" style={{ width: `${progressPct}%` }} />
                    </div>
                  </div>
                </div>

                <div className="desk-quests-list">
                  {summary.tasks.length === 0 ? (
                    <div
                      style={{
                        padding: '18px 10px',
                        textAlign: 'center',
                        color: '#676374',
                        fontSize: '13px',
                      }}
                    >
                      All clear! Add quests from the Desk PC inside your Room.
                    </div>
                  ) : (
                    summary.tasks.map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        className={`desk-quest-row ${
                          task.completed ? 'desk-quest-row--done' : ''
                        }`}
                        onClick={() =>
                          void handleToggleTask(task.id, task.completed, task.title)
                        }
                      >
                        <span
                          className={`desk-quest-check ${
                            task.completed ? 'desk-quest-check--done' : ''
                          }`}
                        >
                          {task.completed ? '✓' : ''}
                        </span>
                        <span className="desk-quest-text">{task.title}</span>
                        <span className="desk-quest-meta">
                          {task.timeBlock && (
                            <span className="desk-time-tag">{task.timeBlock}</span>
                          )}
                          <span
                            className={`desk-priority-dot desk-priority-dot--${task.priority}`}
                            title={`Priority: ${task.priority}`}
                          />
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* Quick Mood Switcher + Lamp + Hardware Link Pill */}
              <div className="desk-controls-strip">
                <div className="desk-mood-bar" aria-label="Quick Mood Switcher">
                  {MOOD_OPTIONS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`desk-mood-btn ${
                        summary.characterMood === m.id ? 'desk-mood-btn--active' : ''
                      }`}
                      onClick={() => void handleQuickMood(m.id)}
                      title={`Set mood: ${m.label}`}
                    >
                      <span>{m.emoji}</span>
                      <span className="desk-mood-label">{m.label}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`desk-mood-btn ${
                      summary.ambient.lampOn ? 'desk-mood-btn--active' : ''
                    }`}
                    onClick={() => void handleToggleLamp()}
                    title="Toggle Desk Lamp"
                  >
                    <span>💡</span>
                    <span className="desk-mood-label">Lamp</span>
                  </button>
                </div>

                <button
                  type="button"
                  className="desk-hw-pill"
                  onClick={() => setHwDrawerOpen((v) => !v)}
                  title="Toggle Hardware Link & Test Buttons"
                >
                  <span className={`desk-hw-dot desk-hw-dot--${wsStatus}`} />
                  <span>
                    HW {wsStatus === 'connected' ? 'LIVE' : wsStatus === 'connecting' ? 'SYNC' : 'OFF'}
                  </span>
                  {summary.lastHardwareEvent && (
                    <span style={{ color: '#9bc4e8' }}>
                      · {summary.lastHardwareEvent.action}{' '}
                      {formatHardwareTime(summary.lastHardwareEvent.timestamp)}
                    </span>
                  )}
                  <span>{hwDrawerOpen ? '▾' : '▸'}</span>
                </button>
              </div>

              {hwDrawerOpen && (
                <div className="desk-hw-drawer">
                  <span className="desk-hw-drawer__label">TEST GPIO / ESP32:</span>
                  <button
                    type="button"
                    className="desk-hw-test-btn"
                    disabled={hwBusy}
                    onClick={() => void handleTriggerHardware('complete_top_task')}
                  >
                    ✓ Top Quest
                  </button>
                  <button
                    type="button"
                    className="desk-hw-test-btn"
                    disabled={hwBusy}
                    onClick={() => void handleTriggerHardware('toggle_pomodoro')}
                  >
                    ⏱ Pomodoro
                  </button>
                  <button
                    type="button"
                    className="desk-hw-test-btn"
                    disabled={hwBusy}
                    onClick={() => void handleTriggerHardware('cycle_mood')}
                  >
                    ✨ Mood
                  </button>
                  <button
                    type="button"
                    className="desk-hw-test-btn"
                    disabled={hwBusy}
                    onClick={() => void handleTriggerHardware('toggle_lamp')}
                  >
                    💡 Lamp
                  </button>
                  <button
                    type="button"
                    className="desk-hw-test-btn"
                    disabled={hwBusy}
                    onClick={() => void handleTriggerHardware('ping')}
                  >
                    📡 Ping
                  </button>
                </div>
              )}
            </section>

            {/* BOTTOM GBA DIALOGUE BOX */}
            <section className="desk-dialogue-box" aria-live="polite">
              <div className="desk-dialogue-top">
                <span className="desk-dialogue-speaker">
                  💬 {summary.appearance.name}
                </span>
                <div className="desk-quick-asks">
                  <button
                    type="button"
                    className="desk-ask-chip"
                    disabled={assistantBusy}
                    onClick={() => void handleQuickAsk('briefing')}
                  >
                    Briefing
                  </button>
                  <button
                    type="button"
                    className="desk-ask-chip"
                    disabled={assistantBusy}
                    onClick={() => void handleQuickAsk('next')}
                  >
                    Next Step
                  </button>
                  <button
                    type="button"
                    className="desk-ask-chip"
                    disabled={assistantBusy}
                    onClick={() => void handleQuickAsk('motivate')}
                  >
                    Motivate
                  </button>
                </div>
              </div>

              <div
                className="desk-dialogue-text"
                onClick={() => {
                  if (isTyping) setTypedLine(fullLine);
                }}
              >
                {typedLine}
                {!isTyping && <span className="desk-caret">▼</span>}
              </div>

              <form className="desk-chat-form" onSubmit={(e) => void handleChatSubmit(e)}>
                <input
                  type="text"
                  className="desk-chat-input"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={`Ask ${summary.appearance.name} anything...`}
                  disabled={assistantBusy}
                />
                <button
                  type="submit"
                  className="desk-touch-btn desk-touch-btn--primary"
                  disabled={assistantBusy || !chatInput.trim()}
                >
                  Send
                </button>
              </form>
            </section>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default DeskOsView;
