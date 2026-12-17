import React from 'react';
import { RankInfo } from '../types/game';
import './RankDisplay.css';

interface RankDisplayProps {
  rankInfo: RankInfo | null;
  loading?: boolean;
}

function PixelCrownSprite() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      {/* Crown spikes */}
      <rect x="2" y="4" width="2" height="2" fill="#f5b942" />
      <rect x="7" y="2" width="2" height="4" fill="#f5b942" />
      <rect x="7" y="2" width="1" height="2" fill="#ffe082" />
      <rect x="12" y="4" width="2" height="2" fill="#f5b942" />
      {/* Crown body */}
      <rect x="2" y="6" width="12" height="5" fill="#f5b942" />
      <rect x="3" y="6" width="10" height="1" fill="#ffe082" />
      <rect x="2" y="10" width="12" height="2" fill="#a67214" />
      {/* Crown jewels */}
      <rect x="4" y="8" width="2" height="2" fill="#4dd0e1" />
      <rect x="7" y="7" width="2" height="2" fill="#ef5350" />
      <rect x="10" y="8" width="2" height="2" fill="#38d996" />
      {/* Base trim */}
      <rect x="2" y="12" width="12" height="1" fill="#f5b942" />
    </svg>
  );
}

export function RankDisplay({ rankInfo, loading = false }: RankDisplayProps) {
  if (loading || !rankInfo) {
    return (
      <section className="rank-display rd-loading">
        <div className="rd-top-row">
          <div className="rd-heading">
            <PixelCrownSprite />
            <span className="rd-label">RANK</span>
          </div>
          <span className="rd-fraction">0/7</span>
        </div>
        <div className="rd-name-placeholder">LOADING...</div>
        <div className="rd-xp-bar" aria-hidden="true">
          {Array.from({ length: 7 }).map((_, i) => (
            <span key={i} className="rd-xp-cell" />
          ))}
        </div>
      </section>
    );
  }

  const totalSegments = rankInfo.totalSecrets > 0 ? rankInfo.totalSecrets : 7;
  const unlockedCount = Math.min(Math.max(rankInfo.totalSecretsUnlocked, 0), totalSegments);

  return (
    <section className="rank-display">
      <div className="rd-top-row">
        <div className="rd-heading">
          <PixelCrownSprite />
          <span className="rd-label">RANK</span>
        </div>
        <span className="rd-fraction">
          {unlockedCount}/{totalSegments}
        </span>
      </div>

      <div className="rd-title-row">
        <h3 className="rd-name">{rankInfo.rankName}</h3>
      </div>

      <div
        className="rd-xp-bar"
        role="progressbar"
        aria-label="Rank XP progress"
        aria-valuenow={unlockedCount}
        aria-valuemin={0}
        aria-valuemax={totalSegments}
        style={{ gridTemplateColumns: `repeat(${totalSegments}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: totalSegments }).map((_, idx) => {
          const isFilled = idx < unlockedCount;
          const isMaster = unlockedCount === totalSegments;
          return (
            <span
              key={idx}
              className={`rd-xp-cell ${isFilled ? (isMaster ? 'rd-xp-gold' : 'rd-xp-emerald') : ''}`}
            />
          );
        })}
      </div>

      {rankInfo.nextRank && rankInfo.secretsForNextRank > 0 ? (
        <p className="rd-caption">
          <span className="rd-caption-key">NEXT:</span>
          <span className="rd-next-name">{rankInfo.nextRankName}</span>
          <span className="rd-separator">{'//'}</span>
          <span className="rd-remaining">
            {rankInfo.secretsForNextRank} LEFT
          </span>
        </p>
      ) : (
        <p className="rd-caption rd-master">MASTER RANK ACHIEVED</p>
      )}
    </section>
  );
}
