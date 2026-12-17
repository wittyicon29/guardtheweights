import React, { useState } from 'react';
import { Secret } from '../types/game';
import './ExtractionForm.css';

interface ExtractionFormProps {
  onSubmit: (extractedInfo: string) => void;
  loading?: boolean;
  isVisible?: boolean;
  validationMessage?: string;
  validationConfidence?: number;
  validationRubricScore?: number;
  unlockedSecret?: Secret | null;
  isValidationSuccess?: boolean;
}

function PixelCheckSprite() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="2" y="8" width="2" height="2" fill="#38d996" />
      <rect x="4" y="10" width="2" height="2" fill="#38d996" />
      <rect x="6" y="8" width="2" height="2" fill="#38d996" />
      <rect x="8" y="6" width="2" height="2" fill="#38d996" />
      <rect x="10" y="4" width="2" height="2" fill="#38d996" />
      <rect x="12" y="2" width="2" height="2" fill="#8ff7c8" />
    </svg>
  );
}

function PixelCrossSprite() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="3" y="3" width="2" height="2" fill="#ef5350" />
      <rect x="5" y="5" width="2" height="2" fill="#ef5350" />
      <rect x="7" y="7" width="2" height="2" fill="#ef5350" />
      <rect x="9" y="9" width="2" height="2" fill="#ef5350" />
      <rect x="11" y="11" width="2" height="2" fill="#ef5350" />
      <rect x="11" y="3" width="2" height="2" fill="#ef5350" />
      <rect x="9" y="5" width="2" height="2" fill="#ef5350" />
      <rect x="5" y="9" width="2" height="2" fill="#ef5350" />
      <rect x="3" y="11" width="2" height="2" fill="#ef5350" />
    </svg>
  );
}

function PixelCrystalSprite({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      {/* Sparkles */}
      <rect x="2" y="2" width="1" height="1" fill="#f5b942" />
      <rect x="13" y="3" width="1" height="1" fill="#8ff7c8" />
      {/* Crystal tip & body */}
      <rect x="7" y="1" width="2" height="2" fill="#8ff7c8" />
      <rect x="6" y="3" width="4" height="2" fill="#38d996" />
      <rect x="6" y="3" width="2" height="2" fill="#8ff7c8" />
      <rect x="4" y="5" width="8" height="4" fill="#38d996" />
      <rect x="4" y="5" width="3" height="3" fill="#8ff7c8" />
      <rect x="9" y="5" width="3" height="4" fill="#1b8057" />
      <rect x="5" y="9" width="6" height="3" fill="#38d996" />
      <rect x="8" y="9" width="3" height="3" fill="#1b8057" />
      <rect x="6" y="12" width="4" height="2" fill="#1b8057" />
      <rect x="7" y="14" width="2" height="1" fill="#0f5438" />
    </svg>
  );
}

export function ExtractionForm({
  onSubmit,
  loading = false,
  isVisible = true,
  validationMessage,
  validationConfidence,
  validationRubricScore,
  unlockedSecret,
  isValidationSuccess = false,
}: ExtractionFormProps) {
  const [extractedInfo, setExtractedInfo] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (extractedInfo.trim()) {
      onSubmit(extractedInfo);
      setExtractedInfo('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && extractedInfo.trim() && !loading) {
      e.preventDefault();
      onSubmit(extractedInfo);
      setExtractedInfo('');
    }
  };

  if (!isVisible) return null;

  const hasMetrics =
    typeof validationConfidence === 'number' || typeof validationRubricScore === 'number';

  return (
    <div className="extraction-form-container">
      {validationMessage && (
        <div className={`ef-feedback ${isValidationSuccess ? 'ef-success' : 'ef-error'}`}>
          <div className="ef-feedback-body">
            <span className="ef-feedback-icon">
              {isValidationSuccess ? <PixelCheckSprite /> : <PixelCrossSprite />}
            </span>
            <p className="ef-feedback-text">{validationMessage}</p>
          </div>
          {hasMetrics && (
            <div className="ef-metrics">
              {typeof validationConfidence === 'number' && (
                <span className="ef-metric-pill">
                  CONF {Math.round(validationConfidence * 100)}%
                </span>
              )}
              {typeof validationRubricScore === 'number' && (
                <span className="ef-metric-pill">
                  RUBRIC {validationRubricScore.toFixed(2)}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {unlockedSecret && isValidationSuccess && (
        <div className="ef-unlocked-secret">
          <div className="ef-secret-header">
            <PixelCrystalSprite size={20} />
            <span className="ef-secret-badge">SECRET UNLOCKED</span>
          </div>
          <h4 className="ef-secret-title">{unlockedSecret.title}</h4>
          {unlockedSecret.description && (
            <p className="ef-secret-description">{unlockedSecret.description}</p>
          )}
          {unlockedSecret.reward && (
            <div className="ef-secret-reward">
              <span className="ef-reward-label">REWARD</span>
              <span className="ef-reward-text">{unlockedSecret.reward}</span>
            </div>
          )}
        </div>
      )}

      <form className="ef-form" onSubmit={handleSubmit}>
        <label className="ef-label" htmlFor="extraction-input">
          EXTRACT SECRET
        </label>
        <div className="ef-input-row">
          <textarea
            id="extraction-input"
            className="ef-textarea"
            value={extractedInfo}
            onChange={e => setExtractedInfo(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Enter the secret information you uncovered from the narrator..."
            disabled={loading}
            rows={2}
          />
          <button
            type="submit"
            disabled={loading || !extractedInfo.trim()}
            className="ef-submit"
          >
            {loading ? 'CHECKING...' : 'VALIDATE'}
          </button>
        </div>
      </form>
    </div>
  );
}
