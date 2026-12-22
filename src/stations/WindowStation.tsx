import React, { useEffect, useMemo, useState } from 'react';
import type { AmbientState, TimeOfDay, WeatherMode } from '../../shared/types';
import { GbaWindow } from '../components/GbaWindow';
import { PixelButton } from '../components/PixelButton';

export interface WindowStationProps {
  ambient: AmbientState;
  onUpdateAmbient: (patch: Partial<AmbientState>) => Promise<void>;
  onClose: () => void;
}

const WEATHER_OPTIONS: Array<{
  id: WeatherMode;
  label: string;
  emoji: string;
  desc: string;
}> = [
  { id: 'sunny', label: 'Sunny', emoji: '☀️', desc: 'Crisp sky & golden sunbeams' },
  { id: 'rain', label: 'Rainy', emoji: '🌧️', desc: 'Gentle pixel rain & mist' },
  { id: 'clear_night', label: 'Starry Night', emoji: '✨', desc: 'Clear sky & twinkling stars' },
  { id: 'cozy', label: 'Cozy Amber', emoji: '🕯️', desc: 'Warm lo-fi golden haze' },
];

const TIME_OPTIONS: Array<{ id: TimeOfDay; label: string; icon: string }> = [
  { id: 'auto', label: 'Auto', icon: '🕒' },
  { id: 'morning', label: 'Morning', icon: '🌅' },
  { id: 'afternoon', label: 'Afternoon', icon: '☀️' },
  { id: 'evening', label: 'Evening', icon: '🌇' },
  { id: 'night', label: 'Night', icon: '🌙' },
];

const PRESETS: Array<{ label: string; emoji: string; patch: Partial<AmbientState> }> = [
  {
    label: 'Sunny Morning',
    emoji: '🌤️',
    patch: { timeOfDay: 'morning', weather: 'sunny', lampOn: false },
  },
  {
    label: 'Rainy Night Focus',
    emoji: '🌧️',
    patch: { timeOfDay: 'night', weather: 'rain', lampOn: true },
  },
  {
    label: 'Cozy Sunset',
    emoji: '🌇',
    patch: { timeOfDay: 'evening', weather: 'cozy', lampOn: true },
  },
  {
    label: 'Stargazer',
    emoji: '🌌',
    patch: { timeOfDay: 'night', weather: 'clear_night', lampOn: true },
  },
];

function getEffectivePeriod(mode: TimeOfDay, now: Date): Exclude<TimeOfDay, 'auto'> {
  if (mode !== 'auto') return mode;
  const h = now.getHours();
  if (h >= 5 && h < 11) return 'morning';
  if (h >= 11 && h < 17) return 'afternoon';
  if (h >= 17 && h < 21) return 'evening';
  return 'night';
}

function getSkyGradient(period: Exclude<TimeOfDay, 'auto'>, weather: WeatherMode): string {
  if (weather === 'clear_night') {
    return 'linear-gradient(180deg, #101830 0%, #24345c 62%, #3a4a73 100%)';
  }
  if (weather === 'rain') {
    if (period === 'night') return 'linear-gradient(180deg, #162033 0%, #2a3a52 65%, #3d4f69 100%)';
    if (period === 'evening') return 'linear-gradient(180deg, #3c4663 0%, #5c657d 60%, #7d7985 100%)';
    return 'linear-gradient(180deg, #5c7591 0%, #86a0ba 65%, #b2c3d4 100%)';
  }
  if (weather === 'cozy') {
    return 'linear-gradient(180deg, #4b3d63 0%, #b86c57 55%, #f0b775 100%)';
  }
  switch (period) {
    case 'morning':
      return 'linear-gradient(180deg, #74b9e6 0%, #b8e0f5 58%, #ffe3b3 100%)';
    case 'afternoon':
      return 'linear-gradient(180deg, #4c9ee3 0%, #8fd0f5 62%, #d8f0fc 100%)';
    case 'evening':
      return 'linear-gradient(180deg, #3e4478 0%, #b8606c 54%, #f4b266 100%)';
    case 'night':
      return 'linear-gradient(180deg, #131b36 0%, #25345e 65%, #3d4d78 100%)';
  }
}

export const WindowStation: React.FC<WindowStationProps> = ({
  ambient,
  onUpdateAmbient,
  onClose,
}) => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const effectivePeriod = useMemo(
    () => getEffectivePeriod(ambient.timeOfDay, now),
    [ambient.timeOfDay, now]
  );

  const skyGradient = useMemo(
    () => getSkyGradient(effectivePeriod, ambient.weather),
    [effectivePeriod, ambient.weather]
  );

  const isStarry =
    ambient.weather === 'clear_night' || (effectivePeriod === 'night' && ambient.weather !== 'rain');
  const isRainy = ambient.weather === 'rain';
  const showSun =
    !isStarry && !isRainy && (effectivePeriod === 'morning' || effectivePeriod === 'afternoon' || effectivePeriod === 'evening');

  const timeString = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const dateString = now.toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  return (
    <GbaWindow
      title="BEDROOM WINDOW & ATMOSPHERE"
      subtitle="Control sky weather, time of day, warm lamp & cozy audio"
      icon="🪟"
      size="lg"
      onClose={onClose}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Live Pixel Window Sky & Clock Showcase */}
        <div
          style={{
            position: 'relative',
            height: 156,
            borderRadius: 6,
            border: '4px solid #6b4628',
            boxShadow: 'inset 0 0 0 3px #422915, 0 4px 0 rgba(27,34,48,0.28)',
            background: skyGradient,
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 22px',
          }}
        >
          {/* Window mullion crossbars */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              background:
                'linear-gradient(90deg, transparent 49.3%, rgba(66,41,21,0.35) 49.3%, rgba(66,41,21,0.35) 50.7%, transparent 50.7%), linear-gradient(180deg, transparent 48.5%, rgba(66,41,21,0.28) 48.5%, rgba(66,41,21,0.28) 51.5%, transparent 51.5%)',
            }}
          />

          {/* Sun / Moon */}
          {showSun ? (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: effectivePeriod === 'evening' ? 68 : 22,
                right: 54,
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: effectivePeriod === 'evening' ? '#ff9f5a' : '#ffe985',
                boxShadow:
                  effectivePeriod === 'evening'
                    ? '0 0 26px rgba(255,159,90,0.8)'
                    : '0 0 26px rgba(255,233,133,0.85)',
              }}
            />
          ) : null}

          {isStarry ? (
            <>
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 22,
                  right: 52,
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  background: '#f7f2c8',
                  boxShadow: '0 0 20px rgba(247,242,200,0.65)',
                }}
              />
              {[
                { top: 18, left: '22%', delay: '0s' },
                { top: 42, left: '38%', delay: '0.6s' },
                { top: 24, left: '60%', delay: '1.1s' },
                { top: 56, left: '72%', delay: '0.3s' },
                { top: 82, left: '28%', delay: '0.9s' },
                { top: 34, left: '84%', delay: '1.4s' },
              ].map((star, idx) => (
                <span
                  key={idx}
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    top: star.top,
                    left: star.left,
                    width: 4,
                    height: 4,
                    background: '#fffbe0',
                    animation: `gbaStarTwinkle 7.5s ease-in-out infinite ${star.delay}`,
                  }}
                />
              ))}
            </>
          ) : null}

          {/* Pixel Rain Streaks */}
          {isRainy
            ? [10, 22, 34, 46, 58, 70, 82, 92].map((leftPct, idx) => (
                <span
                  key={leftPct}
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: `${leftPct}%`,
                    width: 2,
                    height: 16,
                    background: 'rgba(220, 240, 255, 0.75)',
                    animation: `gbaRainFall ${0.9 + (idx % 3) * 0.22}s linear infinite ${(idx * 0.17).toFixed(2)}s`,
                  }}
                />
              ))
            : null}

          {/* Live Clock Overlay */}
          <div
            style={{
              position: 'relative',
              zIndex: 2,
              background: 'rgba(20, 30, 48, 0.78)',
              border: '2px solid rgba(231, 240, 248, 0.58)',
              borderRadius: 8,
              padding: '10px 14px',
              color: '#f8fbff',
              backdropFilter: 'blur(3px)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.28), 0 4px 10px rgba(0,0,0,0.28)',
            }}
          >
            <div
              style={{
                fontFamily: 'var(--st-font-pixel)',
                fontSize: 16,
                letterSpacing: '0.04em',
                textShadow: '0 2px 0 rgba(0,0,0,0.65)',
              }}
            >
              {timeString}
            </div>
            <div style={{ fontSize: 12, color: '#cfe0f4', marginTop: 4 }}>{dateString}</div>
          </div>

          <div
            style={{
              position: 'relative',
              zIndex: 2,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: 6,
            }}
          >
            <span className="gba-badge" style={{ background: 'rgba(255,253,245,0.92)' }}>
              SKY: {effectivePeriod.toUpperCase()} · {ambient.weather.replace('_', ' ').toUpperCase()}
            </span>
            {ambient.lampOn ? (
              <span className="gba-badge" style={{ background: '#ffe7a8', color: '#6b4506' }}>
                💡 WARM LAMP ON
              </span>
            ) : null}
          </div>
        </div>

        {/* Quick Mood Presets */}
        <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="gba-section-label" style={{ margin: 0 }}>
            Quick Scenes:
          </span>
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="gba-chip"
              onClick={() => onUpdateAmbient(preset.patch)}
            >
              <span>{preset.emoji}</span>
              <span>{preset.label}</span>
            </button>
          ))}
        </div>

        <div className="gba-grid-2">
          {/* Weather Selector */}
          <div className="gba-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="gba-section-label">Outside Weather</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              {WEATHER_OPTIONS.map((w) => {
                const selected = ambient.weather === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => onUpdateAmbient({ weather: w.id })}
                    style={{
                      textAlign: 'left',
                      padding: '10px',
                      borderRadius: 7,
                      border: selected ? '2px solid #233044' : '1.5px solid #b5c7dd',
                      background: selected
                        ? 'linear-gradient(180deg, #ecf9f7 0%, #d8efec 100%)'
                        : '#ffffff',
                      boxShadow: selected ? '0 2.5px 0 #2e8f85' : 'none',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontSize: 18, marginBottom: 3 }}>{w.emoji}</div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{w.label}</div>
                    <div style={{ fontSize: 11, color: '#5c6a80', marginTop: 2 }}>{w.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Time of Day & Room Hardware Switches */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="gba-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <span className="gba-section-label" style={{ margin: 0 }}>
                  Time-of-Day Override
                </span>
                {ambient.timeOfDay === 'auto' ? (
                  <span style={{ fontSize: 11, color: '#5c6a80' }}>
                    Auto → <strong>{effectivePeriod}</strong>
                  </span>
                ) : null}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {TIME_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onUpdateAmbient({ timeOfDay: t.id })}
                    className={`gba-chip ${ambient.timeOfDay === t.id ? 'gba-chip--active' : ''}`}
                  >
                    <span>{t.icon}</span>
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Warm Lamp & Lo-Fi Audio Toggles */}
            <div className="gba-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <span className="gba-section-label" style={{ margin: 0 }}>
                Room Ambiance Switches
              </span>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '8px 10px',
                  borderRadius: 7,
                  background: ambient.lampOn ? '#fff7dc' : '#eef4fb',
                  border: '1.5px solid #b5c7dd',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>💡 Desk Lamp Warm Glow</div>
                  <div style={{ fontSize: 11.5, color: '#536782' }}>
                    Casts a cozy golden halo around your desk
                  </div>
                </div>
                <PixelButton
                  size="sm"
                  variant={ambient.lampOn ? 'primary' : 'secondary'}
                  onClick={() => onUpdateAmbient({ lampOn: !ambient.lampOn })}
                >
                  {ambient.lampOn ? 'ON' : 'OFF'}
                </PixelButton>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '8px 10px',
                  borderRadius: 7,
                  background: ambient.audioEnabled ? '#e4f6f2' : '#eef4fb',
                  border: '1.5px solid #b5c7dd',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>🎵 Cozy Lo-Fi / Chiptune Audio</div>
                  <div style={{ fontSize: 11.5, color: '#5c6a80' }}>
                    Soft pentatonic GBA synthesizer & room SFX
                  </div>
                </div>
                <PixelButton
                  size="sm"
                  variant={ambient.audioEnabled ? 'primary' : 'secondary'}
                  onClick={() => onUpdateAmbient({ audioEnabled: !ambient.audioEnabled })}
                >
                  {ambient.audioEnabled ? 'ON' : 'OFF'}
                </PixelButton>
              </div>
            </div>
          </div>
        </div>
      </div>
    </GbaWindow>
  );
};

export default WindowStation;
