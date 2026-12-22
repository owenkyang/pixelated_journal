import React, { useMemo, useRef, useState } from 'react';
import type { MoodPin } from '../../shared/types';
import { GbaWindow } from '../components/GbaWindow';
import { PixelButton } from '../components/PixelButton';

export interface MoodBoardStationProps {
  pins: MoodPin[];
  onAddPin: (pin: Omit<MoodPin, 'id' | 'createdAt'>) => Promise<void>;
  onUploadImage: (file: File) => Promise<string>;
  onDeletePin: (id: string) => Promise<void>;
  onClose: () => void;
}

type ComposerMode = 'upload' | 'url' | 'quote' | 'color';

const PUSHPIN_COLORS = ['#e05353', '#3f9b86', '#e8b343', '#4f7bd4', '#c967a6'];

const QUOTE_BG_SWATCHES = ['#fff8dc', '#e9f6ef', '#eef2ff', '#fce9ef', '#f5ece0'];

const DEFAULT_PALETTE = ['#e06d53', '#e8b343', '#3f9b86', '#2f4562'];

function parsePaletteHexes(pin: MoodPin): string[] {
  const found = (pin.content || '').match(/#[0-9a-fA-F]{3,8}/g);
  if (found && found.length > 0) return found.slice(0, 6);
  if (pin.color) return [pin.color];
  return ['#3f9b86'];
}

export const MoodBoardStation: React.FC<MoodBoardStationProps> = ({
  pins,
  onAddPin,
  onUploadImage,
  onDeletePin,
  onClose,
}) => {
  const [kindFilter, setKindFilter] = useState<'all' | MoodPin['kind']>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerMode, setComposerMode] = useState<ComposerMode>('upload');

  const [title, setTitle] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [quoteText, setQuoteText] = useState('');
  const [quoteBg, setQuoteBg] = useState(QUOTE_BG_SWATCHES[0]);
  const [paletteColors, setPaletteColors] = useState<string[]>(DEFAULT_PALETTE);
  const [paletteNote, setPaletteNote] = useState('');
  const [tagsInput, setTagsInput] = useState('cozy, inspo');

  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lightboxPin, setLightboxPin] = useState<MoodPin | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    pins.forEach((p) => p.tags.forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [pins]);

  const filteredPins = useMemo(() => {
    return pins.filter((pin) => {
      if (kindFilter !== 'all' && pin.kind !== kindFilter) return false;
      if (tagFilter !== 'all' && !pin.tags.includes(tagFilter)) return false;
      return true;
    });
  }, [pins, kindFilter, tagFilter]);

  const resetComposer = () => {
    setTitle('');
    setImageUrl('');
    setQuoteText('');
    setPaletteNote('');
    setTagsInput('cozy, inspo');
    setError(null);
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const uploadedUrl = await onUploadImage(file);
      setImageUrl(uploadedUrl);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, ''));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedTags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    let pinPayload: Omit<MoodPin, 'id' | 'createdAt'> | null = null;

    if (composerMode === 'upload' || composerMode === 'url') {
      if (!imageUrl.trim()) {
        setError(composerMode === 'upload' ? 'Please upload an image first.' : 'Please enter an image URL.');
        return;
      }
      pinPayload = {
        kind: 'image',
        title: title.trim() || 'Pinned Snapshot',
        content: imageUrl.trim(),
        tags: parsedTags,
      };
    } else if (composerMode === 'quote') {
      if (!quoteText.trim()) {
        setError('Please enter a quote or aesthetic note.');
        return;
      }
      pinPayload = {
        kind: 'quote',
        title: title.trim() || 'Cozy Reminder',
        content: quoteText.trim(),
        color: quoteBg,
        tags: parsedTags,
      };
    } else if (composerMode === 'color') {
      const cleanPalette = paletteColors.filter(Boolean);
      const summary = [cleanPalette.join(' '), paletteNote.trim()].filter(Boolean).join(' · ');
      pinPayload = {
        kind: 'color',
        title: title.trim() || 'Color Palette',
        content: summary,
        color: cleanPalette[0] || '#3f9b86',
        tags: parsedTags,
      };
    }

    if (!pinPayload) return;

    setSubmitting(true);
    try {
      await onAddPin(pinPayload);
      resetComposer();
      setComposerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not pin item');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GbaWindow
      title="COZY CORKBOARD MOOD BOARD"
      subtitle="Pin visual inspiration, snapshots, quotes & color palettes"
      icon="📌"
      size="xl"
      onClose={onClose}
      headerActions={
        <PixelButton
          variant={composerOpen ? 'secondary' : 'primary'}
          size="sm"
          onClick={() => setComposerOpen((v) => !v)}
        >
          {composerOpen ? 'Close Composer' : '+ Pin Item'}
        </PixelButton>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Collapsible Pin Composer */}
        {composerOpen ? (
          <form
            onSubmit={handleSubmit}
            className="gba-card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              background: 'linear-gradient(180deg, #ffffff 0%, #eaf2fb 100%)',
            }}
          >
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(
                [
                  { id: 'upload', label: '📷 Upload Image' },
                  { id: 'url', label: '🔗 Image URL' },
                  { id: 'quote', label: '✍️ Quote Card' },
                  { id: 'color', label: '🎨 Color Palette' },
                ] as const
              ).map((tab) => (
                <PixelButton
                  key={tab.id}
                  size="sm"
                  variant={composerMode === tab.id ? 'primary' : 'secondary'}
                  active={composerMode === tab.id}
                  onClick={() => {
                    setComposerMode(tab.id);
                    setError(null);
                  }}
                >
                  {tab.label}
                </PixelButton>
              ))}
            </div>

            <div className="gba-grid-2" style={{ gap: 10 }}>
              <div>
                <label className="gba-section-label">Pin Title / Caption</label>
                <input
                  className="gba-input"
                  placeholder={
                    composerMode === 'quote'
                      ? 'Attribution or title (e.g. Morning Mantra)'
                      : composerMode === 'color'
                        ? 'Palette Name (e.g. Matcha Rain)'
                        : 'Give your pin a cozy title...'
                  }
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div>
                <label className="gba-section-label">Tags (comma-separated)</label>
                <input
                  className="gba-input"
                  placeholder="desk, ghibli, synth, warm"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                />
              </div>
            </div>

            {composerMode === 'upload' ? (
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => handleFileChange(e.target.files?.[0])}
                />
                <PixelButton
                  variant="secondary"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                >
                  {uploading ? 'Uploading...' : '📁 Choose Local Image'}
                </PixelButton>
                {imageUrl ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img
                      src={imageUrl}
                      alt="Uploaded preview"
                      style={{
                        width: 56,
                        height: 56,
                        objectFit: 'cover',
                        borderRadius: 4,
                        border: '2px solid #1b2230',
                      }}
                    />
                    <span className="gba-badge" style={{ background: '#dcf4e6', color: '#1f6347' }}>
                      ✓ Ready to pin
                    </span>
                  </div>
                ) : (
                  <span style={{ fontSize: 12.5, color: '#5c6a80' }}>
                    Stored locally in your sanctuary `/uploads` folder.
                  </span>
                )}
              </div>
            ) : null}

            {composerMode === 'url' ? (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 280px' }}>
                  <label className="gba-section-label">Image URL</label>
                  <input
                    className="gba-input"
                    placeholder="https://images.unsplash.com/..."
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                  />
                </div>
                {imageUrl.trim() ? (
                  <img
                    src={imageUrl}
                    alt="URL preview"
                    style={{
                      width: 64,
                      height: 64,
                      objectFit: 'cover',
                      borderRadius: 4,
                      border: '2px solid #1b2230',
                      marginTop: 14,
                    }}
                  />
                ) : null}
              </div>
            ) : null}

            {composerMode === 'quote' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <textarea
                  className="gba-textarea"
                  style={{ minHeight: 74, background: quoteBg }}
                  placeholder="Write an inspiring quote, lyric, or reminder..."
                  value={quoteText}
                  onChange={(e) => setQuoteText(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#526076' }}>Card Paper:</span>
                  {QUOTE_BG_SWATCHES.map((bg) => (
                    <button
                      key={bg}
                      type="button"
                      onClick={() => setQuoteBg(bg)}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 4,
                        background: bg,
                        border: quoteBg === bg ? '2.5px solid #1b2230' : '1.5px solid #8a97ab',
                        cursor: 'pointer',
                      }}
                      aria-label={`Paper color ${bg}`}
                    />
                  ))}
                </div>
              </div>
            ) : null}

            {composerMode === 'color' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  {paletteColors.map((hex, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 4,
                        padding: 6,
                        background: '#fffdf7',
                        border: '2px solid #c9bc9e',
                        borderRadius: 4,
                      }}
                    >
                      <input
                        type="color"
                        value={hex}
                        onChange={(e) =>
                          setPaletteColors((prev) =>
                            prev.map((c, i) => (i === idx ? e.target.value : c))
                          )
                        }
                        style={{ width: 42, height: 32, border: 'none', padding: 0, cursor: 'pointer' }}
                      />
                      <span style={{ fontSize: 10.5, fontFamily: 'monospace' }}>{hex.toUpperCase()}</span>
                    </div>
                  ))}
                  {paletteColors.length < 5 ? (
                    <PixelButton
                      size="sm"
                      variant="secondary"
                      onClick={() => setPaletteColors((prev) => [...prev, '#8b7cc8'])}
                    >
                      + Swatch
                    </PixelButton>
                  ) : null}
                  {paletteColors.length > 1 ? (
                    <PixelButton
                      size="sm"
                      variant="ghost"
                      onClick={() => setPaletteColors((prev) => prev.slice(0, -1))}
                    >
                      − Remove
                    </PixelButton>
                  ) : null}
                </div>
                <input
                  className="gba-input"
                  placeholder="Optional mood note for this palette..."
                  value={paletteNote}
                  onChange={(e) => setPaletteNote(e.target.value)}
                />
              </div>
            ) : null}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              {error ? (
                <span style={{ color: '#c43a49', fontSize: 12.5, fontWeight: 600 }}>{error}</span>
              ) : (
                <span style={{ fontSize: 12, color: '#5c6a80' }}>Pinned right onto your wall corkboard</span>
              )}
              <PixelButton type="submit" variant="primary" disabled={submitting || uploading}>
                {submitting ? 'Pinning...' : '📌 Pin to Board'}
              </PixelButton>
            </div>
          </form>
        ) : null}

        {/* Filter Bar */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                { id: 'all', label: `All (${pins.length})` },
                { id: 'image', label: '🖼️ Images' },
                { id: 'quote', label: '✍️ Quotes' },
                { id: 'color', label: '🎨 Palettes' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setKindFilter(f.id)}
                className={`gba-chip ${kindFilter === f.id ? 'gba-chip--active' : ''}`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {allTags.length > 0 ? (
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 11.5, color: '#5c6a80', fontWeight: 600 }}>Tag:</span>
              <button
                type="button"
                onClick={() => setTagFilter('all')}
                className={`gba-chip ${tagFilter === 'all' ? 'gba-chip--active' : ''}`}
                style={{ padding: '3px 8px', fontSize: 11 }}
              >
                All
              </button>
              {allTags.slice(0, 8).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setTagFilter(tag === tagFilter ? 'all' : tag)}
                  className={`gba-chip ${tagFilter === tag ? 'gba-chip--active' : ''}`}
                  style={{ padding: '3px 8px', fontSize: 11 }}
                >
                  #{tag}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {/* Corkboard Grid */}
        <div className="gba-corkboard">
          {filteredPins.length === 0 ? (
            <div
              className="gba-card"
              style={{
                maxWidth: 420,
                margin: '28px auto',
                textAlign: 'center',
                padding: 24,
              }}
            >
              <div style={{ fontSize: 28, marginBottom: 8 }}>📌</div>
              <p style={{ margin: '0 0 10px', fontWeight: 600 }}>
                Your corkboard has room for new inspiration!
              </p>
              <PixelButton variant="primary" size="sm" onClick={() => setComposerOpen(true)}>
                + Pin Your First Item
              </PixelButton>
            </div>
          ) : (
            <div className="gba-pin-grid">
              {filteredPins.map((pin, idx) => {
                const pinColor = PUSHPIN_COLORS[idx % PUSHPIN_COLORS.length];
                const tilt = idx % 3 === 0 ? '-0.8deg' : idx % 3 === 1 ? '0.9deg' : '-0.3deg';
                const palette = pin.kind === 'color' ? parsePaletteHexes(pin) : [];

                return (
                  <article
                    key={pin.id}
                    className="gba-pin-card"
                    style={{
                      transform: `rotate(${tilt})`,
                      background: pin.kind === 'quote' ? pin.color || '#fff8dc' : '#fffdf7',
                    }}
                  >
                    <span
                      className="gba-pushpin"
                      style={{ background: pinColor }}
                      aria-hidden="true"
                    />

                    {/* Card Content by Kind */}
                    {pin.kind === 'image' ? (
                      <div style={{ marginTop: 4 }}>
                        <img
                          src={pin.content}
                          alt={pin.title}
                          onClick={() => setLightboxPin(pin)}
                          style={{
                            width: '100%',
                            maxHeight: 260,
                            objectFit: 'cover',
                            borderRadius: 3,
                            border: '2px solid #2b3548',
                            cursor: 'zoom-in',
                            display: 'block',
                            background: '#e9dec4',
                          }}
                        />
                        <div
                          style={{
                            marginTop: 8,
                            fontWeight: 700,
                            fontSize: 13.5,
                            color: '#1e2636',
                          }}
                        >
                          {pin.title}
                        </div>
                      </div>
                    ) : null}

                    {pin.kind === 'quote' ? (
                      <div style={{ marginTop: 6 }}>
                        <p
                          style={{
                            margin: '0 0 8px',
                            fontSize: 14.5,
                            lineHeight: 1.55,
                            fontStyle: 'italic',
                            color: '#222b3d',
                          }}
                        >
                          “{pin.content}”
                        </p>
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: '#526078',
                            textAlign: 'right',
                          }}
                        >
                          — {pin.title}
                        </div>
                      </div>
                    ) : null}

                    {pin.kind === 'color' ? (
                      <div style={{ marginTop: 6 }}>
                        <div
                          style={{
                            display: 'flex',
                            height: 62,
                            borderRadius: 4,
                            overflow: 'hidden',
                            border: '2px solid #1b2230',
                            marginBottom: 8,
                          }}
                        >
                          {palette.map((hex, cIdx) => (
                            <div
                              key={`${hex}-${cIdx}`}
                              title={hex}
                              style={{
                                flex: 1,
                                background: hex,
                                display: 'flex',
                                alignItems: 'flex-end',
                                justifyContent: 'center',
                                paddingBottom: 3,
                              }}
                            >
                              <span
                                style={{
                                  fontSize: 9,
                                  fontFamily: 'monospace',
                                  background: 'rgba(255,255,255,0.82)',
                                  color: '#1e2636',
                                  padding: '1px 3px',
                                  borderRadius: 2,
                                }}
                              >
                                {hex.toUpperCase()}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div style={{ fontWeight: 700, fontSize: 13.5, color: '#1e2636' }}>
                          {pin.title}
                        </div>
                        {pin.content && !/^#[0-9a-fA-F\s]+$/.test(pin.content.trim()) ? (
                          <div style={{ fontSize: 12, color: '#55637a', marginTop: 3 }}>
                            {pin.content.replace(/#[0-9a-fA-F]{3,8}/g, '').replace(/^\s*·\s*/, '').trim()}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {/* Tags & Delete Footer */}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 6,
                        marginTop: 10,
                        paddingTop: 7,
                        borderTop: '1px dashed #d6cab0',
                      }}
                    >
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {pin.tags.map((tag) => (
                          <span
                            key={tag}
                            style={{
                              fontSize: 10.5,
                              padding: '1px 6px',
                              borderRadius: 3,
                              background: 'rgba(47, 69, 98, 0.1)',
                              color: '#34435c',
                              fontWeight: 600,
                            }}
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeletePin(pin.id)}
                        title="Unpin item"
                        aria-label={`Delete ${pin.title}`}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: '#a3404c',
                          cursor: 'pointer',
                          fontSize: 13,
                          padding: '2px 5px',
                          borderRadius: 3,
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Image Lightbox */}
      {lightboxPin ? (
        <div
          onClick={() => setLightboxPin(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 80,
            background: 'rgba(15, 20, 30, 0.82)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            cursor: 'zoom-out',
          }}
        >
          <img
            src={lightboxPin.content}
            alt={lightboxPin.title}
            style={{
              maxWidth: '90vw',
              maxHeight: '78vh',
              borderRadius: 6,
              border: '4px solid #fffdf7',
              boxShadow: '0 16px 40px rgba(0,0,0,0.55)',
            }}
          />
          <p
            style={{
              color: '#fffdf7',
              fontFamily: 'var(--font-pixel)',
              fontSize: 11,
              marginTop: 12,
            }}
          >
            {lightboxPin.title}
          </p>
        </div>
      ) : null}
    </GbaWindow>
  );
};

export default MoodBoardStation;
