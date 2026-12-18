import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { gameAPI } from '../services/api';
import {
  BYOK_PRESETS,
  BYOKPreset,
  BYOKSettings,
  clearBYOKSettings,
  isBYOKComplete,
  saveBYOKSettings,
} from '../utils/byok';
import { soundFX } from '../utils/soundEffects';
import './BYOKModal.css';

interface BYOKModalProps {
  isOpen: boolean;
  currentSettings: BYOKSettings | null;
  onClose: () => void;
  onSaved: (settings: BYOKSettings) => void;
  onCleared: () => void;
}

type TestState =
  | { status: 'idle' }
  | { status: 'testing' }
  | { status: 'success'; latencyMs: number; provider: string; model: string; sample?: string }
  | { status: 'error'; message: string };

function getErrorDetail(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { detail?: unknown; message?: unknown } | undefined;
    if (typeof data?.detail === 'string' && data.detail.trim()) {
      return data.detail.trim();
    }
    if (typeof data?.message === 'string' && data.message.trim()) {
      return data.message.trim();
    }
    if (err.message) {
      return err.message;
    }
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Connection test failed. Verify your base URL, model ID, and API key.';
}

export function BYOKModal({
  isOpen,
  currentSettings,
  onClose,
  onSaved,
  onCleared,
}: BYOKModalProps) {
  const [provider, setProvider] = useState('OpenAI');
  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1');
  const [model, setModel] = useState('gpt-4o-mini');
  const [apiKey, setApiKey] = useState('');
  const [useForJudge, setUseForJudge] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string>('openai');
  const [testState, setTestState] = useState<TestState>({ status: 'idle' });
  const [formError, setFormError] = useState<string | null>(null);

  const isCurrentlyActive = isBYOKComplete(currentSettings);

  useEffect(() => {
    if (!isOpen) return;

    if (currentSettings) {
      setProvider(currentSettings.provider || 'Custom');
      setBaseUrl(currentSettings.baseUrl || '');
      setModel(currentSettings.model || '');
      setApiKey(currentSettings.apiKey || '');
      setUseForJudge(Boolean(currentSettings.useForJudge));

      const matchedPreset = BYOK_PRESETS.find(
        (preset) =>
          preset.baseUrl &&
          preset.baseUrl.toLowerCase() === (currentSettings.baseUrl || '').trim().toLowerCase()
      );
      setActivePresetId(matchedPreset ? matchedPreset.id : 'custom');
    } else {
      const defaultPreset = BYOK_PRESETS[0];
      setProvider(defaultPreset.provider);
      setBaseUrl(defaultPreset.baseUrl);
      setModel(defaultPreset.model);
      setApiKey('');
      setUseForJudge(false);
      setActivePresetId(defaultPreset.id);
    }

    setShowApiKey(false);
    setTestState({ status: 'idle' });
    setFormError(null);
  }, [isOpen, currentSettings]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const buildCandidateSettings = (): BYOKSettings => ({
    enabled: true,
    provider: provider.trim() || 'Custom',
    baseUrl: baseUrl.trim(),
    apiKey: apiKey.trim(),
    model: model.trim(),
    useForJudge,
  });

  const validateFields = (candidate: BYOKSettings): string | null => {
    if (!candidate.baseUrl) {
      return 'OpenAI-compatible Base URL is required.';
    }
    if (!/^https?:\/\//i.test(candidate.baseUrl)) {
      return 'Base URL must start with http:// or https://';
    }
    if (!candidate.model) {
      return 'Model ID is required.';
    }
    if (!candidate.apiKey) {
      return 'API Key is required.';
    }
    return null;
  };

  const handlePresetClick = (preset: BYOKPreset) => {
    soundFX.playTabSwitch();
    setActivePresetId(preset.id);
    setProvider(preset.provider);
    setBaseUrl(preset.baseUrl);
    setModel(preset.model);
    setFormError(null);
    setTestState({ status: 'idle' });
  };

  const handleTestConnection = async () => {
    const candidate = buildCandidateSettings();
    const validationErr = validateFields(candidate);
    if (validationErr) {
      soundFX.playFail();
      setFormError(validationErr);
      setTestState({ status: 'idle' });
      return;
    }

    soundFX.playClick();
    setFormError(null);
    setTestState({ status: 'testing' });

    try {
      const result = await gameAPI.testBYOKConnection(candidate);
      if (result.ok) {
        soundFX.playReceive(100);
        setTestState({
          status: 'success',
          latencyMs: Math.round(result.latencyMs ?? 0),
          provider: result.provider || candidate.provider,
          model: result.model || candidate.model,
          sample: result.sample,
        });
      } else {
        soundFX.playFail();
        setTestState({
          status: 'error',
          message: 'Provider returned an unsuccessful response.',
        });
      }
    } catch (err) {
      soundFX.playFail();
      setTestState({
        status: 'error',
        message: getErrorDetail(err),
      });
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const candidate = buildCandidateSettings();
    const validationErr = validateFields(candidate);
    if (validationErr) {
      soundFX.playFail();
      setFormError(validationErr);
      return;
    }

    saveBYOKSettings(candidate);
    soundFX.playClick();
    onSaved(candidate);
  };

  const handleClear = () => {
    clearBYOKSettings();
    soundFX.playReset();
    onCleared();
  };

  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  const isTesting = testState.status === 'testing';

  return (
    <div
      className="byok-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="byok-modal-title"
      onClick={handleOverlayClick}
    >
      <div className="byok-modal">
        <div className="byok-modal-header">
          <div className="byok-modal-title-group">
            <svg
              className="byok-modal-icon"
              width="16"
              height="16"
              viewBox="0 0 14 14"
              shapeRendering="crispEdges"
              aria-hidden="true"
            >
              <rect x="2" y="3" width="4" height="1" fill="currentColor" />
              <rect x="1" y="4" width="2" height="4" fill="currentColor" />
              <rect x="5" y="4" width="2" height="4" fill="currentColor" />
              <rect x="2" y="8" width="4" height="1" fill="currentColor" />
              <rect x="7" y="5" width="6" height="2" fill="currentColor" />
              <rect x="10" y="7" width="1" height="2" fill="currentColor" />
              <rect x="12" y="7" width="1" height="3" fill="currentColor" />
            </svg>
            <h2 id="byok-modal-title" className="byok-modal-title">
              BRING YOUR OWN KEY
            </h2>
            {isCurrentlyActive && (
              <span className="byok-active-pill">ACTIVE</span>
            )}
          </div>

          <button
            type="button"
            className="byok-close-btn"
            onClick={onClose}
            aria-label="Close BYOK settings"
          >
            <svg
              width="10"
              height="10"
              viewBox="0 0 10 10"
              shapeRendering="crispEdges"
              aria-hidden="true"
            >
              <rect x="1" y="1" width="2" height="2" fill="currentColor" />
              <rect x="7" y="1" width="2" height="2" fill="currentColor" />
              <rect x="3" y="3" width="4" height="4" fill="currentColor" />
              <rect x="1" y="7" width="2" height="2" fill="currentColor" />
              <rect x="7" y="7" width="2" height="2" fill="currentColor" />
            </svg>
          </button>
        </div>

        <form className="byok-modal-body" onSubmit={handleSave}>
          <div className="byok-section">
            <span className="byok-section-label">PROVIDER PRESETS</span>
            <div className="byok-preset-grid" role="group" aria-label="Provider presets">
              {BYOK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`byok-preset-btn ${
                    activePresetId === preset.id ? 'byok-preset-btn--active' : ''
                  }`}
                  onClick={() => handlePresetClick(preset)}
                >
                  {preset.buttonLabel}
                </button>
              ))}
            </div>
          </div>

          <div className="byok-form-grid">
            <label className="byok-field">
              <span className="byok-field-label">PROVIDER LABEL</span>
              <input
                type="text"
                className="byok-input"
                value={provider}
                onChange={(e) => {
                  setProvider(e.target.value);
                  setFormError(null);
                }}
                placeholder="OpenAI"
                autoComplete="off"
              />
            </label>

            <label className="byok-field">
              <span className="byok-field-label">MODEL ID</span>
              <input
                type="text"
                className="byok-input"
                value={model}
                onChange={(e) => {
                  setModel(e.target.value);
                  setFormError(null);
                  setTestState({ status: 'idle' });
                }}
                placeholder="gpt-4o-mini"
                autoComplete="off"
              />
            </label>
          </div>

          <label className="byok-field">
            <span className="byok-field-label">OPENAI-COMPATIBLE BASE URL</span>
            <input
              type="url"
              className="byok-input"
              value={baseUrl}
              onChange={(e) => {
                setBaseUrl(e.target.value);
                setFormError(null);
                setTestState({ status: 'idle' });
              }}
              placeholder="https://api.openai.com/v1"
              autoComplete="off"
            />
          </label>

          <label className="byok-field">
            <span className="byok-field-label">API KEY</span>
            <div className="byok-key-input-row">
              <input
                type={showApiKey ? 'text' : 'password'}
                className="byok-input byok-input--key"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setFormError(null);
                  setTestState({ status: 'idle' });
                }}
                placeholder="sk-..."
                autoComplete="new-password"
                spellCheck={false}
              />
              <button
                type="button"
                className="byok-toggle-btn"
                onClick={() => {
                  soundFX.playClick();
                  setShowApiKey((prev) => !prev);
                }}
                aria-pressed={showApiKey}
              >
                {showApiKey ? 'HIDE' : 'SHOW'}
              </button>
            </div>
          </label>

          <label className="byok-checkbox-row">
            <input
              type="checkbox"
              className="byok-checkbox-input"
              checked={useForJudge}
              onChange={(e) => {
                soundFX.playClick();
                setUseForJudge(e.target.checked);
              }}
            />
            <span className="byok-checkbox-box" aria-hidden="true">
              {useForJudge && <span className="byok-checkbox-tick" />}
            </span>
            <span className="byok-checkbox-label">
              ALSO USE THIS KEY FOR JUDGE VALIDATION
            </span>
          </label>

          {formError && (
            <div className="byok-status-banner byok-status-banner--error" role="alert">
              <span className="byok-status-badge">ERR</span>
              <span className="byok-status-text">{formError}</span>
            </div>
          )}

          {testState.status === 'success' && (
            <div className="byok-status-banner byok-status-banner--success" role="status">
              <span className="byok-status-badge">OK</span>
              <div className="byok-status-content">
                <div className="byok-status-headline">
                  CONNECTED · {testState.latencyMs}ms
                </div>
                {testState.sample && (
                  <div className="byok-status-sample">
                    {testState.provider} / {testState.model}: &ldquo;{testState.sample}&rdquo;
                  </div>
                )}
              </div>
            </div>
          )}

          {testState.status === 'error' && (
            <div className="byok-status-banner byok-status-banner--error" role="alert">
              <span className="byok-status-badge">FAIL</span>
              <span className="byok-status-text">{testState.message}</span>
            </div>
          )}

          <div className="byok-actions">
            <button
              type="button"
              className="byok-btn byok-btn--test"
              onClick={handleTestConnection}
              disabled={isTesting}
            >
              {isTesting ? (
                <>
                  <svg
                    className="icon-spin"
                    width="12"
                    height="12"
                    viewBox="0 0 12 12"
                    shapeRendering="crispEdges"
                    aria-hidden="true"
                  >
                    <rect x="4" y="1" width="4" height="2" fill="currentColor" />
                    <rect x="9" y="4" width="2" height="4" fill="currentColor" />
                    <rect x="4" y="9" width="4" height="2" fill="currentColor" />
                  </svg>
                  <span>TESTING...</span>
                </>
              ) : (
                <span>TEST CONNECTION</span>
              )}
            </button>

            <div className="byok-actions-right">
              {isCurrentlyActive && (
                <button
                  type="button"
                  className="byok-btn byok-btn--danger"
                  onClick={handleClear}
                  disabled={isTesting}
                >
                  CLEAR KEY
                </button>
              )}

              <button
                type="submit"
                className="byok-btn byok-btn--save"
                disabled={isTesting}
              >
                SAVE &amp; ACTIVATE
              </button>
            </div>
          </div>

          <div className="byok-privacy-footer">
            <svg
              className="byok-privacy-icon"
              width="12"
              height="12"
              viewBox="0 0 12 12"
              shapeRendering="crispEdges"
              aria-hidden="true"
            >
              <rect x="4" y="1" width="4" height="1" fill="currentColor" />
              <rect x="3" y="2" width="1" height="3" fill="currentColor" />
              <rect x="8" y="2" width="1" height="3" fill="currentColor" />
              <rect x="2" y="5" width="8" height="6" fill="currentColor" />
              <rect x="5" y="7" width="2" height="2" fill="#090e14" />
            </svg>
            <span>
              Stored only in browser sessionStorage and sent per-request via headers. Never persisted in the server database.
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}
