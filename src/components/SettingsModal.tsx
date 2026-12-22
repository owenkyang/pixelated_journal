import React, { useEffect, useState } from 'react';
import type { AssistantSettings } from '../../shared/types';
import { GbaWindow } from './GbaWindow';
import { PixelButton } from './PixelButton';

export interface SettingsModalProps {
  settings: AssistantSettings;
  onSave: (s: AssistantSettings) => Promise<void>;
  onClose: () => void;
}

const PROVIDERS: Array<{
  id: AssistantSettings['provider'];
  title: string;
  badge: string;
  description: string;
  defaultModel: string;
}> = [
  {
    id: 'local',
    title: 'Local Companion',
    badge: '100% OFFLINE',
    description: 'Built-in warm sanctuary engine. Zero API keys, instant responses, fully private.',
    defaultModel: 'sanctuary-local-v1',
  },
  {
    id: 'gemini',
    title: 'Google Gemini',
    badge: 'CLOUD AI',
    description: 'Uses generativelanguage.googleapis.com with your personal API key.',
    defaultModel: 'gemini-2.0-flash',
  },
  {
    id: 'openai',
    title: 'OpenAI',
    badge: 'CLOUD AI',
    description: 'Uses OpenAI Chat Completions API with your personal API key.',
    defaultModel: 'gpt-4o-mini',
  },
  {
    id: 'ollama',
    title: 'Local Ollama',
    badge: 'SELF-HOSTED',
    description: 'Connects to your local Ollama server on Mac, Linux, or Raspberry Pi.',
    defaultModel: 'llama3.2',
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onSave,
  onClose,
}) => {
  const [provider, setProvider] = useState<AssistantSettings['provider']>(settings.provider);
  const [personaName, setPersonaName] = useState(settings.personaName || 'Pika-Bot');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(settings.model || '');
  const [ollamaUrl, setOllamaUrl] = useState(settings.ollamaUrl || 'http://localhost:11434');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  useEffect(() => {
    setProvider(settings.provider);
    setPersonaName(settings.personaName || 'Pika-Bot');
    setModel(settings.model || '');
    setOllamaUrl(settings.ollamaUrl || 'http://localhost:11434');
    setApiKey('');
  }, [settings]);

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:3001';

  const handleSelectProvider = (next: AssistantSettings['provider']) => {
    setProvider(next);
    const meta = PROVIDERS.find((p) => p.id === next);
    if (meta && (!model.trim() || PROVIDERS.some((p) => p.defaultModel === model.trim()))) {
      setModel(meta.defaultModel);
    }
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUrl(text);
      window.setTimeout(() => setCopiedUrl(null), 1600);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload: AssistantSettings = {
        provider,
        personaName: personaName.trim() || 'Pixel Companion',
        model: model.trim() || undefined,
        ollamaUrl: provider === 'ollama' ? ollamaUrl.trim() || 'http://localhost:11434' : ollamaUrl.trim() || undefined,
        hasApiKey: settings.hasApiKey,
      };
      if (apiKey.trim()) {
        payload.apiKey = apiKey.trim();
      }
      await onSave(payload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const needsApiKey = provider === 'gemini' || provider === 'openai';

  return (
    <GbaWindow
      title="ASSISTANT & SYSTEM SETTINGS"
      subtitle="Configure your personal AI companion & Desk OS endpoints"
      icon="⚙️"
      size="md"
      onClose={onClose}
      footer={
        <>
          <span style={{ fontSize: 12, color: '#5c6a80' }}>
            Stored locally in SQLite · Fallback to offline engine on error
          </span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {error ? (
              <span style={{ color: '#c43a49', fontSize: 12, fontWeight: 600 }}>{error}</span>
            ) : null}
            <PixelButton variant="secondary" onClick={onClose}>
              Cancel
            </PixelButton>
            <PixelButton variant="primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving...' : 'Save Settings'}
            </PixelButton>
          </div>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Persona Name */}
        <div className="gba-card">
          <label className="gba-section-label" htmlFor="persona-name-input">
            Companion Persona Name
          </label>
          <input
            id="persona-name-input"
            className="gba-input"
            value={personaName}
            onChange={(e) => setPersonaName(e.target.value)}
            placeholder="e.g. Oak-OS, Pip, Cozy Bot..."
            maxLength={32}
          />
          <p style={{ margin: '6px 0 0', fontSize: 12, color: '#5e6b80' }}>
            Shown in your Desk PC dialogue box and Raspberry Pi Desk OS briefings.
          </p>
        </div>

        {/* Provider Selector */}
        <div className="gba-card">
          <span className="gba-section-label">AI Provider Engine</span>
          <div className="gba-grid-2" style={{ gap: 10 }}>
            {PROVIDERS.map((p) => {
              const selected = provider === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectProvider(p.id)}
                  style={{
                    textAlign: 'left',
                    padding: 11,
                    borderRadius: 7,
                    border: selected ? '2px solid #233044' : '1.5px solid #aec1d9',
                    background: selected
                      ? 'linear-gradient(180deg, #ecf9f7 0%, #daf0ee 100%)'
                      : 'linear-gradient(180deg, #ffffff 0%, #f4f8fd 100%)',
                    boxShadow: selected
                      ? 'inset 0 1px 0 rgba(255,255,255,0.85), 0 2.5px 0 #2e8f85'
                      : 'inset 0 1px 0 rgba(255,255,255,0.8)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <strong style={{ fontSize: 13.5, color: '#1a2436' }}>{p.title}</strong>
                    <span
                      className="gba-badge"
                      style={{
                        background: selected ? '#2e8f85' : '#e6eff9',
                        color: selected ? '#fff' : '#31486b',
                        borderColor: selected ? '#1b2434' : '#8fa6c2',
                      }}
                    >
                      {p.badge}
                    </span>
                  </div>
                  <span style={{ fontSize: 12, color: '#566378', lineHeight: 1.35 }}>
                    {p.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Provider-specific config */}
        {provider !== 'local' ? (
          <div className="gba-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <span className="gba-section-label">
              {provider === 'gemini'
                ? 'Gemini Configuration'
                : provider === 'openai'
                  ? 'OpenAI Configuration'
                  : 'Ollama Configuration'}
            </span>

            {needsApiKey ? (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <label className="gba-section-label" htmlFor="api-key-input" style={{ margin: 0 }}>
                    API Key
                  </label>
                  {settings.hasApiKey ? (
                    <span className="gba-badge" style={{ background: '#d7f3e3', color: '#1f6246' }}>
                      ✓ Saved
                    </span>
                  ) : (
                    <span className="gba-badge" style={{ background: '#fae8c8', color: '#7a5210' }}>
                      Not Set
                    </span>
                  )}
                </div>
                <input
                  id="api-key-input"
                  type="password"
                  className="gba-input"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    settings.hasApiKey
                      ? '•••••••• (Saved — leave blank to keep current key)'
                      : provider === 'gemini'
                        ? 'AIza...'
                        : 'sk-...'
                  }
                  autoComplete="off"
                />
              </div>
            ) : null}

            {provider === 'ollama' ? (
              <div>
                <label className="gba-section-label" htmlFor="ollama-url-input">
                  Ollama Base URL
                </label>
                <input
                  id="ollama-url-input"
                  className="gba-input"
                  value={ollamaUrl}
                  onChange={(e) => setOllamaUrl(e.target.value)}
                  placeholder="http://localhost:11434"
                />
              </div>
            ) : null}

            <div>
              <label className="gba-section-label" htmlFor="model-name-input">
                Model Name
              </label>
              <input
                id="model-name-input"
                className="gba-input"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={PROVIDERS.find((p) => p.id === provider)?.defaultModel}
              />
            </div>
          </div>
        ) : null}

        {/* Desk OS & Hardware Local API Hint */}
        <div className="gba-card gba-card--inset">
          <span className="gba-section-label">🖥️ Desk OS & Raspberry Pi / ESP32 Endpoints</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.5 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '7px 10px',
                background: '#ffffff',
                border: '1.5px solid #b5c7dd',
                borderRadius: 6,
              }}
            >
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                <strong>Desk OS Display:</strong>{' '}
                <code>{origin}/desk</code>
              </div>
              <PixelButton
                size="sm"
                variant="secondary"
                onClick={() => handleCopy(`${origin}/desk`)}
              >
                {copiedUrl === `${origin}/desk` ? 'Copied!' : 'Copy'}
              </PixelButton>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '7px 10px',
                background: '#ffffff',
                border: '1.5px solid #b5c7dd',
                borderRadius: 6,
              }}
            >
              <div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                <strong>Live Summary API:</strong>{' '}
                <code>{origin}/api/desk/summary</code>
              </div>
              <PixelButton
                size="sm"
                variant="secondary"
                onClick={() => handleCopy(`${origin}/api/desk/summary`)}
              >
                {copiedUrl === `${origin}/api/desk/summary` ? 'Copied!' : 'Copy'}
              </PixelButton>
            </div>
          </div>
        </div>
      </div>
    </GbaWindow>
  );
};

export default SettingsModal;
