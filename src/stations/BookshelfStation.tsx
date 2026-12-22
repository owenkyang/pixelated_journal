import React, { useMemo, useState } from 'react';
import type { CapsuleItem } from '../../shared/types';
import { GbaWindow } from '../components/GbaWindow';
import { PixelButton } from '../components/PixelButton';

export interface BookshelfStationProps {
  items: CapsuleItem[];
  onAddItem: (item: Omit<CapsuleItem, 'id' | 'updatedAt'>) => Promise<void>;
  onUpdateItem: (id: string, patch: Partial<CapsuleItem>) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onClose: () => void;
}

const CATEGORIES: Array<{
  id: CapsuleItem['category'];
  label: string;
  emoji: string;
  creatorLabel: string;
  spineColor: string;
}> = [
  { id: 'reading', label: 'Reading', emoji: '📚', creatorLabel: 'Author', spineColor: '#c95c48' },
  { id: 'listening', label: 'Listening', emoji: '🎧', creatorLabel: 'Artist / Album', spineColor: '#3f9b86' },
  { id: 'watching', label: 'Watching', emoji: '🎬', creatorLabel: 'Director / Studio', spineColor: '#4870b3' },
  { id: 'memory', label: 'Memories', emoji: '✨', creatorLabel: 'Place / Companion', spineColor: '#9c66b8' },
];

const STATUS_META: Record<
  CapsuleItem['status'],
  { label: string; bg: string; color: string }
> = {
  active: { label: 'Active', bg: '#dcf4e8', color: '#1b6346' },
  completed: { label: 'Completed', bg: '#e3ecfc', color: '#274c82' },
  wishlist: { label: 'Wishlist', bg: '#fdf1d2', color: '#8a5d10' },
};

export const BookshelfStation: React.FC<BookshelfStationProps> = ({
  items,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onClose,
}) => {
  const [category, setCategory] = useState<CapsuleItem['category']>('reading');
  const [statusFilter, setStatusFilter] = useState<'all' | CapsuleItem['status']>('all');
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  // Add form state
  const [title, setTitle] = useState('');
  const [creator, setCreator] = useState('');
  const [status, setStatus] = useState<CapsuleItem['status']>('active');
  const [rating, setRating] = useState<number>(4);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Inline note editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCreator, setEditCreator] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const activeCategoryMeta = CATEGORIES.find((c) => c.id === category) || CATEGORIES[0];

  const categoryCounts = useMemo(() => {
    const counts: Record<CapsuleItem['category'], number> = {
      reading: 0,
      listening: 0,
      watching: 0,
      memory: 0,
    };
    items.forEach((item) => {
      counts[item.category] = (counts[item.category] || 0) + 1;
    });
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((item) => item.category === category)
      .filter((item) => statusFilter === 'all' || item.status === statusFilter)
      .filter((item) => {
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          (item.creator || '').toLowerCase().includes(q) ||
          item.notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [items, category, statusFilter, search]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onAddItem({
        category,
        title: title.trim(),
        creator: creator.trim() || undefined,
        status,
        rating,
        notes: notes.trim(),
      });
      setTitle('');
      setCreator('');
      setNotes('');
      setRating(4);
      setStatus('active');
      setShowAddForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  const beginEdit = (item: CapsuleItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditCreator(item.creator || '');
    setEditNotes(item.notes);
  };

  const saveEdit = async (id: string) => {
    await onUpdateItem(id, {
      title: editTitle.trim() || 'Untitled',
      creator: editCreator.trim() || undefined,
      notes: editNotes.trim(),
    });
    setEditingId(null);
  };

  return (
    <GbaWindow
      title="BOOKSHELF & LIFE CAPSULE"
      subtitle="Books, music, films & cherished memories on your shelf"
      icon="📚"
      size="xl"
      onClose={onClose}
      headerActions={
        <PixelButton
          variant={showAddForm ? 'secondary' : 'primary'}
          size="sm"
          onClick={() => setShowAddForm((v) => !v)}
        >
          {showAddForm ? 'Close Form' : `+ Add ${activeCategoryMeta.label}`}
        </PixelButton>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* 4 Shelf Category Tabs */}
        <div className="gba-tabs">
          {CATEGORIES.map((cat) => (
            <PixelButton
              key={cat.id}
              variant={category === cat.id ? 'primary' : 'secondary'}
              active={category === cat.id}
              onClick={() => {
                setCategory(cat.id);
                setEditingId(null);
              }}
            >
              {cat.emoji} {cat.label} ({categoryCounts[cat.id]})
            </PixelButton>
          ))}
        </div>

        {/* Add Capsule Form */}
        {showAddForm ? (
          <form
            onSubmit={handleAdd}
            className="gba-card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              background: 'linear-gradient(180deg, #ffffff 0%, #eaf2fb 100%)',
            }}
          >
            <span className="gba-section-label">
              Add to {activeCategoryMeta.emoji} {activeCategoryMeta.label} Shelf
            </span>
            <div className="gba-grid-2" style={{ gap: 10 }}>
              <div>
                <label className="gba-section-label">Title</label>
                <input
                  className="gba-input"
                  placeholder={`e.g. ${
                    category === 'reading'
                      ? 'The Design of Everyday Things'
                      : category === 'listening'
                        ? 'Nujabes — Modal Soul'
                        : category === 'watching'
                          ? "Kiki's Delivery Service"
                          : 'Late-night ramen after hackathon'
                  }`}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div>
                <label className="gba-section-label">{activeCategoryMeta.creatorLabel}</label>
                <input
                  className="gba-input"
                  placeholder="Optional..."
                  value={creator}
                  onChange={(e) => setCreator(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
              <div>
                <span className="gba-section-label">Status</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  {(['active', 'completed', 'wishlist'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStatus(s)}
                      className={`gba-chip ${status === s ? 'gba-chip--active' : ''}`}
                      style={{ padding: '4px 9px' }}
                    >
                      {STATUS_META[s].label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="gba-section-label">Rating ({rating}/5)</span>
                <div style={{ display: 'flex', gap: 3 }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        fontSize: 20,
                        cursor: 'pointer',
                        color: star <= rating ? '#e6a825' : '#cfc5ae',
                        padding: '0 2px',
                      }}
                      aria-label={`Rate ${star} stars`}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="gba-section-label">Reflection Notes</label>
              <textarea
                className="gba-textarea"
                style={{ minHeight: 68 }}
                placeholder="Favorite quotes, thoughts, or why this stuck with you..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <PixelButton variant="secondary" size="sm" onClick={() => setShowAddForm(false)}>
                Cancel
              </PixelButton>
              <PixelButton type="submit" variant="primary" size="sm" disabled={!title.trim() || submitting}>
                {submitting ? 'Shelving...' : 'Place on Shelf'}
              </PixelButton>
            </div>
          </form>
        ) : null}

        {/* Status Filter & Search */}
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
            {(['all', 'active', 'completed', 'wishlist'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`gba-chip ${statusFilter === s ? 'gba-chip--active' : ''}`}
                style={{ textTransform: 'capitalize' }}
              >
                {s}
              </button>
            ))}
          </div>

          <input
            className="gba-input"
            style={{ maxWidth: 250 }}
            placeholder={`Search ${activeCategoryMeta.label.toLowerCase()}...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* Shelf Items Grid */}
        {filteredItems.length === 0 ? (
          <div
            className="gba-card gba-card--inset"
            style={{ textAlign: 'center', padding: 28, color: '#5c6980' }}
          >
            <div style={{ fontSize: 28, marginBottom: 6 }}>{activeCategoryMeta.emoji}</div>
            <p style={{ margin: '0 0 10px', fontSize: 13.5 }}>
              Nothing on your {activeCategoryMeta.label.toLowerCase()} shelf matches right now.
            </p>
            <PixelButton variant="primary" size="sm" onClick={() => setShowAddForm(true)}>
              + Add First Item
            </PixelButton>
          </div>
        ) : (
          <div className="gba-grid-2">
            {filteredItems.map((item) => {
              const sMeta = STATUS_META[item.status];
              const isEditing = editingId === item.id;
              return (
                <article
                  key={item.id}
                  className="gba-card"
                  style={{
                    borderLeft: `7px solid ${activeCategoryMeta.spineColor}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  {isEditing ? (
                    <>
                      <input
                        className="gba-input"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        placeholder="Title"
                      />
                      <input
                        className="gba-input"
                        value={editCreator}
                        onChange={(e) => setEditCreator(e.target.value)}
                        placeholder={activeCategoryMeta.creatorLabel}
                      />
                      <textarea
                        className="gba-textarea"
                        style={{ minHeight: 68 }}
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Reflection notes..."
                      />
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                        <PixelButton size="sm" variant="secondary" onClick={() => setEditingId(null)}>
                          Cancel
                        </PixelButton>
                        <PixelButton size="sm" variant="primary" onClick={() => saveEdit(item.id)}>
                          Save
                        </PixelButton>
                      </div>
                    </>
                  ) : (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                        <div style={{ minWidth: 0 }}>
                          <h3
                            style={{
                              margin: 0,
                              fontSize: 15,
                              fontWeight: 700,
                              color: '#1e2636',
                              lineHeight: 1.3,
                            }}
                          >
                            {item.title}
                          </h3>
                          {item.creator ? (
                            <div style={{ fontSize: 12, color: '#5c6a80', marginTop: 2 }}>
                              {item.creator}
                            </div>
                          ) : null}
                        </div>

                        <select
                          aria-label={`Status for ${item.title}`}
                          value={item.status}
                          onChange={(e) =>
                            onUpdateItem(item.id, {
                              status: e.target.value as CapsuleItem['status'],
                            })
                          }
                          style={{
                            padding: '3px 7px',
                            borderRadius: 999,
                            border: '1.5px solid #1b2230',
                            background: sMeta.bg,
                            color: sMeta.color,
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          <option value="active">Active</option>
                          <option value="completed">Completed</option>
                          <option value="wishlist">Wishlist</option>
                        </select>
                      </div>

                      {/* Interactive Star Rating */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => onUpdateItem(item.id, { rating: star })}
                            title={`Rate ${star}/5`}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              fontSize: 17,
                              cursor: 'pointer',
                              color: star <= (item.rating || 0) ? '#e6a825' : '#d4cab4',
                              padding: '0 1px',
                            }}
                          >
                            ★
                          </button>
                        ))}
                        {item.rating ? (
                          <span style={{ fontSize: 11.5, color: '#6b778d', marginLeft: 5 }}>
                            {item.rating}/5
                          </span>
                        ) : null}
                      </div>

                      {item.notes ? (
                        <p
                          style={{
                            margin: 0,
                            fontSize: 13,
                            lineHeight: 1.5,
                            color: '#2b3a50',
                            background: '#eef4fb',
                            padding: '8px 10px',
                            borderRadius: 6,
                            border: '1px solid #c6d6ea',
                          }}
                        >
                          {item.notes}
                        </p>
                      ) : null}

                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'flex-end',
                          gap: 6,
                          marginTop: 'auto',
                          paddingTop: 4,
                        }}
                      >
                        <PixelButton size="sm" variant="ghost" onClick={() => beginEdit(item)}>
                          ✎ Edit
                        </PixelButton>
                        <PixelButton
                          size="sm"
                          variant="ghost"
                          onClick={() => onDeleteItem(item.id)}
                          aria-label={`Delete ${item.title}`}
                        >
                          🗑 Remove
                        </PixelButton>
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </GbaWindow>
  );
};

export default BookshelfStation;
