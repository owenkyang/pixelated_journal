import React, { useState } from 'react';
import type { AmbientState, MoodCheckIn, MoodType, TimeOfDay } from '../../shared/types';
import { GbaWindow } from '../components/GbaWindow';
import { PixelButton } from '../components/PixelButton';

export interface BedStationProps {
  checkIns: MoodCheckIn[];
  ambient: AmbientState;
  onLogMood: (m: { mood: MoodType; energy: number; note: string }) => Promise<void>;
  onUpdateAmbient: (patch: Partial<AmbientState>) => Promise<void>;
  onClose: () => void;
}

const MOODS: Array<{
  id: MoodType;
  label: string;
  emoji: string;
  desc: string;
  bg: string;
  border: string;
}> = [
  { id: 'energized', label: 'Energized', emoji: '⚡', desc: 'Ready to build & explore', bg: '#dff7e6', border: '#3ca674' },
  { id: 'cozy', label: 'Cozy', emoji: '☕', desc: 'Warm, calm & grounded', bg: '#f8ead8', border: '#cf8c4e' },
  { id: 'focused', label: 'Focused', emoji: '🎯', desc: 'Locked into deep flow', bg: '#dceefb', border: '#4682b4' },
  { id: 'happy', label: 'Happy', emoji: '😊', desc: 'Lighthearted & grateful', bg: '#fff3c4', border: '#d9a426' },
  { id: 'reflective', label: 'Reflective', emoji: '🌙', desc: 'Thoughtful & unhurried', bg: '#eae2fb', border: '#7b63b8' },
  { id: 'tired', label: 'Tired', emoji: '💤', desc: 'Time to rest & recharge', bg: '#e6eaf0', border: '#6c7a91' },
];

const TIME_SLOTS: Array<{
  id: TimeOfDay;
  label: string;
  icon: string;
  gradient: string;
  textColor: string;
}> = [
  {
    id: 'auto',
    label: 'Auto Clock',
    icon: '🕒',
    gradient: 'linear-gradient(135deg, #b8daf5 0%, #f5cfa0 50%, #3d4b7a 100%)',
    textColor: '#1e2636',
  },
  {
    id: 'morning',
    label: 'Morning',
    icon: '🌅',
    gradient: 'linear-gradient(135deg, #ffe7b8 0%, #a8dcf5 100%)',
    textColor: '#1e2636',
  },
  {
    id: 'afternoon',
    label: 'Afternoon',
    icon: '☀️',
    gradient: 'linear-gradient(135deg, #8fd3f4 0%, #f6e3a1 100%)',
    textColor: '#1e2636',
  },
  {
    id: 'evening',
    label: 'Evening',
    icon: '🌇',
    gradient: 'linear-gradient(135deg, #f0956a 0%, #7d5c91 100%)',
    textColor: '#ffffff',
  },
  {
    id: 'night',
    label: 'Night',
    icon: '🌌',
    gradient: 'linear-gradient(135deg, #1d2848 0%, #37436e 100%)',
    textColor: '#ffffff',
  },
];

function formatCheckInTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const BedStation: React.FC<BedStationProps> = ({
  checkIns,
  ambient,
  onLogMood,
  onUpdateAmbient,
  onClose,
}) => {
  const latest = checkIns[0];
  const [mood, setMood] = useState<MoodType>(latest?.mood || 'cozy');
  const [energy, setEnergy] = useState<number>(latest?.energy || 3);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await onLogMood({ mood, energy, note: note.trim() });
      setNote('');
      setSavedBanner(true);
      window.setTimeout(() => setSavedBanner(false), 2400);
    } finally {
      setSaving(false);
    }
  };

  return (
    <GbaWindow
      title="REST & MOOD CHECK-IN"
      subtitle="Check in with yourself & shift your room's time of day"
      icon="🛏️"
      size="lg"
      onClose={onClose}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Immediate Room Time-of-Day Switcher */}
        <div className="gba-card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 8,
            }}
          >
            <span className="gba-section-label" style={{ margin: 0 }}>
              Room Lighting & Time of Day
            </span>
            <span className="gba-badge" style={{ background: '#e8effa', color: '#2b4a78' }}>
              NOW: {ambient.timeOfDay.toUpperCase()}
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
              gap: 8,
            }}
          >
            {TIME_SLOTS.map((slot) => {
              const active = ambient.timeOfDay === slot.id;
              return (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => onUpdateAmbient({ timeOfDay: slot.id })}
                  style={{
                    padding: '10px 8px',
                    borderRadius: 5,
                    background: slot.gradient,
                    color: slot.textColor,
                    border: active ? '3px solid #1b2230' : '2px solid rgba(27,34,48,0.35)',
                    boxShadow: active ? '0 0 0 2px #fffdf7, 0 3px 0 #1b2230' : 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 4,
                    fontWeight: 700,
                    fontSize: 12,
                  }}
                >
                  <span style={{ fontSize: 18 }}>{slot.icon}</span>
                  <span>{slot.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="gba-grid-2" style={{ alignItems: 'start' }}>
          {/* Left: Log Mood Form */}
          <form
            onSubmit={handleSubmit}
            className="gba-card"
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <span className="gba-section-label">How are you feeling right now?</span>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              {MOODS.map((m) => {
                const selected = mood === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMood(m.id)}
                    style={{
                      textAlign: 'left',
                      padding: '9px 10px',
                      borderRadius: 5,
                      background: m.bg,
                      border: selected ? `2.5px solid #1b2230` : `2px solid ${m.border}55`,
                      boxShadow: selected ? `2px 3px 0 ${m.border}` : 'none',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
                      <span style={{ fontSize: 17 }}>{m.emoji}</span>
                      <span>{m.label}</span>
                    </div>
                    <div style={{ fontSize: 11, color: '#4d5b72', marginTop: 2 }}>{m.desc}</div>
                  </button>
                );
              })}
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span className="gba-section-label" style={{ margin: 0 }}>
                  Energy Battery
                </span>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#2f4562' }}>{energy} / 5</span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                {[1, 2, 3, 4, 5].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setEnergy(lvl)}
                    style={{
                      flex: 1,
                      height: 30,
                      borderRadius: 6,
                      border: '2px solid #233044',
                      background: lvl <= energy
                        ? 'linear-gradient(180deg, #42ad9f 0%, #2a877d 100%)'
                        : '#e6eff9',
                      color: lvl <= energy ? '#ffffff' : '#566a85',
                      fontFamily: 'var(--st-font-pixel)',
                      fontSize: 10,
                      cursor: 'pointer',
                    }}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="gba-section-label" htmlFor="bed-mood-note">
                Short Check-In Note
              </label>
              <textarea
                id="bed-mood-note"
                className="gba-textarea"
                style={{ minHeight: 68 }}
                placeholder="What's on your mind right now? (optional)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              {savedBanner ? (
                <span className="gba-badge" style={{ background: '#d7f3e3', color: '#1d6145' }}>
                  ✓ Mood logged!
                </span>
              ) : (
                <span style={{ fontSize: 11.5, color: '#5c6a80' }}>
                  Updates your pixel avatar expression
                </span>
              )}
              <PixelButton type="submit" variant="primary" disabled={saving}>
                {saving ? 'Logging...' : 'Log Check-In'}
              </PixelButton>
            </div>
          </form>

          {/* Right: Recent Mood Timeline */}
          <div className="gba-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="gba-section-label" style={{ margin: 0 }}>
                Recent Mood Timeline
              </span>
              <span className="gba-badge">{checkIns.length} LOGS</span>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                maxHeight: 360,
                overflowY: 'auto',
                paddingRight: 2,
              }}
            >
              {checkIns.length === 0 ? (
                <div
                  className="gba-card--inset"
                  style={{ padding: 20, borderRadius: 5, textAlign: 'center', fontSize: 13, color: '#5c6a80' }}
                >
                  No check-ins yet. Log your first mood pulse on the left!
                </div>
              ) : (
                checkIns.map((entry) => {
                  const meta = MOODS.find((m) => m.id === entry.mood);
                  return (
                    <div
                      key={entry.id}
                      style={{
                        padding: '9px 11px',
                        borderRadius: 7,
                        background: '#ffffff',
                        border: '1.5px solid #bfd0e4',
                        borderLeft: `5px solid ${meta?.border || '#2e8f85'}`,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                          marginBottom: 4,
                        }}
                      >
                        <span style={{ fontWeight: 700, fontSize: 13 }}>
                          {meta?.emoji} {meta?.label || entry.mood}
                        </span>
                        <span style={{ fontSize: 11, color: '#6b778d' }}>
                          {formatCheckInTime(entry.createdAt)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: entry.note ? 5 : 0 }}>
                        <span style={{ fontSize: 11, color: '#5c6a80', fontWeight: 600 }}>Energy:</span>
                        <span style={{ color: '#3f9b86', letterSpacing: 2, fontSize: 12 }}>
                          {'▮'.repeat(Math.max(1, Math.min(5, entry.energy)))}
                          <span style={{ color: '#d8ceb7' }}>
                            {'▮'.repeat(Math.max(0, 5 - entry.energy))}
                          </span>
                        </span>
                      </div>
                      {entry.note ? (
                        <p style={{ margin: 0, fontSize: 12.5, color: '#323e52', lineHeight: 1.45 }}>
                          {entry.note}
                        </p>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </GbaWindow>
  );
};

export default BedStation;
