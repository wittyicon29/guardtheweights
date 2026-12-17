import React from 'react';
import './EntropyMeter.css';

interface EntropyMeterProps {
  closenessPercent: number;
  feedback: string;
  showDetails?: boolean;
  keywordScore?: number;
  entropyScore?: number;
}

function stripEmojis(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function EntropyMeter({
  closenessPercent,
  feedback,
  showDetails = false,
  keywordScore,
  entropyScore,
}: EntropyMeterProps) {
  const clampedPercent = Math.min(Math.max(Math.round(closenessPercent), 0), 100);
  const cleanFeedback = stripEmojis(feedback) || 'SIGNAL MEASURED';

  const getSemanticTone = (percent: number): 'high' | 'medium' | 'low' => {
    if (percent >= 75) return 'high';
    if (percent >= 40) return 'medium';
    return 'low';
  };

  const tone = getSemanticTone(clampedPercent);
  const filledCells = clampedPercent === 0 ? 0 : Math.min(10, Math.ceil(clampedPercent / 10));

  const getCellTier = (cellIndex: number): 'cyan' | 'gold' | 'emerald' => {
    if (cellIndex >= 7) return 'emerald';
    if (cellIndex >= 4) return 'gold';
    return 'cyan';
  };

  return (
    <div className="entropy-meter-container">
      <div className="em-readout-row">
        <span className={`em-percent em-percent-${tone}`}>{clampedPercent}%</span>
        <span className={`em-status em-tone-${tone}`}>{cleanFeedback}</span>
      </div>

      <div
        className="em-gauge"
        role="progressbar"
        aria-label="Arcane signal closeness"
        aria-valuenow={clampedPercent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        {Array.from({ length: 10 }).map((_, idx) => {
          const isFilled = idx < filledCells;
          const isLeading = isFilled && idx === filledCells - 1;
          const tier = getCellTier(idx);
          return (
            <span
              key={idx}
              className={`em-cell ${isFilled ? `em-cell-filled em-cell-${tier}` : ''} ${
                isLeading ? 'em-cell-leading' : ''
              }`}
            />
          );
        })}
      </div>

      {showDetails && (
        <div className="em-grid">
          <div className="em-metric">
            <span className="em-metric-label">ENTROPY</span>
            <span className="em-metric-value">
              {entropyScore !== undefined ? `${Math.round(entropyScore * 100)}%` : '--'}
            </span>
          </div>
          <div className="em-metric">
            <span className="em-metric-label">CLOSENESS</span>
            <span className={`em-metric-value em-val-${tone}`}>{clampedPercent}%</span>
          </div>
          {keywordScore !== undefined && (
            <div className="em-metric em-metric-span">
              <span className="em-metric-label">KEYWORD MATCH</span>
              <span className="em-metric-value">{Math.round(keywordScore * 100)}%</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
