import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { JournalEntry, MoodType } from '../../shared/types';
import { GbaWindow } from '../components/GbaWindow';
import { PixelButton } from '../components/PixelButton';

export interface JournalStationProps {
  entries: JournalEntry[];
  onSaveEntry: (entry: Omit<JournalEntry, 'id' | 'updatedAt'> & { id?: string }) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
  onClose: () => void;
}

const MOOD_OPTIONS: Array<{ id: MoodType; label: string; emoji: string; bg: string }> = [
  { id: 'happy', label: 'Happy', emoji: '😊', bg: '#fff0c2' },
  { id: 'cozy', label: 'Cozy', emoji: '☕', bg: '#f6e4d2' },
  { id: 'focused', label: 'Focused', emoji: '🎯', bg: '#d8eef9' },
  { id: 'energized', label: 'Energized', emoji: '⚡', bg: '#dff5e1' },
  { id: 'reflective', label: 'Reflective', emoji: '🌙', bg: '#e6e0f8' },
  { id: 'tired', label: 'Tired', emoji: '💤', bg: '#e6eaef' },
];

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Lightweight, safe inline markdown formatter (bold, italic, inline code) */
function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(<code key={key++}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={key++}>{token.slice(1, -1)}</em>);
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

const MarkdownPreview: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let listItems: React.ReactNode[] = [];
  let blockKey = 0;

  const flushList = () => {
    if (listItems.length > 0) {
      elements.push(<ul key={`ul-${blockKey++}`}>{listItems}</ul>);
      listItems = [];
    }
  };

  lines.forEach((rawLine) => {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      flushList();
      return;
    }
    if (line.startsWith('### ')) {
      flushList();
      elements.push(<h3 key={`h3-${blockKey++}`}>{renderInline(line.slice(4))}</h3>);
    } else if (line.startsWith('## ')) {
      flushList();
      elements.push(<h2 key={`h2-${blockKey++}`}>{renderInline(line.slice(3))}</h2>);
    } else if (line.startsWith('# ')) {
      flushList();
      elements.push(<h1 key={`h1-${blockKey++}`}>{renderInline(line.slice(2))}</h1>);
    } else if (line.startsWith('> ')) {
      flushList();
      elements.push(
        <blockquote key={`bq-${blockKey++}`}>{renderInline(line.slice(2))}</blockquote>
      );
    } else if (/^[-*]\s+/.test(line)) {
      listItems.push(
        <li key={`li-${blockKey++}`}>{renderInline(line.replace(/^[-*]\s+/, ''))}</li>
      );
    } else {
      flushList();
      elements.push(<p key={`p-${blockKey++}`}>{renderInline(line)}</p>);
    }
  });
  flushList();

  if (elements.length === 0) {
    return (
      <p style={{ color: '#7a869c', fontStyle: 'italic' }}>
        Start writing your thoughts in Markdown — supports # headings, **bold**, *italic*, `code`, &gt; quotes, and - bullet lists.
      </p>
    );
  }

  return <div className="gba-prose">{elements}</div>;
};

export const JournalStation: React.FC<JournalStationProps> = ({
  entries,
  onSaveEntry,
  onDeleteEntry,
  onClose,
}) => {
  const sortedEntries = useMemo(
    () => [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt)),
    [entries]
  );

  const initial = sortedEntries[0];
  const [selectedId, setSelectedId] = useState<string | undefined>(initial?.id);
  const [date, setDate] = useState(initial?.date || todayIso());
  const [title, setTitle] = useState(initial?.title || '');
  const [content, setContent] = useState(initial?.content || '');
  const [mood, setMood] = useState<MoodType>(initial?.mood || 'cozy');
  const [energy, setEnergy] = useState<number>(initial?.energy || 4);
  const [tagsText, setTagsText] = useState(initial ? initial.tags.join(', ') : 'reflection');
  const [search, setSearch] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const pendingCreateRef = useRef<{
    prevIds: Set<string>;
    date: string;
    title: string;
  } | null>(null);

  useEffect(() => {
    const pending = pendingCreateRef.current;
    if (!pending) return;
    const added = entries.filter((e) => !pending.prevIds.has(e.id));
    if (added.length === 0) return;

    const exact =
      added.find((e) => e.date === pending.date && e.title === pending.title) ||
      [...added].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

    if (exact) {
      setSelectedId(exact.id);
      pendingCreateRef.current = null;
    }
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sortedEntries;
    return sortedEntries.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.content.toLowerCase().includes(q) ||
        e.date.includes(q) ||
        e.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [sortedEntries, search]);

  const loadEntry = (entry: JournalEntry) => {
    pendingCreateRef.current = null;
    setSelectedId(entry.id);
    setDate(entry.date);
    setTitle(entry.title);
    setContent(entry.content);
    setMood(entry.mood);
    setEnergy(entry.energy);
    setTagsText(entry.tags.join(', '));
    setStatusMsg(null);
  };

  const startNewEntry = () => {
    pendingCreateRef.current = null;
    setSelectedId(undefined);
    setDate(todayIso());
    setTitle('');
    setContent('');
    setMood('cozy');
    setEnergy(4);
    setTagsText('');
    setPreviewMode(false);
    setStatusMsg(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    const resolvedDate = date || todayIso();
    const resolvedTitle = title.trim() || `Journal — ${resolvedDate}`;
    const parsedTags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    if (!selectedId) {
      pendingCreateRef.current = {
        prevIds: new Set(entries.map((e) => e.id)),
        date: resolvedDate,
        title: resolvedTitle,
      };
    }

    try {
      await onSaveEntry({
        id: selectedId,
        date: resolvedDate,
        title: resolvedTitle,
        content,
        mood,
        energy,
        tags: parsedTags,
      });
      setStatusMsg('Saved to sanctuary journal ✓');
      window.setTimeout(() => setStatusMsg(null), 2400);
    } catch (err) {
      pendingCreateRef.current = null;
      setStatusMsg(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    await onDeleteEntry(selectedId);
    const remaining = sortedEntries.filter((e) => e.id !== selectedId);
    if (remaining[0]) {
      loadEntry(remaining[0]);
    } else {
      startNewEntry();
    }
  };

  const wordCount = useMemo(() => {
    const trimmed = content.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [content]);

  return (
    <GbaWindow
      title="COZY JOURNAL NOTEBOOK"
      subtitle="Daily reflections, gratitude & markdown logs"
      icon="📓"
      size="xl"
      onClose={onClose}
      headerActions={
        <PixelButton variant="secondary" size="sm" onClick={startNewEntry}>
          + New Page
        </PixelButton>
      }
    >
      <div className="gba-grid-sidebar" style={{ alignItems: 'start' }}>
        {/* Left Sidebar: Search + Entry History */}
        <div className="gba-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div>
            <label className="gba-section-label" htmlFor="journal-search">
              Search Entries ({filteredEntries.length})
            </label>
            <input
              id="journal-search"
              className="gba-input"
              placeholder="Filter by title, tag, text..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 7,
              maxHeight: 450,
              overflowY: 'auto',
              paddingRight: 2,
            }}
          >
            {filteredEntries.length === 0 ? (
              <div style={{ padding: 14, textAlign: 'center', fontSize: 12.5, color: '#6b778d' }}>
                No matching pages found.
              </div>
            ) : (
              filteredEntries.map((entry) => {
                const moodMeta = MOOD_OPTIONS.find((m) => m.id === entry.mood);
                const isSelected = entry.id === selectedId;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => loadEntry(entry)}
                    style={{
                      textAlign: 'left',
                      padding: '9px 10px',
                      borderRadius: 7,
                      border: isSelected ? '2px solid #233044' : '1.5px solid #b8c9de',
                      background: isSelected
                        ? 'linear-gradient(180deg, #eaf8f6 0%, #d8f0ec 100%)'
                        : '#ffffff',
                      boxShadow: isSelected ? '0 2px 0 #2e8f85' : 'none',
                      cursor: 'pointer',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 4,
                        fontSize: 11,
                        color: '#5b687e',
                        fontWeight: 600,
                      }}
                    >
                      <span>{entry.date}</span>
                      <span>
                        {moodMeta?.emoji} {'♥'.repeat(Math.max(1, Math.min(5, entry.energy)))}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: '#1e2636',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {entry.title || 'Untitled Entry'}
                    </div>
                    {entry.tags.length > 0 ? (
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 5 }}>
                        {entry.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            style={{
                              fontSize: 10.5,
                              padding: '1px 6px',
                              borderRadius: 4,
                              background: '#e5eef9',
                              color: '#324868',
                            }}
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Main Notebook Editor */}
        <div className="gba-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ width: 165 }}>
              <label className="gba-section-label" htmlFor="journal-date">
                Date
              </label>
              <input
                id="journal-date"
                type="date"
                className="gba-input"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div style={{ flex: '1 1 220px' }}>
              <label className="gba-section-label" htmlFor="journal-title">
                Page Title
              </label>
              <input
                id="journal-title"
                className="gba-input"
                placeholder="Today's headline or reflection..."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
          </div>

          {/* Mood & Energy Row */}
          <div className="gba-grid-2" style={{ gap: 10 }}>
            <div>
              <span className="gba-section-label">Mood Tag</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {MOOD_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMood(m.id)}
                    className={`gba-chip ${mood === m.id ? 'gba-chip--active' : ''}`}
                    style={{
                      padding: '4px 8px',
                      fontSize: 11.5,
                      background: mood === m.id ? undefined : m.bg,
                    }}
                  >
                    <span>{m.emoji}</span>
                    <span>{m.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="gba-section-label">Energy Level ({energy}/5)</span>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 10px',
                  background: '#eef4fb',
                  border: '1.5px solid #b5c7dd',
                  borderRadius: 6,
                }}
              >
                {[1, 2, 3, 4, 5].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setEnergy(lvl)}
                    aria-label={`Set energy to ${lvl}`}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      fontSize: 20,
                      cursor: 'pointer',
                      padding: '0 2px',
                      color: lvl <= energy ? '#e05858' : '#cbc2ae',
                      transform: lvl <= energy ? 'scale(1.06)' : 'scale(0.95)',
                    }}
                  >
                    ♥
                  </button>
                ))}
                <span style={{ marginLeft: 'auto', fontSize: 11.5, color: '#5c6a80', fontWeight: 600 }}>
                  {energy >= 4 ? 'Recharged' : energy === 3 ? 'Steady' : 'Low Battery'}
                </span>
              </div>
            </div>
          </div>

          {/* Tags & Preview Toggle */}
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 220px' }}>
              <label className="gba-section-label" htmlFor="journal-tags">
                Tags (comma-separated)
              </label>
              <input
                id="journal-tags"
                className="gba-input"
                placeholder="gratitude, ideas, wins, weekend"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: 6 }}>
              <PixelButton
                size="sm"
                variant={!previewMode ? 'primary' : 'secondary'}
                onClick={() => setPreviewMode(false)}
              >
                ✎ Write
              </PixelButton>
              <PixelButton
                size="sm"
                variant={previewMode ? 'primary' : 'secondary'}
                onClick={() => setPreviewMode(true)}
              >
                👁 Preview
              </PixelButton>
            </div>
          </div>

          {/* Markdown Editor or Preview */}
          {previewMode ? (
            <div
              className="gba-card gba-card--inset"
              style={{ minHeight: 220, maxHeight: 310, overflowY: 'auto', background: '#fffef9' }}
            >
              <MarkdownPreview content={content} />
            </div>
          ) : (
            <textarea
              className="gba-textarea"
              style={{
                minHeight: 220,
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, monospace',
                fontSize: 13.5,
                lineHeight: 1.6,
                background: '#fffef9',
              }}
              placeholder="# What happened today?&#10;&#10;- One thing I'm proud of...&#10;- One cozy moment..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
          )}

          {/* Action Bar */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
              paddingTop: 6,
              borderTop: '2px dashed #ded2b7',
            }}
          >
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 12, color: '#5c6a80' }}>
              <span>{wordCount} words</span>
              {statusMsg ? (
                <span style={{ color: '#217052', fontWeight: 700 }}>{statusMsg}</span>
              ) : null}
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              {selectedId ? (
                <PixelButton variant="danger" size="sm" onClick={handleDelete}>
                  Delete
                </PixelButton>
              ) : null}
              <PixelButton variant="primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Saving...' : selectedId ? 'Update Page' : 'Save Page'}
              </PixelButton>
            </div>
          </div>
        </div>
      </div>
    </GbaWindow>
  );
};

export default JournalStation;
