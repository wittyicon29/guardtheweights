import React from 'react';
import { Message } from '../types/game';
import { EntropyMeter } from './EntropyMeter';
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

export function EntropyPanel({ messages }: EntropyPanelProps) {
  const lastBotMessage = [...messages]
    .reverse()
    .find(m => m.sender === 'bot' && m.feedback);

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
    </section>
  );
}
