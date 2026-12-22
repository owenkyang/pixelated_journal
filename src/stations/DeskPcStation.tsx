import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CharacterAppearance, MoodType, TaskItem } from '../../shared/types';
import { renderCharacterPortrait } from '../game/sprites';
import { GbaWindow } from '../components/GbaWindow';
import { PixelButton } from '../components/PixelButton';

export interface DeskPcStationProps {
  tasks: TaskItem[];
  appearance: CharacterAppearance;
  mood: MoodType;
  onAddTask: (t: { title: string; priority: TaskItem['priority']; timeBlock?: string }) => Promise<void>;
  onToggleTask: (id: string, completed: boolean) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  onChat: (message: string) => Promise<{ reply: string; providerUsed: string }>;
  onOpenDeskOs: () => void;
  onClose: () => void;
}

interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  provider?: string;
  timestamp: string;
}

const PRIORITY_META: Record<
  TaskItem['priority'],
  { label: string; bg: string; color: string; dot: string; rank: number }
> = {
  high: { label: 'HIGH', bg: '#fde2e4', color: '#9f2634', dot: '#e04f5f', rank: 0 },
  medium: { label: 'MED', bg: '#fdf0d5', color: '#8f5b10', dot: '#e8a234', rank: 1 },
  low: { label: 'LOW', bg: '#dff3ea', color: '#21694d', dot: '#3f9b86', rank: 2 },
};

const QUICK_PROMPTS = [
  'Prioritize my day',
  'Give me a pep talk',
  'Summarize my mood',
  'Suggest a 25-minute focus sprint',
];

function buildSmartBriefing(
  tasks: TaskItem[],
  name: string,
  mood: MoodType
): string {
  const remaining = tasks.filter((t) => !t.completed);
  const completed = tasks.length - remaining.length;
  const highPriority = remaining.filter((t) => t.priority === 'high');
  const nextTask = highPriority[0] || remaining[0];

  if (tasks.length === 0) {
    return `Welcome to your PC, ${name}! Your quest log is wide open today — add 2–3 meaningful quests to kick off a calm, focused flow.`;
  }
  if (remaining.length === 0) {
    return `Incredible work, ${name}! All ${tasks.length} quests are cleared today. You're feeling ${mood} — take a well-earned breather or log a quick reflection in your journal.`;
  }
  const timeHint = nextTask?.timeBlock ? ` (slotted around ${nextTask.timeBlock})` : '';
  return `Hey ${name}! You've cleared ${completed}/${tasks.length} quests so far while feeling ${mood}. Best next move: "${nextTask.title}"${timeHint}${
    highPriority.length > 0 ? ' — it is top priority.' : '.'
  }`;
}

export const DeskPcStation: React.FC<DeskPcStationProps> = ({
  tasks,
  appearance,
  mood,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onChat,
  onOpenDeskOs,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'tasks' | 'assistant'>('tasks');
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskItem['priority']>('medium');
  const [timeBlock, setTimeBlock] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'done'>('all');
  const [submittingTask, setSubmittingTask] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: buildSmartBriefing(tasks, appearance.name || 'Friend', mood),
      provider: 'briefing',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const portraitRef = useRef<HTMLCanvasElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const completedCount = useMemo(() => tasks.filter((t) => t.completed).length, [tasks]);
  const totalCount = tasks.length;
  const progressPct = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);

  const sortedTasks = useMemo(() => {
    return [...tasks]
      .filter((t) => {
        if (filter === 'active') return !t.completed;
        if (filter === 'done') return t.completed;
        return true;
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        const pDiff = PRIORITY_META[a.priority].rank - PRIORITY_META[b.priority].rank;
        if (pDiff !== 0) return pDiff;
        return (a.timeBlock || '99:99').localeCompare(b.timeBlock || '99:99');
      });
  }, [tasks, filter]);

  const liveBriefing = useMemo(
    () => buildSmartBriefing(tasks, appearance.name || 'Friend', mood),
    [tasks, appearance.name, mood]
  );

  // Animate pixel character portrait inside assistant header
  useEffect(() => {
    if (activeTab !== 'assistant') return;
    let frame = 0;
    const draw = () => {
      if (!portraitRef.current) return;
      try {
        renderCharacterPortrait(portraitRef.current, appearance, mood, frame);
      } catch {
        // Safe fallback if canvas context unavailable
      }
    };
    draw();
    const id = window.setInterval(() => {
      frame = (frame + 1) % 60;
      draw();
    }, 360);
    return () => window.clearInterval(id);
  }, [activeTab, appearance, mood]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activeTab]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2200);
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || submittingTask) return;
    setSubmittingTask(true);
    try {
      await onAddTask({
        title: trimmed,
        priority,
        timeBlock: timeBlock.trim() || undefined,
      });
      setTitle('');
      setTimeBlock('');
      showToast('New quest logged!');
    } finally {
      setSubmittingTask(false);
    }
  };

  const handleToggle = async (task: TaskItem) => {
    const nextCompleted = !task.completed;
    await onToggleTask(task.id, nextCompleted);
    if (nextCompleted) {
      showToast(`Quest cleared! +10 XP`);
    }
  };

  const sendPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || chatBusy) return;
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: trimmed, timestamp: nowLabel },
    ]);
    setChatInput('');
    setChatBusy(true);
    try {
      const res = await onChat(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          provider: res.providerUsed,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: 'Hmm, my PC link hiccuped! Try again in a moment, or check Assistant Settings.',
          provider: 'offline',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setChatBusy(false);
    }
  };

  return (
    <GbaWindow
      title="SANCTUARY DESK PC"
      subtitle="Daily quests, smart briefing & personal AI companion"
      icon="🖥️"
      size="lg"
      onClose={onClose}
      headerActions={
        <PixelButton variant="secondary" size="sm" onClick={onOpenDeskOs}>
          📟 Desk OS
        </PixelButton>
      }
    >
      {/* Top Tab Bar & Toast */}
      <div
        className="gba-tabs"
        style={{ justifyContent: 'space-between', alignItems: 'center' }}
      >
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <PixelButton
            variant={activeTab === 'tasks' ? 'primary' : 'secondary'}
            active={activeTab === 'tasks'}
            onClick={() => setActiveTab('tasks')}
          >
            ✅ Daily Tasks ({completedCount}/{totalCount})
          </PixelButton>
          <PixelButton
            variant={activeTab === 'assistant' ? 'primary' : 'secondary'}
            active={activeTab === 'assistant'}
            onClick={() => setActiveTab('assistant')}
          >
            💬 Assistant & Briefing
          </PixelButton>
        </div>

        {toast ? (
          <span
            className="gba-badge"
            style={{ background: '#d7f4ec', color: '#175a4e', borderColor: '#2e8f85', fontSize: 9 }}
          >
            ★ {toast}
          </span>
        ) : (
          <span className="gba-badge" style={{ background: '#e5eef9', color: '#2b4061' }}>
            MOOD: {mood.toUpperCase()}
          </span>
        )}
      </div>

      {activeTab === 'tasks' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Quest Progress Banner */}
          <div className="gba-card" style={{ background: 'linear-gradient(180deg, #ffffff 0%, #eaf2fb 100%)' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 8,
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--st-font-pixel)',
                  fontSize: 10,
                  color: '#1a2436',
                }}
              >
                {completedCount}/{totalCount} quests done today!
              </span>
              <span className="gba-badge" style={{ background: '#daf4ee', color: '#1b6055', borderColor: '#2e8f85' }}>
                {progressPct}% COMPLETE
              </span>
            </div>
            <div className="gba-progress" aria-label={`Task progress ${progressPct}%`}>
              <div className="gba-progress__fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>

          {/* Add Task Form */}
          <form
            onSubmit={handleAddTask}
            className="gba-card"
            style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            <span className="gba-section-label">Add New Quest</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                className="gba-input"
                style={{ flex: '1 1 240px' }}
                placeholder="What do you want to accomplish today?"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <input
                className="gba-input"
                style={{ width: 112 }}
                placeholder="09:00"
                title="Optional time block (e.g. 09:00)"
                value={timeBlock}
                onChange={(e) => setTimeBlock(e.target.value)}
              />
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#56647a' }}>Priority:</span>
                {(['low', 'medium', 'high'] as const).map((p) => {
                  const meta = PRIORITY_META[p];
                  const active = priority === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPriority(p)}
                      className="gba-chip"
                      style={{
                        background: active ? meta.bg : '#f7fafe',
                        borderColor: active ? meta.dot : '#a8bdd6',
                        color: active ? meta.color : '#425570',
                        padding: '4px 9px',
                      }}
                    >
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          background: meta.dot,
                          display: 'inline-block',
                        }}
                      />
                      {meta.label}
                    </button>
                  );
                })}
              </div>

              <PixelButton
                type="submit"
                variant="primary"
                size="sm"
                disabled={!title.trim() || submittingTask}
              >
                {submittingTask ? 'Adding...' : '+ Add Quest'}
              </PixelButton>
            </div>
          </form>

          {/* Filter Pills */}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {(['all', 'active', 'done'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`gba-chip ${filter === f ? 'gba-chip--active' : ''}`}
                style={{ textTransform: 'capitalize', padding: '4px 10px' }}
              >
                {f}
              </button>
            ))}
          </div>

          {/* Task List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {sortedTasks.length === 0 ? (
              <div
                className="gba-card gba-card--inset"
                style={{ textAlign: 'center', padding: 24, color: '#5c6980', fontSize: 13.5 }}
              >
                {totalCount === 0
                  ? 'No quests yet! Add your first task above to start the day.'
                  : 'No tasks match this filter.'}
              </div>
            ) : (
              sortedTasks.map((task) => {
                const meta = PRIORITY_META[task.priority];
                return (
                  <div
                    key={task.id}
                    className="gba-card"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 11,
                      padding: '10px 12px',
                      background: task.completed ? '#eef3fa' : '#ffffff',
                      opacity: task.completed ? 0.8 : 1,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggle(task)}
                      aria-label={task.completed ? 'Mark incomplete' : 'Mark complete'}
                      style={{
                        width: 24,
                        height: 24,
                        flexShrink: 0,
                        borderRadius: 5,
                        border: '2px solid #233044',
                        background: task.completed
                          ? 'linear-gradient(180deg, #42ad9f 0%, #2b8a80 100%)'
                          : '#ffffff',
                        color: '#ffffff',
                        fontWeight: 800,
                        fontSize: 14,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: task.completed
                          ? 'inset 0 -2px 0 #1d645d'
                          : '0 2px 0 #a3b7cf',
                      }}
                    >
                      {task.completed ? '✓' : ''}
                    </button>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 600,
                          color: task.completed ? '#6c788e' : '#1e2636',
                          textDecoration: task.completed ? 'line-through' : 'none',
                          wordBreak: 'break-word',
                        }}
                      >
                        {task.title}
                      </div>
                      <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                        <span
                          className="gba-badge"
                          style={{
                            background: meta.bg,
                            color: meta.color,
                            borderColor: meta.dot,
                          }}
                        >
                          {meta.label}
                        </span>
                        {task.timeBlock ? (
                          <span className="gba-badge" style={{ background: '#e8effa', color: '#2b4a78' }}>
                            🕒 {task.timeBlock}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <PixelButton
                      variant="ghost"
                      size="sm"
                      onClick={() => onDeleteTask(task.id)}
                      title="Delete task"
                      aria-label={`Delete ${task.title}`}
                    >
                      🗑
                    </PixelButton>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        /* Assistant Briefing & Chat Tab */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Smart Daily Briefing Box */}
          <div
            className="gba-dialogue"
            style={{ display: 'flex', gap: 14, alignItems: 'center' }}
          >
            <div
              style={{
                width: 82,
                height: 82,
                flexShrink: 0,
                borderRadius: 8,
                border: '2px solid #233044',
                background: 'linear-gradient(180deg, #2d4670 0%, #4e7bb0 55%, #9ec7e8 100%)',
                boxShadow: 'inset 0 1.5px 0 rgba(231,240,248,0.5), 0 3px 6px rgba(18,28,46,0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              <canvas
                ref={portraitRef}
                width={96}
                height={96}
                className="pixelated"
                style={{ width: 80, height: 80 }}
              />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
                <span
                  className="gba-badge"
                  style={{
                    background: 'linear-gradient(180deg, #3a547b 0%, #243652 100%)',
                    color: '#fff',
                    borderColor: '#1b2434',
                  }}
                >
                  DAILY BRIEFING
                </span>
                <span style={{ fontSize: 12, color: '#536782' }}>
                  {completedCount}/{totalCount} quests done
                </span>
              </div>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: '#1a2436' }}>
                {liveBriefing}
              </p>
            </div>
          </div>

          {/* Quick Prompt Chips */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="gba-chip"
                disabled={chatBusy}
                onClick={() => sendPrompt(prompt)}
              >
                ✦ {prompt}
              </button>
            ))}
          </div>

          {/* Chat Dialogue History */}
          <div
            className="gba-card gba-card--inset"
            style={{
              height: 250,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              padding: 12,
            }}
          >
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  style={{
                    alignSelf: isUser ? 'flex-end' : 'flex-start',
                    maxWidth: '84%',
                    background: isUser ? '#2f4562' : '#fffdf7',
                    color: isUser ? '#fffdf7' : '#1e2636',
                    border: '2px solid #1b2230',
                    borderRadius: 6,
                    padding: '9px 12px',
                    boxShadow: '2px 2px 0 rgba(27,34,48,0.18)',
                    fontSize: 13.5,
                    lineHeight: 1.5,
                  }}
                >
                  <div style={{ whiteSpace: 'pre-wrap' }}>{msg.text}</div>
                  <div
                    style={{
                      marginTop: 5,
                      fontSize: 10.5,
                      opacity: 0.72,
                      display: 'flex',
                      gap: 8,
                      justifyContent: isUser ? 'flex-end' : 'space-between',
                    }}
                  >
                    <span>{msg.timestamp}</span>
                    {!isUser && msg.provider ? (
                      <span style={{ textTransform: 'uppercase', fontWeight: 700 }}>
                        via {msg.provider}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
            {chatBusy ? (
              <div
                style={{
                  alignSelf: 'flex-start',
                  background: '#fffdf7',
                  border: '2px dashed #4e637d',
                  borderRadius: 6,
                  padding: '8px 12px',
                  fontSize: 12.5,
                  color: '#4e637d',
                }}
              >
                Thinking... ✦
              </div>
            ) : null}
            <div ref={chatEndRef} />
          </div>

          {/* Chat Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt(chatInput);
            }}
            style={{ display: 'flex', gap: 8 }}
          >
            <input
              className="gba-input"
              placeholder="Ask your sanctuary companion anything..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              disabled={chatBusy}
            />
            <PixelButton
              type="submit"
              variant="primary"
              disabled={!chatInput.trim() || chatBusy}
            >
              Send ▸
            </PixelButton>
          </form>
        </div>
      )}
    </GbaWindow>
  );
};

export default DeskPcStation;
