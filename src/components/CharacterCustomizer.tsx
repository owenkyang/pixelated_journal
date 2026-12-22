import React, { useEffect, useRef, useState } from 'react';
import type { CharacterAppearance, MoodType } from '../../shared/types';
import { renderCharacterPortrait } from '../game/sprites';
import { GbaWindow } from './GbaWindow';
import { PixelButton } from './PixelButton';

export interface CharacterCustomizerProps {
  appearance: CharacterAppearance;
  mood: MoodType;
  onSave: (a: CharacterAppearance) => Promise<void>;
  onClose: () => void;
}

const OWEN_DEFAULT_APPEARANCE: CharacterAppearance = {
  name: 'Owen',
  skinTone: '#e6b995',
  hairStyle: 'curtains',
  hairColor: '#1b1d24',
  shirtColor: '#1f232b',
  pantsColor: '#2d3748',
  accentColor: '#d93d46',
};

const SKIN_TONES = [
  { label: 'Porcelain', value: '#fce3cc' },
  { label: 'Peach', value: '#f3c6a5' },
  { label: 'Warm Neutral', value: '#e6b995' },
  { label: 'Warm Tan', value: '#dfa47a' },
  { label: 'Amber', value: '#bd7c52' },
  { label: 'Chestnut', value: '#8d5536' },
  { label: 'Espresso', value: '#5c3622' },
];

const HAIR_STYLES: Array<{ id: CharacterAppearance['hairStyle']; label: string; icon: string }> = [
  { id: 'curtains', label: 'Middle Part', icon: '🌊' },
  { id: 'spiky', label: 'Spiky', icon: '⚡' },
  { id: 'bob', label: 'Bob', icon: '🌿' },
  { id: 'long', label: 'Long', icon: '✨' },
  { id: 'cap', label: 'Trainer Cap', icon: '🧢' },
];

const HAIR_COLORS = [
  '#1b1d24',
  '#232634',
  '#4e3222',
  '#8c4f2b',
  '#c98c3a',
  '#c9483b',
  '#4f6d9a',
  '#6e508c',
  '#d8dde8',
];

const SHIRT_COLORS = [
  '#1f232b',
  '#f0f0f3',
  '#d85a4a',
  '#3f9b86',
  '#456ba8',
  '#e0a23b',
  '#7c5899',
  '#4b5568',
  '#e07a9a',
  '#5d8a52',
];

const PANTS_COLORS = [
  '#2d3748',
  '#2f3b52',
  '#3c4a63',
  '#5a493a',
  '#2b2e38',
  '#46635c',
  '#6b5548',
];

const ACCENT_COLORS = [
  '#d93d46',
  '#f4c95d',
  '#f27457',
  '#63d2b4',
  '#78a8f5',
  '#f28ab2',
  '#ffffff',
];

const PREVIEW_MOODS: Array<{ id: MoodType; label: string; emoji: string }> = [
  { id: 'happy', label: 'Happy', emoji: '😊' },
  { id: 'cozy', label: 'Cozy', emoji: '☕' },
  { id: 'focused', label: 'Focused', emoji: '🎯' },
  { id: 'energized', label: 'Energized', emoji: '⚡' },
  { id: 'reflective', label: 'Reflective', emoji: '🌙' },
  { id: 'tired', label: 'Tired', emoji: '💤' },
];

const ColorRow: React.FC<{
  label: string;
  value: string;
  swatches: string[];
  onChange: (val: string) => void;
}> = ({ label, value, swatches, onChange }) => (
  <div>
    <label className="gba-section-label">{label}</label>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, alignItems: 'center' }}>
      {swatches.map((hex) => {
        const selected = value.toLowerCase() === hex.toLowerCase();
        return (
          <button
            key={hex}
            type="button"
            title={hex}
            onClick={() => onChange(hex)}
            style={{
              width: 28,
              height: 28,
              borderRadius: 6,
              background: hex,
              border: selected ? '2.5px solid #1b2434' : '2px solid #8ea4bf',
              boxShadow: selected
                ? '0 0 0 2px #f8fbff, 0 0 0 4px #38b2c4'
                : 'inset 0 -2px 0 rgba(0,0,0,0.22), inset 0 1px 0 rgba(255,255,255,0.35)',
              cursor: 'pointer',
              padding: 0,
              transform: selected ? 'scale(1.08)' : 'none',
            }}
            aria-label={`${label} ${hex}`}
          />
        );
      })}
      <label
        title="Pick custom color"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          padding: '3px 8px',
          borderRadius: 6,
          border: '1.5px dashed #7f97b5',
          background: '#f5f9fe',
          color: '#2d3f59',
          fontSize: 11,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{ width: 18, height: 18, border: 'none', padding: 0, background: 'transparent', cursor: 'pointer' }}
        />
        <span>Custom</span>
      </label>
    </div>
  </div>
);

export const CharacterCustomizer: React.FC<CharacterCustomizerProps> = ({
  appearance,
  mood,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<CharacterAppearance>({ ...appearance });
  const [previewMood, setPreviewMood] = useState<MoodType>(mood);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    setDraft({ ...appearance });
  }, [appearance]);

  useEffect(() => {
    let frame = 0;
    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      try {
        renderCharacterPortrait(canvas, draft, previewMood, frame);
      } catch {
        // Guard against unexpected canvas errors
      }
    };
    render();
    const timer = window.setInterval(() => {
      frame = (frame + 1) % 60;
      render();
    }, 320);
    return () => window.clearInterval(timer);
  }, [draft, previewMood]);

  const handleRandomize = () => {
    const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
    setDraft((prev) => ({
      ...prev,
      skinTone: pick(SKIN_TONES).value,
      hairStyle: pick(HAIR_STYLES).id,
      hairColor: pick(HAIR_COLORS),
      shirtColor: pick(SHIRT_COLORS),
      pantsColor: pick(PANTS_COLORS),
      accentColor: pick(ACCENT_COLORS),
    }));
  };

  const handleSave = async () => {
    const trimmedName = draft.name.trim() || 'Owen';
    setSaving(true);
    setError(null);
    try {
      await onSave({ ...draft, name: trimmedName });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save character');
    } finally {
      setSaving(false);
    }
  };

  return (
    <GbaWindow
      title="TRAINER CARD & WARDROBE"
      subtitle="Customize your pixel sanctuary avatar"
      icon="🧢"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <div style={{ display: 'flex', gap: 8 }}>
            <PixelButton variant="secondary" size="sm" onClick={handleRandomize}>
              🎲 Randomize
            </PixelButton>
            <PixelButton
              variant="ghost"
              size="sm"
              onClick={() => setDraft({ ...OWEN_DEFAULT_APPEARANCE })}
              title="Reset to Owen's default look"
            >
              ↺ Reset
            </PixelButton>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {error ? (
              <span style={{ color: '#c43a49', fontSize: 12, fontWeight: 600 }}>{error}</span>
            ) : null}
            <PixelButton variant="secondary" onClick={onClose}>
              Cancel
            </PixelButton>
            <PixelButton variant="primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving...' : 'Save Avatar'}
            </PixelButton>
          </div>
        </>
      }
    >
      <div className="gba-grid-sidebar" style={{ alignItems: 'start' }}>
        {/* Left Live DS Trainer Pedestal Card */}
        <div
          className="gba-card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
            background: 'linear-gradient(180deg, #ffffff 0%, #eaf1fa 58%, #dde7f4 100%)',
            borderColor: '#7f99b8',
          }}
        >
          <span
            className="gba-badge"
            style={{
              background: 'linear-gradient(180deg, #3a547b 0%, #243652 100%)',
              color: '#f8fbff',
              borderColor: '#1b2434',
            }}
          >
            ✦ DS PORTRAIT PREVIEW
          </span>

          <div
            style={{
              position: 'relative',
              width: 204,
              height: 204,
              borderRadius: 10,
              border: '2.5px solid #233044',
              background:
                'radial-gradient(ellipse at 50% 82%, rgba(114, 214, 232, 0.42) 0%, rgba(56, 118, 178, 0.14) 44%, transparent 68%), linear-gradient(180deg, #273c61 0%, #3d6394 48%, #77a8d4 82%, #b9daf2 100%)',
              boxShadow:
                'inset 0 2px 0 rgba(231, 240, 248, 0.55), inset 0 -3px 0 rgba(27, 36, 52, 0.35), 0 6px 14px rgba(18, 28, 46, 0.24)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
            }}
          >
            {/* Subtle Gen 4 DS Trainer Pedestal Ring */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                bottom: 10,
                width: 148,
                height: 26,
                borderRadius: '50%',
                background: 'radial-gradient(ellipse at center, rgba(235, 248, 255, 0.65) 0%, rgba(102, 212, 228, 0.25) 60%, transparent 100%)',
                border: '1.5px solid rgba(231, 240, 248, 0.45)',
              }}
            />
            <canvas
              ref={canvasRef}
              width={192}
              height={192}
              className="pixelated"
              style={{ position: 'relative', zIndex: 1, width: 192, height: 192 }}
            />
          </div>

          <div style={{ textAlign: 'center' }}>
            <div
              style={{
                fontFamily: 'var(--st-font-pixel)',
                fontSize: 12,
                color: '#1a2436',
                marginBottom: 4,
              }}
            >
              {draft.name.trim() || 'Trainer'}
            </div>
            <div style={{ fontSize: 12, color: '#536782' }}>
              Style:{' '}
              <strong style={{ color: '#243652' }}>
                {HAIR_STYLES.find((s) => s.id === draft.hairStyle)?.label || draft.hairStyle}
              </strong>
            </div>
            <p
              style={{
                margin: '6px 0 0',
                fontSize: 11,
                lineHeight: 1.4,
                color: '#536782',
                maxWidth: 215,
              }}
            >
              Middle Part includes Owen&apos;s silver hoop earrings, watch &amp; chest emblem.
            </p>
          </div>

          <div style={{ width: '100%' }}>
            <span className="gba-section-label" style={{ textAlign: 'center' }}>
              Test Expression
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 5 }}>
              {PREVIEW_MOODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPreviewMood(m.id)}
                  className={`gba-chip ${previewMood === m.id ? 'gba-chip--active' : ''}`}
                  style={{ justifyContent: 'center', padding: '4px 6px', fontSize: 11 }}
                >
                  <span>{m.emoji}</span>
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Controls */}
        <div className="gba-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label className="gba-section-label" htmlFor="char-name-input">
              Character Name
            </label>
            <input
              id="char-name-input"
              className="gba-input"
              maxLength={24}
              value={draft.name}
              onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Enter your name..."
            />
          </div>

          <div>
            <label className="gba-section-label">Hair Style</label>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))',
                gap: 8,
              }}
            >
              {HAIR_STYLES.map((style) => (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, hairStyle: style.id }))}
                  className={`gba-chip ${draft.hairStyle === style.id ? 'gba-chip--active' : ''}`}
                  style={{ flexDirection: 'column', padding: '8px 6px', gap: 3, textAlign: 'center' }}
                >
                  <span style={{ fontSize: 16 }}>{style.icon}</span>
                  <span>{style.label}</span>
                </button>
              ))}
            </div>
          </div>

          <ColorRow
            label="Skin Tone"
            value={draft.skinTone}
            swatches={SKIN_TONES.map((s) => s.value)}
            onChange={(skinTone) => setDraft((prev) => ({ ...prev, skinTone }))}
          />

          <ColorRow
            label="Hair Color"
            value={draft.hairColor}
            swatches={HAIR_COLORS}
            onChange={(hairColor) => setDraft((prev) => ({ ...prev, hairColor }))}
          />

          <ColorRow
            label="Hoodie / Shirt Color"
            value={draft.shirtColor}
            swatches={SHIRT_COLORS}
            onChange={(shirtColor) => setDraft((prev) => ({ ...prev, shirtColor }))}
          />

          <ColorRow
            label="Pants Color"
            value={draft.pantsColor}
            swatches={PANTS_COLORS}
            onChange={(pantsColor) => setDraft((prev) => ({ ...prev, pantsColor }))}
          />

          <ColorRow
            label="Accent Color (Chest Emblem / Cap Trim)"
            value={draft.accentColor}
            swatches={ACCENT_COLORS}
            onChange={(accentColor) => setDraft((prev) => ({ ...prev, accentColor }))}
          />
        </div>
      </div>
    </GbaWindow>
  );
};

export default CharacterCustomizer;
