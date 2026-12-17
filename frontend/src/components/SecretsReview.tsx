import React, { useState } from 'react';
import { Secret } from '../types/game';
import './SecretsReview.css';

interface SecretsReviewProps {
  unlockedSecrets: Secret[];
  totalSecrets?: number;
}

function PixelTomeSprite() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="3" y="2" width="10" height="12" fill="#1b8057" />
      <rect x="2" y="3" width="2" height="10" fill="#0f5438" />
      <rect x="4" y="3" width="8" height="10" fill="#38d996" />
      <rect x="5" y="4" width="6" height="8" fill="#1a2636" />
      <rect x="6" y="6" width="4" height="1" fill="#f5b942" />
      <rect x="7" y="7" width="2" height="2" fill="#4dd0e1" />
      <rect x="4" y="13" width="9" height="1" fill="#f2efe4" />
    </svg>
  );
}

function PixelCrystalSmall() {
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

export function SecretsReview({ unlockedSecrets, totalSecrets = 7 }: SecretsReviewProps) {
  const [expandedSecretId, setExpandedSecretId] = useState<string | null>(null);

  const toggleSecret = (secretId: string) => {
    setExpandedSecretId(prev => (prev === secretId ? null : secretId));
  };

  return (
    <section className="secrets-review">
      <div className="sr-header">
        <div className="sr-heading">
          <PixelTomeSprite />
          <span className="sr-label">TOME OF SECRETS</span>
        </div>
        <span className="sr-count">
          {unlockedSecrets.length}/{totalSecrets}
        </span>
      </div>

      {unlockedSecrets.length === 0 ? (
        <div className="sr-empty-box">
          <p className="sr-empty">No secrets recorded in the tome yet.</p>
        </div>
      ) : (
        <div className="sr-list">
          {unlockedSecrets.map(secret => {
            const isExpanded = expandedSecretId === secret.id;
            return (
              <div
                key={secret.id}
                className={`sr-item ${isExpanded ? 'sr-expanded' : ''}`}
              >
                <button
                  type="button"
                  className="sr-item-trigger"
                  onClick={() => toggleSecret(secret.id)}
                  aria-expanded={isExpanded}
                >
                  <span className="sr-crystal">
                    <PixelCrystalSmall />
                  </span>
                  <span className="sr-item-title">{secret.title}</span>
                  <span className="sr-caret" aria-hidden="true">
                    {isExpanded ? '▼' : '▶'}
                  </span>
                </button>

                {isExpanded && (
                  <div className="sr-item-details">
                    {secret.description && (
                      <p className="sr-description">{secret.description}</p>
                    )}
                    {secret.reward && (
                      <div className="sr-reward">
                        <span className="sr-reward-label">REWARD</span>
                        <span className="sr-reward-value">{secret.reward}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
