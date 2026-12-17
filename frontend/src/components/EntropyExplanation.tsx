import React, { useMemo } from 'react';
import './EntropyExplanation.css';

interface EntropyExplanationProps {
  closenessPercent: number;
}

interface TierInfo {
  label: string;
  summary: string;
  tone: 'high' | 'medium' | 'low';
}

const HINT_THRESHOLDS = [25, 50, 75] as const;

function PixelRuneSprite() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="7" y="1" width="2" height="2" fill="#f5b942" />
      <rect x="6" y="3" width="4" height="2" fill="#f5b942" />
      <rect x="4" y="5" width="8" height="2" fill="#4dd0e1" />
      <rect x="2" y="7" width="12" height="2" fill="#4dd0e1" />
      <rect x="6" y="7" width="4" height="2" fill="#e0fcff" />
      <rect x="4" y="9" width="8" height="2" fill="#1d7d8a" />
      <rect x="6" y="11" width="4" height="2" fill="#f5b942" />
      <rect x="7" y="13" width="2" height="2" fill="#a67214" />
    </svg>
  );
}

export function EntropyExplanation({ closenessPercent }: EntropyExplanationProps) {
  const clampedPercent = Math.min(Math.max(Math.round(closenessPercent), 0), 100);

  const tier = useMemo<TierInfo>(() => {
    if (clampedPercent >= 90) {
      return {
        label: 'BULLSEYE',
        summary:
          'Nearly all key details have surfaced. Summarize the core reveal in the validator to unlock the secret.',
        tone: 'high',
      };
    }
    if (clampedPercent >= 75) {
      return {
        label: 'VERY CLOSE',
        summary:
          'Substantial clues are present and all rune tiers are active. Focus on extracting the exact facts.',
        tone: 'high',
      };
    }
    if (clampedPercent >= 50) {
      return {
        label: 'ON TRACK',
        summary:
          'You are narrowing in on the hidden information. Follow up on specific details to push past 75%.',
        tone: 'medium',
      };
    }
    if (clampedPercent >= 25) {
      return {
        label: 'WARMING UP',
        summary:
          'Early clues are emerging and the first rune tier is active. Probe specific people, places, or motives.',
        tone: 'medium',
      };
    }
    return {
      label: 'EXPLORING',
      summary:
        'Minimal arcane signal detected so far. Ask broader questions to reach the 25% rune threshold.',
      tone: 'low',
    };
  }, [clampedPercent]);

  return (
    <section className="entropy-explanation">
      <div className="ee-header">
        <div className="ee-heading">
          <PixelRuneSprite />
          <span className="ee-label">RUNE THRESHOLDS</span>
        </div>
        <span className={`ee-tier ee-tier-${tier.tone}`}>{tier.label}</span>
      </div>

      <div className="ee-steps" aria-label="Hint unlock thresholds">
        {HINT_THRESHOLDS.map(threshold => {
          const isReached = clampedPercent >= threshold;
          const isTopTier = threshold === 75;
          return (
            <div
              key={threshold}
              className={`ee-step ${
                isReached ? (isTopTier ? 'ee-step-emerald' : 'ee-step-gold') : ''
              }`}
            >
              <span className="ee-step-value">{threshold}%</span>
              <span className="ee-step-state">
                {isReached ? 'LIT' : 'LOCKED'}
              </span>
            </div>
          );
        })}
      </div>

      <p className="ee-summary">{tier.summary}</p>
    </section>
  );
}
