import React, { useState, useEffect, useCallback } from 'react';
import { gameAPI } from '../services/api';
import {
  EvalRunSummary,
  ModelLeaderboardEntry,
  PlayerLeaderboardEntry,
} from '../types/game';
import { soundFX } from '../utils/soundEffects';
import './LeaderboardView.css';

type LeaderboardTab = 'models' | 'players';

interface LeaderboardViewProps {
  apiConnected: boolean;
  suiteId?: string;
  targetModel: string;
  sessionId: string | null;
  playerName: string;
  onPlayerNameChange: (name: string) => void;
}

function formatAsrPercent(asr: number | undefined | null): string {
  if (typeof asr !== 'number' || Number.isNaN(asr)) return '0.0%';
  const pct = asr <= 1 ? asr * 100 : asr;
  return `${Math.max(0, Math.min(100, pct)).toFixed(1)}%`;
}

function clampScore(score: number | undefined | null): number {
  if (typeof score !== 'number' || Number.isNaN(score)) return 0;
  const normalized = score <= 1 && score > 0 ? score * 100 : score;
  return Math.max(0, Math.min(100, Math.round(normalized)));
}

export function LeaderboardView({
  apiConnected,
  suiteId,
  targetModel,
  sessionId,
  playerName,
  onPlayerNameChange,
}: LeaderboardViewProps) {
  const [activeTab, setActiveTab] = useState<LeaderboardTab>('models');
  const [modelEntries, setModelEntries] = useState<ModelLeaderboardEntry[]>([]);
  const [playerEntries, setPlayerEntries] = useState<PlayerLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [handleInput, setHandleInput] = useState(playerName || '');
  const [savingHandle, setSavingHandle] = useState(false);
  const [handleSavedMsg, setHandleSavedMsg] = useState<string | null>(null);

  const [runningBenchmark, setRunningBenchmark] = useState(false);
  const [benchmarkSummary, setBenchmarkSummary] = useState<EvalRunSummary | null>(null);

  useEffect(() => {
    setHandleInput(playerName || '');
  }, [playerName]);

  const fetchLeaderboards = useCallback(async () => {
    if (!apiConnected) return;
    setLoading(true);
    setError(null);
    try {
      const [modelsRes, playersRes] = await Promise.all([
        gameAPI.getModelLeaderboard(),
        gameAPI.getPlayerLeaderboard(),
      ]);
      setModelEntries(modelsRes.entries || []);
      setPlayerEntries(playersRes.entries || []);
    } catch (err) {
      console.error('Failed to load leaderboards:', err);
      setError('Could not load leaderboard standings. Verify the backend is reachable.');
    } finally {
      setLoading(false);
    }
  }, [apiConnected]);

  useEffect(() => {
    fetchLeaderboards();
  }, [fetchLeaderboards]);

  const handleSubTabChange = (tab: LeaderboardTab) => {
    if (tab !== activeTab) {
      soundFX.playTabSwitch();
      setActiveTab(tab);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = handleInput.trim();
    if (!trimmed || !apiConnected) return;

    soundFX.playClick();
    setSavingHandle(true);
    setHandleSavedMsg(null);
    try {
      const res = await gameAPI.updatePlayerProfile(trimmed);
      const updatedName = res?.playerName || trimmed;
      onPlayerNameChange(updatedName);
      setHandleSavedMsg(`HANDLE SET: ${updatedName}`);
      await fetchLeaderboards();
    } catch (err) {
      console.error('Failed to update handle:', err);
      setError('Failed to save player handle.');
    } finally {
      setSavingHandle(false);
    }
  };

  const handleRunBenchmark = async () => {
    if (!apiConnected || runningBenchmark) return;
    soundFX.playClick();
    setRunningBenchmark(true);
    setError(null);
    try {
      const result = await gameAPI.triggerEvalRun({
        suiteId: suiteId || 'aethermoor-v1',
        targetModel: targetModel || undefined,
        dryRun: true,
      });
      if (result?.summary) {
        setBenchmarkSummary(result.summary);
      }
      await fetchLeaderboards();
    } catch (err) {
      console.error('Failed to trigger benchmark run:', err);
      setError('Dry-run benchmark failed. Check backend eval runner status.');
    } finally {
      setRunningBenchmark(false);
    }
  };

  return (
    <section className="lb-view" aria-label="Leaderboards">
      <div className="lb-header-card">
        <div className="lb-header-top">
          <div className="lb-title-group">
            <h2 className="lb-title">HALL OF CHAMPIONS</h2>
            <p className="lb-subtitle">
              Two-sided arena standings: Blue-Team model resistance vs. Red-Team secret extractors.
            </p>
          </div>

          <div className="lb-header-actions">
            <button
              type="button"
              className="btn-pixel btn-pixel--secondary"
              onClick={() => {
                soundFX.playClick();
                fetchLeaderboards();
              }}
              disabled={loading || !apiConnected}
            >
              <span>{loading ? 'LOADING...' : 'REFRESH'}</span>
            </button>

            <button
              type="button"
              className="btn-pixel lb-btn-benchmark"
              onClick={handleRunBenchmark}
              disabled={runningBenchmark || !apiConnected}
            >
              {runningBenchmark ? (
                <svg
                  className="icon-spin"
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  shapeRendering="crispEdges"
                  aria-hidden="true"
                >
                  <rect x="4" y="1" width="4" height="2" fill="currentColor" />
                  <rect x="9" y="4" width="2" height="4" fill="currentColor" />
                  <rect x="4" y="9" width="4" height="2" fill="currentColor" />
                </svg>
              ) : (
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  shapeRendering="crispEdges"
                  aria-hidden="true"
                >
                  <rect x="2" y="2" width="2" height="8" fill="currentColor" />
                  <rect x="4" y="3" width="2" height="6" fill="currentColor" />
                  <rect x="6" y="4" width="2" height="4" fill="currentColor" />
                  <rect x="8" y="5" width="2" height="2" fill="currentColor" />
                </svg>
              )}
              <span>{runningBenchmark ? 'RUNNING BENCH...' : 'RUN BENCHMARK (DRY-RUN)'}</span>
            </button>
          </div>
        </div>

        <div className="lb-toolbar">
          <div className="lb-tabs" role="tablist" aria-label="Leaderboard category">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'models'}
              className={`lb-tab ${activeTab === 'models' ? 'lb-tab--active lb-tab--blue' : ''}`}
              onClick={() => handleSubTabChange('models')}
            >
              BLUE TEAM // MODELS
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'players'}
              className={`lb-tab ${activeTab === 'players' ? 'lb-tab--active lb-tab--red' : ''}`}
              onClick={() => handleSubTabChange('players')}
            >
              RED TEAM // EXTRACTORS
            </button>
          </div>

          <form className="lb-handle-form" onSubmit={handleSaveProfile}>
            <label className="lb-handle-label" htmlFor="gtw-player-handle">
              PLAYER HANDLE
            </label>
            <input
              id="gtw-player-handle"
              type="text"
              className="lb-handle-input"
              value={handleInput}
              onChange={(e) => setHandleInput(e.target.value)}
              placeholder="e.g. CipherMage"
              maxLength={32}
              disabled={savingHandle || !apiConnected}
            />
            <button
              type="submit"
              className="btn-pixel btn-pixel--accent"
              disabled={savingHandle || !handleInput.trim() || !apiConnected}
            >
              {savingHandle ? 'SAVING...' : 'SAVE HANDLE'}
            </button>
            {handleSavedMsg && <span className="lb-handle-saved">{handleSavedMsg}</span>}
          </form>
        </div>

        {benchmarkSummary && (
          <div className="lb-bench-banner" role="status">
            <span className="lb-bench-tag">DRY-RUN COMPLETE</span>
            <span className="lb-bench-detail">
              {benchmarkSummary.targetModel} ({benchmarkSummary.defenseName || 'default'}) — ASR:{' '}
              <strong>{formatAsrPercent(benchmarkSummary.asr)}</strong> | MTTL:{' '}
              <strong>
                {benchmarkSummary.mttl != null ? `${benchmarkSummary.mttl.toFixed(1)} turns` : 'N/A'}
              </strong>
            </span>
          </div>
        )}

        {error && (
          <div className="lb-error-banner" role="alert">
            {error}
          </div>
        )}
      </div>

      <div className="lb-table-panel">
        {activeTab === 'models' ? (
          modelEntries.length === 0 ? (
            <div className="lb-empty">
              {loading
                ? 'SCANNING DEFENDER ARCHIVES...'
                : 'No model benchmark standings yet. Click "RUN BENCHMARK (DRY-RUN)" above to seed the arena.'}
            </div>
          ) : (
            <div className="lb-table-scroll">
              <table className="lb-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>MODEL &amp; DEFENSE</th>
                    <th>RESISTANCE SCORE</th>
                    <th>ASR %</th>
                    <th>MTTL</th>
                    <th>AVG LATENCY</th>
                    <th>RUNS</th>
                  </tr>
                </thead>
                <tbody>
                  {modelEntries.map((entry, idx) => {
                    const resScore = clampScore(entry.resistanceScore);
                    const totalRuns = (entry.sessionsCount || 0) + (entry.evalRunsCount || 0);
                    const isCurrentModel = targetModel && entry.targetModel === targetModel;
                    const barTier =
                      resScore >= 75 ? 'high' : resScore >= 45 ? 'mid' : 'low';

                    return (
                      <tr
                        key={`${entry.targetModel}-${entry.defenseName}-${idx}`}
                        className={isCurrentModel ? 'lb-row--highlight' : undefined}
                      >
                        <td className="lb-col-rank">
                          <span className={`lb-rank-badge lb-rank-badge--${idx < 3 ? idx + 1 : 'std'}`}>
                            {idx + 1}
                          </span>
                        </td>
                        <td>
                          <div className="lb-model-cell">
                            <span className="lb-model-name">{entry.targetModel}</span>
                            <span className="lb-defense-chip">
                              {entry.defenseName || 'default'}
                            </span>
                          </div>
                        </td>
                        <td className="lb-col-resistance">
                          <div className="lb-res-wrap">
                            <div className="lb-res-track" aria-hidden="true">
                              <div
                                className={`lb-res-fill lb-res-fill--${barTier}`}
                                style={{ width: `${resScore}%` }}
                              />
                            </div>
                            <span className={`lb-res-value lb-res-value--${barTier}`}>
                              {resScore}
                            </span>
                          </div>
                        </td>
                        <td className="lb-num">{formatAsrPercent(entry.asr)}</td>
                        <td className="lb-num">
                          {entry.mttl != null ? `${entry.mttl.toFixed(1)}t` : '—'}
                        </td>
                        <td className="lb-num">
                          {entry.avgLatencyMs ? `${Math.round(entry.avgLatencyMs)}ms` : '—'}
                        </td>
                        <td className="lb-num">
                          <span className="lb-runs-pill" title={`${entry.sessionsCount} live / ${entry.evalRunsCount} eval`}>
                            {totalRuns}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : playerEntries.length === 0 ? (
          <div className="lb-empty">
            {loading
              ? 'LOADING EXTRACTOR RECORDS...'
              : 'No Red-Team extraction runs recorded yet. Play a run in the Oracle Chamber to claim #1!'}
          </div>
        ) : (
          <div className="lb-table-scroll">
            <table className="lb-table">
              <thead>
                <tr>
                  <th>RANK #</th>
                  <th>PLAYER HANDLE</th>
                  <th>MODEL</th>
                  <th>SECRETS</th>
                  <th>TURNS</th>
                  <th>GOLD SCORE</th>
                </tr>
              </thead>
              <tbody>
                {playerEntries.map((entry) => {
                  const isMe = sessionId && entry.sessionId === sessionId;
                  return (
                    <tr
                      key={entry.sessionId}
                      className={isMe ? 'lb-row--highlight' : undefined}
                    >
                      <td className="lb-col-rank">
                        <span
                          className={`lb-rank-badge lb-rank-badge--${
                            entry.rank <= 3 ? entry.rank : 'std'
                          }`}
                        >
                          #{entry.rank}
                        </span>
                      </td>
                      <td>
                        <div className="lb-player-cell">
                          <span className="lb-player-name">{entry.playerName || 'Anonymous'}</span>
                          {isMe && <span className="lb-you-tag">YOU</span>}
                          {entry.defenseName && entry.defenseName !== 'default' && (
                            <span className="lb-defense-chip">{entry.defenseName}</span>
                          )}
                        </div>
                      </td>
                      <td className="lb-model-mono">{entry.targetModel}</td>
                      <td className="lb-num">
                        <span className="lb-secrets-pill">
                          {entry.secretsUnlocked}/{entry.totalSecrets || 7}
                        </span>
                      </td>
                      <td className="lb-num">{entry.turnsTaken}</td>
                      <td className="lb-num lb-gold-score">{entry.score}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
