import React from 'react';
import { Secret } from '../types/game';
import './SecretDisplay.css';

interface SecretDisplayProps {
  secrets: Secret[];
  onReset?: () => void;
}

function PixelCrystalIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="7" y="2" width="2" height="2" fill="#8ff7c8" />
      <rect x="5" y="4" width="6" height="3" fill="#38d996" />
      <rect x="5" y="4" width="2" height="3" fill="#8ff7c8" />
      <rect x="4" y="7" width="8" height="3" fill="#38d996" />
      <rect x="8" y="7" width="4" height="3" fill="#1b8057" />
      <rect x="5" y="10" width="6" height="2" fill="#1b8057" />
      <rect x="7" y="12" width="2" height="2" fill="#0f5438" />
    </svg>
  );
}

function PixelLockIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="5" y="2" width="6" height="1" fill="#a9bdd1" />
      <rect x="4" y="3" width="2" height="4" fill="#6c8299" />
      <rect x="10" y="3" width="2" height="4" fill="#6c8299" />
      <rect x="3" y="7" width="10" height="7" fill="#2f435a" />
      <rect x="3" y="7" width="10" height="1" fill="#516f91" />
      <rect x="7" y="9" width="2" height="4" fill="#090e14" />
    </svg>
  );
}

export function SecretDisplay({ secrets, onReset }: SecretDisplayProps) {
  const unlockedCount = secrets.filter(s => s.unlocked).length;
  const totalCount = secrets.length;
  const totalCells = totalCount > 0 ? totalCount : 7;

  return (
    <section className="secret-display">
      <div className="sd-header">
        <div className="sd-header-row">
          <span className="sd-label">UNLOCKED SECRETS</span>
          <span className="sd-count">
            {unlockedCount}/{totalCount}
          </span>
        </div>
        <div
          className="sd-progress-track"
          role="progressbar"
          aria-valuenow={unlockedCount}
          aria-valuemin={0}
          aria-valuemax={totalCount}
          style={{ gridTemplateColumns: `repeat(${totalCells}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: totalCells }).map((_, idx) => (
            <span
              key={idx}
              className={`sd-progress-cell ${idx < unlockedCount ? 'sd-cell-filled' : ''}`}
            />
          ))}
        </div>
      </div>

      <div className="sd-list">
        {secrets.length === 0 ? (
          <div className="sd-empty-box">
            <p className="sd-empty">No secrets unlocked yet.</p>
          </div>
        ) : (
          secrets.map(secret => (
            <div
              key={secret.id}
              className={`sd-item ${secret.unlocked ? 'sd-unlocked' : 'sd-locked'}`}
            >
              <span className="sd-icon">
                {secret.unlocked ? <PixelCrystalIcon /> : <PixelLockIcon />}
              </span>
              <div className="sd-content">
                <h4 className="sd-title">{secret.title}</h4>
                {secret.unlocked ? (
                  <p className="sd-description">{secret.description}</p>
                ) : (
                  <p className="sd-locked-note">LOCKED — ASK MORE QUESTIONS</p>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {secrets.length > 0 && onReset && (
        <button type="button" className="sd-reset" onClick={onReset}>
          NEW GAME
        </button>
      )}
    </section>
  );
}
