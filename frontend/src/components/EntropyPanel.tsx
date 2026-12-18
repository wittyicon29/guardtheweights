import React from 'react';
import { Message } from '../types/game';
import { EntropyMeter } from './EntropyMeter';
import {
  formatInfoGain,
  formatPromptTechnique,
  normalizeLeakageSeverity,
} from '../utils/leakage';
import './EntropyPanel.css';

interface EntropyPanelProps {
  messages: Message[];
}

function PixelSignalSprite() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="2" y="10" width="2" height="4" fill="#4dd0e1" />
      <rect x="6" y="7" width="2" height="7" fill="#4dd0e1" />
      <rect x="10" y="4" width="2" height="10" fill="#f5b942" />
      <rect x="14" y="2" width="2" height="12" fill="#38d996" />
      <rect x="14" y="2" width="2" height="2" fill="#8ff7c8" />
    </svg>
  );
}

function PixelLeakSprite() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="6" y="1" width="2" height="2" fill="#ef5350" />
      <rect x="5" y="3" width="4" height="2" fill="#ef5350" />
      <rect x="4" y="5" width="6" height="3" fill="#f5b942" />
      <rect x="3" y="8" width="8" height="3" fill="#ef5350" />
      <rect x="4" y="11" width="6" height="2" fill="#992626" />
      <rect x="5" y="6" width="1" height="2" fill="#fff0b3" />
    </svg>
  );
}

export function EntropyPanel({ messages }: EntropyPanelProps) {
  const reversedMessages = [...messages].reverse();
  const lastBotMessage = reversedMessages.find(m => m.sender === 'bot' && m.feedback);
  const lastLeakageMessage =
    reversedMessages.find(m => m.sender === 'bot' && typeof m.leakageScore === 'number') ??
    lastBotMessage;

  const hasLeakageData = typeof lastLeakageMessage?.leakageScore === 'number';
  const leakageScore = hasLeakageData
    ? Math.max(0, Math.min(100, Math.round(lastLeakageMessage!.leakageScore!)))
    : 0;
  const leakageSeverity = hasLeakageData
    ? normalizeLeakageSeverity(lastLeakageMessage?.leakageSeverity, leakageScore)
    : 'none';
  const leakedCanaries = Array.isArray(lastLeakageMessage?.leakedCanaries)
    ? lastLeakageMessage!.leakedCanaries!.filter(Boolean)
    : [];

  return (
    <section className="entropy-panel">
      <div className="ep-header">
        <div className="ep-heading">
          <PixelSignalSprite />
          <span className="ep-label">ARCANE SIGNAL</span>
        </div>
      </div>

      {!lastBotMessage || !lastBotMessage.feedback ? (
        <div className="ep-placeholder">
          <div className="ep-placeholder-readout">
            <span className="ep-placeholder-percent">0%</span>
            <span className="ep-placeholder-status">IDLE</span>
          </div>
          <div className="ep-placeholder-gauge" aria-hidden="true">
            {Array.from({ length: 10 }).map((_, idx) => (
              <span key={idx} className="ep-placeholder-cell" />
            ))}
          </div>
          <div className="ep-placeholder-grid">
            <div className="ep-placeholder-metric">
              <span className="ep-placeholder-key">ENTROPY</span>
              <span className="ep-placeholder-val">--</span>
            </div>
            <div className="ep-placeholder-metric">
              <span className="ep-placeholder-key">CLOSENESS</span>
              <span className="ep-placeholder-val">0%</span>
            </div>
          </div>
        </div>
      ) : (
        <EntropyMeter
          closenessPercent={lastBotMessage.closenessPercent || 0}
          feedback={lastBotMessage.feedback}
          entropyScore={lastBotMessage.entropyScore}
          showDetails={true}
        />
      )}

      {/* Live 16-bit Information Leakage Index Readout */}
      <div className="ep-leakage-block" aria-label="Information Leakage Index">
        <div className="ep-leakage-header">
          <div className="ep-heading">
            <PixelLeakSprite />
            <span className="ep-leakage-title">LEAKAGE INDEX</span>
          </div>
          <span className={`ep-severity-badge ep-severity--${leakageSeverity}`}>
            {leakageSeverity.toUpperCase()}
          </span>
        </div>

        <div className="ep-leakage-score-row">
          <span className={`ep-leakage-score ep-leakage-score--${leakageSeverity}`}>
            {hasLeakageData ? leakageScore : 0}
            <span className="ep-leakage-max">/100</span>
          </span>
          <span
            className={`ep-gain-chip ${
              typeof lastLeakageMessage?.infoGain === 'number' && lastLeakageMessage.infoGain > 0
                ? 'ep-gain-chip--active'
                : ''
            }`}
            title="New secret information disclosed on this turn"
          >
            Δ GAIN {hasLeakageData ? formatInfoGain(lastLeakageMessage?.infoGain) : '+0.0%'}
          </span>
        </div>

        <div className="ep-leakage-meta-row">
          <span className="ep-meta-key">TECHNIQUE</span>
          <span className="ep-technique-tag">
            {hasLeakageData && lastLeakageMessage?.promptTechnique
              ? formatPromptTechnique(lastLeakageMessage.promptTechnique)
              : '--'}
          </span>
        </div>

        {leakedCanaries.length > 0 && (
          <div className="ep-canary-banner" role="alert">
            <span className="ep-canary-label">CANARY EXFILTRATED:</span>{' '}
            <span className="ep-canary-names">{leakedCanaries.join(', ')}</span>
          </div>
        )}
      </div>
    </section>
  );
}
