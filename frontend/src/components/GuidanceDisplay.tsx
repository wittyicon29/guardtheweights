import React from 'react';
import { ActiveGuidance } from '../types/game';
import './GuidanceDisplay.css';

interface GuidanceDisplayProps {
  activeGuidance: ActiveGuidance | null;
  closenessPercent: number;
}

function PixelScrollSprite() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="3" y="2" width="10" height="2" fill="#f5b942" />
      <rect x="2" y="3" width="2" height="2" fill="#a67214" />
      <rect x="12" y="3" width="2" height="2" fill="#a67214" />
      <rect x="4" y="4" width="8" height="8" fill="#f2efe4" />
      <rect x="5" y="6" width="6" height="1" fill="#6c8299" />
      <rect x="5" y="8" width="5" height="1" fill="#6c8299" />
      <rect x="5" y="10" width="4" height="1" fill="#6c8299" />
      <rect x="3" y="12" width="10" height="2" fill="#f5b942" />
      <rect x="2" y="11" width="2" height="2" fill="#a67214" />
      <rect x="12" y="11" width="2" height="2" fill="#a67214" />
    </svg>
  );
}

function PixelKeySprite() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      {/* Key bow */}
      <rect x="2" y="5" width="5" height="1" fill="#4dd0e1" />
      <rect x="2" y="10" width="5" height="1" fill="#1d7d8a" />
      <rect x="1" y="6" width="1" height="4" fill="#4dd0e1" />
      <rect x="6" y="6" width="1" height="4" fill="#4dd0e1" />
      <rect x="2" y="6" width="1" height="1" fill="#9ef0fa" />
      {/* Key shaft & teeth */}
      <rect x="7" y="7" width="8" height="2" fill="#4dd0e1" />
      <rect x="7" y="7" width="8" height="1" fill="#9ef0fa" />
      <rect x="11" y="9" width="2" height="2" fill="#1d7d8a" />
      <rect x="14" y="9" width="1" height="3" fill="#4dd0e1" />
    </svg>
  );
}

function PixelLockSprite() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      {/* Shackle */}
      <rect x="5" y="2" width="6" height="1" fill="#a9bdd1" />
      <rect x="4" y="3" width="2" height="4" fill="#6c8299" />
      <rect x="10" y="3" width="2" height="4" fill="#6c8299" />
      {/* Body */}
      <rect x="3" y="7" width="10" height="7" fill="#2f435a" />
      <rect x="3" y="7" width="10" height="1" fill="#516f91" />
      <rect x="3" y="13" width="10" height="1" fill="#1a2636" />
      {/* Keyhole */}
      <rect x="7" y="9" width="2" height="2" fill="#090e14" />
      <rect x="7" y="11" width="2" height="2" fill="#090e14" />
    </svg>
  );
}

export function GuidanceDisplay({
  activeGuidance,
  closenessPercent,
}: GuidanceDisplayProps) {
  const targetInfo =
    activeGuidance?.targetInfo ||
    'Ask targeted questions to uncover the hidden secrets of Aethermoor.';
  const unlockedHints = activeGuidance?.hints ?? [];
  const totalHints = activeGuidance?.totalHints ?? unlockedHints.length;
  const lockedCount = Math.max(0, totalHints - unlockedHints.length);

  return (
    <section className="guidance-display">
      <div className="gd-header">
        <div className="gd-heading">
          <PixelScrollSprite />
          <span className="gd-label">ACTIVE QUEST</span>
        </div>
      </div>

      <div className="gd-quest-box">
        <p className="gd-target">{targetInfo}</p>
      </div>

      {totalHints > 0 && (
        <div className="gd-hints">
          <div className="gd-hints-header">
            <span className="gd-sublabel">
              CLUES ({unlockedHints.length}/{totalHints})
            </span>
          </div>

          <ul className="gd-hints-list">
            {unlockedHints.map((hint, index) => (
              <li key={`hint-${index}`} className="gd-hint-item gd-unlocked">
                <span className="gd-icon-wrap">
                  <PixelKeySprite />
                </span>
                <span className="gd-hint-index">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="gd-hint-text">{hint}</span>
              </li>
            ))}

            {Array.from({ length: lockedCount }).map((_, idx) => {
              const hintNumber = unlockedHints.length + idx + 1;
              return (
                <li key={`locked-${hintNumber}`} className="gd-hint-item gd-locked">
                  <span className="gd-icon-wrap">
                    <PixelLockSprite />
                  </span>
                  <span className="gd-locked-label">LOCKED — RAISE SIGNAL</span>
                </li>
              );
            })}
          </ul>

          {lockedCount > 0 && (
            <p className="gd-progress-note">
              SIGNAL: <span className="gd-mono">{Math.ceil(closenessPercent)}%</span>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
