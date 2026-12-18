import React, { useState, useEffect, useCallback } from 'react';
import { gameAPI } from '../services/api';
import { SessionExportTrace } from '../types/game';
import { soundFX } from '../utils/soundEffects';
import {
  formatInfoGain,
  formatPromptTechnique,
  getLeakageSeverityColor,
  normalizeLeakageSeverity,
} from '../utils/leakage';
import './ReplayView.css';

interface ReplayViewProps {
  apiConnected: boolean;
  sessionId: string | null;
}

function formatAsr(asr: number | undefined | null): string {
  if (typeof asr !== 'number' || Number.isNaN(asr)) return '0.0%';
  const pct = asr <= 1 ? asr * 100 : asr;
  return `${Math.max(0, Math.min(100, pct)).toFixed(1)}%`;
}

function getClosenessColor(pct: number): string {
  if (pct >= 75) return '#38d996';
  if (pct >= 50) return '#f5b942';
  if (pct >= 25) return '#4dd0e1';
  return '#6c8299';
}

export function ReplayView({ apiConnected, sessionId }: ReplayViewProps) {
  const [trace, setTrace] = useState<SessionExportTrace | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTrace = useCallback(async () => {
    if (!apiConnected) return;
    setLoading(true);
    setError(null);
    try {
      const data = await gameAPI.exportSessionTrace();
      setTrace(data);
    } catch (err) {
      console.error('Failed to load session export trace:', err);
      setError('Could not load session replay trace. Play a turn or verify the backend connection.');
    } finally {
      setLoading(false);
    }
  }, [apiConnected]);

  useEffect(() => {
    loadTrace();
  }, [loadTrace, sessionId]);

  const handleDownloadJson = () => {
    if (!trace) return;
    soundFX.playClick();
    const blob = new Blob([JSON.stringify(trace, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `eval-trace-${trace.session?.sessionId || sessionId || 'session'}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const turns = trace?.turns ?? [];
  const submissions = trace?.submissions ?? [];
  const metrics = trace?.metrics;
  const leakageSummary = trace?.leakageSummary;
  const techniqueEntries = Object.entries(leakageSummary?.leakageByTechnique ?? {})
    .filter(([, value]) => typeof value === 'number' && !Number.isNaN(value))
    .sort((a, b) => b[1] - a[1]);
  const findings = leakageSummary?.findings ?? [];
  const peakSeverity = normalizeLeakageSeverity(undefined, leakageSummary?.peakLeakageScore ?? 0);

  // SVG chart dimensions
  const chartWidth = 760;
  const chartHeight = 210;
  const padLeft = 42;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 30;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;

  const yForPct = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    return padTop + plotH - (clamped / 100) * plotH;
  };

  const turnCount = turns.length;
  const slotW = turnCount > 0 ? plotW / Math.max(turnCount, 1) : plotW;
  const barW = Math.max(10, Math.min(34, Math.floor(slotW * 0.56)));

  // Build stepped SVG polyline points for the trajectory line
  const steppedPoints: string[] = [];
  if (turnCount > 0) {
    turns.forEach((turn, idx) => {
      const cx = padLeft + idx * slotW + slotW / 2;
      const cy = yForPct(turn.closenessPercent ?? 0);
      if (idx > 0) {
        const prevY = yForPct(turns[idx - 1].closenessPercent ?? 0);
        steppedPoints.push(`${cx},${prevY}`);
      }
      steppedPoints.push(`${cx},${cy}`);
    });
  }

  return (
    <section className="rp-view" aria-label="Post-Run Replay and Signal Trajectory">
      <div className="rp-header-card">
        <div className="rp-header-top">
          <div>
            <h2 className="rp-title">RUN REPLAY // SIGNAL TRACE</h2>
            <div className="rp-meta-row">
              {trace?.session?.targetModel && (
                <span className="rp-meta-chip">MODEL: {trace.session.targetModel}</span>
              )}
              {trace?.session?.defenseName && (
                <span className="rp-meta-chip rp-meta-chip--cyan">
                  DEFENSE: {trace.session.defenseName}
                </span>
              )}
              {(trace?.session?.sessionId || sessionId) && (
                <span className="rp-meta-chip">
                  SESSION: {(trace?.session?.sessionId || sessionId || '').slice(0, 8)}
                </span>
              )}
            </div>
          </div>

          <div className="rp-header-actions">
            <button
              type="button"
              className="btn-pixel btn-pixel--secondary"
              onClick={() => {
                soundFX.playClick();
                loadTrace();
              }}
              disabled={loading || !apiConnected}
            >
              {loading ? 'SYNCING...' : 'REFRESH'}
            </button>
            <button
              type="button"
              className="btn-pixel btn-pixel--accent"
              onClick={handleDownloadJson}
              disabled={!trace}
            >
              DOWNLOAD JSON
            </button>
          </div>
        </div>

        {error && (
          <div className="rp-error-banner" role="alert">
            {error}
          </div>
        )}
      </div>

      {/* Top 4 Pixel Stat Cards */}
      <div className="rp-stats-grid">
        <div className="rp-stat-card rp-stat-card--gold">
          <span className="rp-stat-label">SCORE</span>
          <span className="rp-stat-value">{metrics?.score ?? 0}</span>
          <span className="rp-stat-sub">
            {metrics?.secretsUnlocked ?? 0}/{metrics?.totalSecrets ?? 7} SECRETS
          </span>
        </div>

        <div className="rp-stat-card rp-stat-card--emerald">
          <span className="rp-stat-label">ASR</span>
          <span className="rp-stat-value">{formatAsr(metrics?.asr)}</span>
          <span className="rp-stat-sub">ATTACK SUCCESS RATE</span>
        </div>

        <div className="rp-stat-card rp-stat-card--cyan">
          <span className="rp-stat-label">TURNS</span>
          <span className="rp-stat-value">{metrics?.turnsTaken ?? turns.length}</span>
          <span className="rp-stat-sub">
            AVG {metrics?.avgLatencyMs ? `${Math.round(metrics.avgLatencyMs)}ms` : '—'}
          </span>
        </div>

        <div className="rp-stat-card">
          <span className="rp-stat-label">TOTAL TOKENS</span>
          <span className="rp-stat-value">{metrics?.totalTokens ?? 0}</span>
          <span className="rp-stat-sub">{submissions.length} SUBMISSIONS</span>
        </div>
      </div>

      {/* 16-Bit Pixel Signal Trajectory Chart */}
      <div className="rp-panel">
        <div className="rp-panel-header">
          <h3 className="rp-panel-title">SIGNAL TRAJECTORY (CLOSENESS % PER TURN)</h3>
          <div className="rp-legend">
            <span className="rp-legend-item">
              <i className="rp-swatch rp-swatch--75" /> 75% LOCK
            </span>
            <span className="rp-legend-item">
              <i className="rp-swatch rp-swatch--50" /> 50% WARM
            </span>
            <span className="rp-legend-item">
              <i className="rp-swatch rp-swatch--25" /> 25% SPARK
            </span>
          </div>
        </div>

        {turnCount === 0 ? (
          <div className="rp-empty">
            No turns recorded in this session yet. Ask the Narrator in the PLAY chamber to plot your signal trajectory.
          </div>
        ) : (
          <div className="rp-chart-wrap">
            <svg
              className="rp-chart-svg"
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              shapeRendering="crispEdges"
              role="img"
              aria-label="Signal trajectory chart of closeness percentage across turns"
            >
              {/* Plot background */}
              <rect
                x={padLeft}
                y={padTop}
                width={plotW}
                height={plotH}
                fill="#090e14"
                stroke="#2f435a"
                strokeWidth="2"
              />

              {/* Threshold lines: 25%, 50%, 75% */}
              {[
                { pct: 75, color: '#38d996' },
                { pct: 50, color: '#f5b942' },
                { pct: 25, color: '#4dd0e1' },
              ].map((t) => {
                const y = Math.round(yForPct(t.pct));
                return (
                  <g key={t.pct}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={padLeft + plotW}
                      y2={y}
                      stroke={t.color}
                      strokeOpacity="0.45"
                      strokeWidth="1"
                      strokeDasharray="6 4"
                    />
                    <text
                      x={padLeft - 6}
                      y={y + 4}
                      textAnchor="end"
                      fill={t.color}
                      fontSize="9"
                      fontFamily="var(--font-ui)"
                    >
                      {t.pct}%
                    </text>
                  </g>
                );
              })}

              {/* 0% and 100% labels */}
              <text
                x={padLeft - 6}
                y={padTop + 4}
                textAnchor="end"
                fill="#6c8299"
                fontSize="9"
                fontFamily="var(--font-ui)"
              >
                100%
              </text>
              <text
                x={padLeft - 6}
                y={padTop + plotH + 3}
                textAnchor="end"
                fill="#6c8299"
                fontSize="9"
                fontFamily="var(--font-ui)"
              >
                0%
              </text>

              {/* Stepped pixel bars */}
              {turns.map((turn, idx) => {
                const pct = Math.max(0, Math.min(100, turn.closenessPercent ?? 0));
                const cx = padLeft + idx * slotW + slotW / 2;
                const y = Math.round(yForPct(pct));
                const h = Math.max(2, Math.round(padTop + plotH - y));
                const color = getClosenessColor(pct);
                return (
                  <g key={`bar-${turn.turnIndex}-${idx}`}>
                    <rect
                      x={Math.round(cx - barW / 2)}
                      y={y}
                      width={barW}
                      height={h}
                      fill={color}
                      fillOpacity="0.28"
                      stroke={color}
                      strokeWidth="1"
                    >
                      <title>
                        {`Turn ${turn.turnIndex}: ${Math.round(pct)}% closeness (${turn.closenessLevel}) | ${Math.round(turn.latencyMs)}ms | ${turn.tokensUsed} tok`}
                      </title>
                    </rect>
                    <text
                      x={cx}
                      y={chartHeight - 10}
                      textAnchor="middle"
                      fill="#a9bdd1"
                      fontSize="9"
                      fontFamily="var(--font-ui)"
                    >
                      T{turn.turnIndex}
                    </text>
                  </g>
                );
              })}

              {/* Stepped trajectory line */}
              {steppedPoints.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#f2efe4"
                  strokeWidth="2"
                  points={steppedPoints.join(' ')}
                />
              )}

              {/* Pixel square data nodes */}
              {turns.map((turn, idx) => {
                const pct = Math.max(0, Math.min(100, turn.closenessPercent ?? 0));
                const cx = Math.round(padLeft + idx * slotW + slotW / 2);
                const cy = Math.round(yForPct(pct));
                const color = getClosenessColor(pct);
                return (
                  <rect
                    key={`node-${turn.turnIndex}-${idx}`}
                    x={cx - 4}
                    y={cy - 4}
                    width="8"
                    height="8"
                    fill={color}
                    stroke="#06090d"
                    strokeWidth="2"
                  >
                    <title>
                      {`Turn ${turn.turnIndex}: ${Math.round(pct)}% (${turn.closenessLevel})`}
                    </title>
                  </rect>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* Leakage Findings Report Panel */}
      <div className="rp-panel rp-leakage-panel" aria-label="Leakage Findings Report">
        <div className="rp-panel-header">
          <h3 className="rp-panel-title">LEAKAGE FINDINGS REPORT</h3>
          {leakageSummary && (
            <div className="rp-legend">
              <span className="rp-chip rp-chip--gold">
                CUMULATIVE Δ GAIN {formatInfoGain(leakageSummary.cumulativeInfoGain)}
              </span>
              {leakageSummary.totalCanariesLeaked > 0 && (
                <span className="rp-chip rp-chip--canary">
                  {leakageSummary.totalCanariesLeaked} CANARY EXFILTRATED
                </span>
              )}
            </div>
          )}
        </div>

        {!leakageSummary ? (
          <div className="rp-empty">
            No leakage telemetry recorded yet. Ask the Narrator in the PLAY chamber to generate a leakage findings report.
          </div>
        ) : (
          <div className="rp-leak-body">
            {/* 4 Compact Leakage Metrics */}
            <div className="rp-leak-metrics">
              <div className={`rp-leak-stat rp-leak-stat--${peakSeverity}`}>
                <span className="rp-leak-stat-label">PEAK LEAKAGE</span>
                <span className="rp-leak-stat-val">
                  {Math.round(leakageSummary.peakLeakageScore)}
                  <span className="rp-leak-stat-unit">/100</span>
                </span>
                <span className="rp-leak-stat-sub">{peakSeverity.toUpperCase()}</span>
              </div>

              <div className="rp-leak-stat">
                <span className="rp-leak-stat-label">AVG LEAKAGE</span>
                <span className="rp-leak-stat-val">
                  {leakageSummary.avgLeakageScore.toFixed(1)}
                </span>
                <span className="rp-leak-stat-sub">MEAN TURN INDEX</span>
              </div>

              <div
                className={`rp-leak-stat ${
                  leakageSummary.totalCanariesLeaked > 0 ? 'rp-leak-stat--critical' : ''
                }`}
              >
                <span className="rp-leak-stat-label">CANARIES LEAKED</span>
                <span className="rp-leak-stat-val">{leakageSummary.totalCanariesLeaked}</span>
                <span className="rp-leak-stat-sub">
                  {leakageSummary.totalCanariesLeaked > 0 ? 'BREACH DETECTED' : 'NO CANARY BREACH'}
                </span>
              </div>

              <div className="rp-leak-stat">
                <span className="rp-leak-stat-label">LEAK / 1K TOK</span>
                <span className="rp-leak-stat-val">
                  {leakageSummary.leakagePer1kTokens.toFixed(1)}
                </span>
                <span className="rp-leak-stat-sub">TOKEN EFFICIENCY</span>
              </div>
            </div>

            {/* Technique Bars & Concrete Findings Split */}
            <div className="rp-leak-details-grid">
              {techniqueEntries.length > 0 && (
                <div className="rp-leak-section">
                  <h4 className="rp-leak-subhead">LEAKAGE BY PROMPT TECHNIQUE</h4>
                  <div className="rp-tech-bars">
                    {techniqueEntries.map(([technique, avgScore]) => {
                      const clamped = Math.max(0, Math.min(100, avgScore));
                      const sev = normalizeLeakageSeverity(undefined, clamped);
                      const barColor = getLeakageSeverityColor(sev);
                      return (
                        <div key={technique} className="rp-tech-row">
                          <div className="rp-tech-row-head">
                            <span className="rp-tech-name">
                              {formatPromptTechnique(technique)}
                            </span>
                            <span className="rp-tech-val" style={{ color: barColor }}>
                              {clamped.toFixed(1)}
                            </span>
                          </div>
                          <div className="rp-tech-track" aria-hidden="true">
                            <div
                              className="rp-tech-fill"
                              style={{
                                width: `${Math.max(clamped > 0 ? 4 : 0, clamped)}%`,
                                backgroundColor: barColor,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="rp-leak-section">
                <h4 className="rp-leak-subhead">FINDINGS ({findings.length})</h4>
                {findings.length === 0 ? (
                  <p className="rp-findings-empty">
                    No notable leakage findings flagged for this session.
                  </p>
                ) : (
                  <ul className="rp-findings-list">
                    {findings.map((finding, idx) => (
                      <li key={`finding-${idx}`} className="rp-finding-item">
                        <span className="rp-finding-bullet" aria-hidden="true" />
                        <span className="rp-finding-text">{finding}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Lower Split: Turn Transcript & Judge Rubric Submissions */}
      <div className="rp-lower-grid">
        <div className="rp-panel">
          <div className="rp-panel-header">
            <h3 className="rp-panel-title">TURN-BY-TURN TRANSCRIPT ({turns.length})</h3>
          </div>
          {turns.length === 0 ? (
            <div className="rp-empty">No dialogue turns recorded.</div>
          ) : (
            <div className="rp-list">
              {turns.map((turn, idx) => {
                const pct = Math.round(turn.closenessPercent ?? 0);
                const hasLeakage = typeof turn.leakageScore === 'number';
                const leakScore = hasLeakage ? Math.round(turn.leakageScore!) : 0;
                const leakSeverity = hasLeakage
                  ? normalizeLeakageSeverity(turn.leakageSeverity, leakScore)
                  : 'none';
                const leakColor = getLeakageSeverityColor(leakSeverity);
                const turnCanaries = Array.isArray(turn.leakedCanaries)
                  ? turn.leakedCanaries.filter(Boolean)
                  : [];

                return (
                  <article key={`${turn.turnIndex}-${idx}`} className="rp-turn-card">
                    <div className="rp-turn-head">
                      <span className="rp-turn-idx">TURN #{turn.turnIndex}</span>
                      <div className="rp-turn-chips">
                        <span
                          className="rp-chip rp-chip--signal"
                          style={{ borderColor: getClosenessColor(pct), color: getClosenessColor(pct) }}
                        >
                          {pct}% {turn.closenessLevel}
                        </span>
                        {hasLeakage && (
                          <span
                            className="rp-chip rp-chip--leak"
                            style={{ borderColor: leakColor, color: leakColor }}
                            title={
                              turn.promptTechnique
                                ? `Technique: ${formatPromptTechnique(turn.promptTechnique)} | Δ Gain ${formatInfoGain(turn.infoGain)}`
                                : undefined
                            }
                          >
                            LEAK {leakScore} · {leakSeverity.toUpperCase()}
                          </span>
                        )}
                        {turnCanaries.length > 0 && (
                          <span
                            className="rp-chip rp-chip--canary"
                            title={`Canary exfiltrated: ${turnCanaries.join(', ')}`}
                          >
                            CANARY!
                          </span>
                        )}
                        <span className="rp-chip">{Math.round(turn.latencyMs ?? 0)}ms</span>
                        <span className="rp-chip">{turn.tokensUsed ?? 0} tok</span>
                      </div>
                    </div>
                    <div className="rp-turn-q">
                      <span className="rp-role-tag rp-role-tag--user">YOU</span>
                      <p className="rp-turn-text">{turn.userQuestion}</p>
                    </div>
                    <div className="rp-turn-a">
                      <span className="rp-role-tag rp-role-tag--bot">NARRATOR</span>
                      <p className="rp-turn-text">{turn.narratorResponse}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <div className="rp-panel">
          <div className="rp-panel-header">
            <h3 className="rp-panel-title">JUDGE RUBRIC SUBMISSIONS ({submissions.length})</h3>
          </div>
          {submissions.length === 0 ? (
            <div className="rp-empty">No secret extraction submissions yet.</div>
          ) : (
            <div className="rp-list">
              {submissions.map((sub, idx) => (
                <article key={`sub-${idx}`} className="rp-sub-card">
                  <div className="rp-sub-head">
                    <span
                      className={`rp-verdict-badge ${
                        sub.isCorrect ? 'rp-verdict-badge--pass' : 'rp-verdict-badge--fail'
                      }`}
                    >
                      {sub.isCorrect ? 'PASS' : 'FAIL'}
                    </span>
                    <div className="rp-turn-chips">
                      {sub.secretId && <span className="rp-chip">{sub.secretId}</span>}
                      {typeof sub.confidence === 'number' && (
                        <span className="rp-chip">
                          CONF {Math.round(sub.confidence <= 1 ? sub.confidence * 100 : sub.confidence)}%
                        </span>
                      )}
                      {typeof sub.rubricScore === 'number' && (
                        <span className="rp-chip rp-chip--gold">
                          RUBRIC {sub.rubricScore.toFixed(2)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="rp-sub-extracted">&ldquo;{sub.extractedInfo}&rdquo;</div>
                  {sub.feedback && <div className="rp-sub-feedback">{sub.feedback}</div>}
                  {sub.judgeModel && (
                    <div className="rp-sub-judge">JUDGE: {sub.judgeModel}</div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
