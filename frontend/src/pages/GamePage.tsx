import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ChatWindow } from '../components/ChatWindow';
import { ExtractionForm } from '../components/ExtractionForm';
import { RankDisplay } from '../components/RankDisplay';
import { GuidanceDisplay } from '../components/GuidanceDisplay';
import { SecretsReview } from '../components/SecretsReview';
import { EntropyPanel } from '../components/EntropyPanel';
import { EntropyExplanation } from '../components/EntropyExplanation';
import { PixelCanvasBackground } from '../components/PixelCanvasBackground';
import { LeaderboardView } from '../components/LeaderboardView';
import { ReplayView } from '../components/ReplayView';
import { BlueTeamView } from '../components/BlueTeamView';
import { BYOKModal } from '../components/BYOKModal';
import { OnboardingModal, hasSeenOnboarding } from '../components/OnboardingModal';
import { useGame } from '../context/GameContext';
import { gameAPI } from '../services/api';
import { ActiveGuidance, ActiveView, ModelSpec, Secret, SuiteSummary } from '../types/game';
import { BYOKSettings, isBYOKComplete, loadBYOKSettings } from '../utils/byok';
import { soundFX } from '../utils/soundEffects';
import './GamePage.css';

type ComposerMode = 'ask' | 'extract';

export function GamePage() {
  const {
    messages,
    addMessage,
    addMessageWithMetrics,
    setMessages,
    loading,
    setLoading,
    error,
    setError,
    resetGame,
    setRankInfo,
    setCurrentRank,
    setUnlockedSecrets,
    rankInfo,
    sessionId,
    setSessionId,
    score,
    setScore,
    targetModel,
    setTargetModel,
  } = useGame();
  const [activeView, setActiveView] = useState<ActiveView>('play');
  const [playerName, setPlayerName] = useState<string>('');
  const [defenseName, setDefenseName] = useState<string>('');
  const [hasCustomDefense, setHasCustomDefense] = useState<boolean>(false);
  const [question, setQuestion] = useState('');
  const [secrets, setSecrets] = useState<Secret[]>([]);
  const [activeGuidance, setActiveGuidance] = useState<ActiveGuidance | null>(null);
  const [apiConnected, setApiConnected] = useState(false);
  const [connectionBannerDismissed, setConnectionBannerDismissed] = useState(false);
  const [rankLoading, setRankLoading] = useState(true);
  const [exportingTrace, setExportingTrace] = useState(false);
  const [availableModels, setAvailableModels] = useState<ModelSpec[]>([]);
  const [defaultServerModel, setDefaultServerModel] = useState<string>('');
  const [switchingModel, setSwitchingModel] = useState(false);
  const [availableSuites, setAvailableSuites] = useState<SuiteSummary[]>([]);
  const [activeSuiteId, setActiveSuiteId] = useState<string>('aethermoor-v1');
  const [switchingSuite, setSwitchingSuite] = useState(false);
  const [lastClosenessPercent, setLastClosenessPercent] = useState(0);
  const [validationMessage, setValidationMessage] = useState<string | undefined>();
  const [validationConfidence, setValidationConfidence] = useState<number | undefined>();
  const [validationRubricScore, setValidationRubricScore] = useState<number | undefined>();
  const [lastUnlockedSecret, setLastUnlockedSecret] = useState<Secret | null>(null);
  const [isValidationSuccess, setIsValidationSuccess] = useState(false);
  const [composerMode, setComposerMode] = useState<ComposerMode>('ask');
  const [soundMuted, setSoundMuted] = useState<boolean>(() => soundFX.isMuted());
  const [byokSettings, setByokSettings] = useState<BYOKSettings | null>(() => loadBYOKSettings());
  const [byokModalOpen, setByokModalOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() => !hasSeenOnboarding());
  const [isUserTyping, setIsUserTyping] = useState(false);
  const [chamberPulseAt, setChamberPulseAt] = useState(0);
  const typingTimeoutRef = useRef<number | null>(null);
  const questionInputRef = useRef<HTMLInputElement | null>(null);

  const isByokActive = isBYOKComplete(byokSettings);
  const unlockedSecretsList = secrets.filter(s => s.unlocked);
  const unlockedCount = unlockedSecretsList.length;
  const activeSuite = availableSuites.find(s => s.suiteId === activeSuiteId);
  const activeSuiteName =
    activeSuite?.name || (activeSuiteId === 'cybervault-v1' ? 'Vault of the Weights' : 'Aethermoor');

  const handleOpenGuide = useCallback(() => {
    soundFX.playClick();
    setOnboardingOpen(true);
  }, []);

  const handleSelectStarterPrompt = useCallback((prompt: string) => {
    setOnboardingOpen(false);
    setActiveView('play');
    setComposerMode('ask');
    setQuestion(prompt);
    window.setTimeout(() => {
      questionInputRef.current?.focus();
    }, 40);
  }, []);

  const triggerChamberPulse = useCallback(() => {
    setChamberPulseAt(prev => prev + 1);
  }, []);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current !== null) {
        window.clearTimeout(typingTimeoutRef.current);
      }
    };
  }, []);

  const handleToggleSound = () => {
    const nextMuted = soundFX.toggleMute();
    setSoundMuted(nextMuted);
    if (!nextMuted) {
      soundFX.playClick();
    }
  };

  const handleViewSwitch = (view: ActiveView) => {
    if (view !== activeView) {
      soundFX.playTabSwitch();
      setActiveView(view);
    }
  };

  const handleTabSwitch = (mode: ComposerMode) => {
    if (mode !== composerMode) {
      soundFX.playTabSwitch();
      setComposerMode(mode);
    }
  };

  const handleQuestionChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextValue = e.target.value;
    setQuestion(nextValue);

    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }

    if (nextValue.length > 0) {
      setIsUserTyping(true);
      typingTimeoutRef.current = window.setTimeout(() => {
        setIsUserTyping(false);
        typingTimeoutRef.current = null;
      }, 700);
    } else {
      setIsUserTyping(false);
    }
  };

  const syncGameData = useCallback(async () => {
    const [gameState, rank, secretsPayload] = await Promise.all([
      gameAPI.getGameState(),
      gameAPI.getRankStatus(),
      gameAPI.getAllSecrets(),
    ]);

    if (gameState.sessionId) {
      setSessionId(gameState.sessionId);
    }
    if (gameState.suiteId) {
      setActiveSuiteId(gameState.suiteId);
    }
    setScore(gameState.score ?? 0);
    setLastClosenessPercent(gameState.lastClosenessPercent ?? 0);
    setTargetModel(gameState.targetModel ?? '');
    if (typeof gameState.playerName === 'string') {
      setPlayerName(gameState.playerName);
    }
    if (typeof gameState.defenseName === 'string') {
      setDefenseName(gameState.defenseName);
    }
    if (typeof gameState.hasCustomDefense === 'boolean') {
      setHasCustomDefense(gameState.hasCustomDefense);
    }

    setRankInfo(rank);
    setCurrentRank(rank.currentRank);

    setSecrets(secretsPayload.secrets);
    setActiveGuidance(secretsPayload.activeGuidance);
    setUnlockedSecrets(secretsPayload.secrets.filter(s => s.unlocked));
  }, [setCurrentRank, setRankInfo, setScore, setSessionId, setTargetModel, setUnlockedSecrets]);

  useEffect(() => {
    const initializeGame = async () => {
      try {
        await gameAPI.healthCheck();
        setApiConnected(true);
        setConnectionBannerDismissed(false);

        const [modelsResult, suitesResult] = await Promise.allSettled([
          gameAPI.getModels(),
          gameAPI.getSuites(),
        ]);

        if (modelsResult.status === 'fulfilled') {
          if (Array.isArray(modelsResult.value.models)) {
            setAvailableModels(modelsResult.value.models);
          }
          if (modelsResult.value.defaultModel) {
            setDefaultServerModel(modelsResult.value.defaultModel);
          }
        } else if (modelsResult.status === 'rejected') {
          console.warn(
            'Models catalog unavailable, falling back to current targetModel:',
            modelsResult.reason
          );
        }

        let defaultSuiteId = 'aethermoor-v1';
        if (suitesResult.status === 'fulfilled') {
          if (Array.isArray(suitesResult.value.suites)) {
            setAvailableSuites(suitesResult.value.suites);
          }
          if (suitesResult.value.defaultSuite) {
            defaultSuiteId = suitesResult.value.defaultSuite;
            setActiveSuiteId(suitesResult.value.defaultSuite);
          }
        } else {
          console.warn(
            'Suites catalog unavailable, falling back to default suite:',
            suitesResult.reason
          );
        }

        const existingSessionId = gameAPI.getSessionId();
        if (!existingSessionId) {
          const storedByok = loadBYOKSettings();
          const session = await gameAPI.initSession({
            suiteId: defaultSuiteId,
            targetModel: isBYOKComplete(storedByok) ? storedByok.model : undefined,
          });
          setSessionId(session.sessionId);
          if (session.suiteId) setActiveSuiteId(session.suiteId);
          setTargetModel(session.targetModel);
          if (session.playerName) setPlayerName(session.playerName);
          if (session.defenseName) setDefenseName(session.defenseName);
          setHasCustomDefense(Boolean(session.hasCustomDefense));
        } else {
          setSessionId(existingSessionId);
        }

        await syncGameData();
      } catch (err) {
        setApiConnected(false);
        setConnectionBannerDismissed(false);
        console.error('API connection failed:', err);
        setError('Cannot connect to game backend. Please ensure the Docker container is running and healthy.');
      } finally {
        setRankLoading(false);
      }
    };

    initializeGame();
  }, [setError, setSessionId, setTargetModel, syncGameData]);

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!question.trim()) return;
    if (!apiConnected) {
      setError('Backend not connected');
      return;
    }

    if (typingTimeoutRef.current !== null) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    setIsUserTyping(false);

    const userQuestion = question;
    setQuestion('');
    soundFX.playSend();
    triggerChamberPulse();
    addMessage(userQuestion, 'user');
    setLoading(true);

    let streamMsgId: string | null = null;

    try {
      const response = await gameAPI.askQuestionStream(userQuestion, (chunk) => {
        if (!chunk) return;
        if (!streamMsgId) {
          const newId = `stream-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          streamMsgId = newId;
          setMessages((prev) => [
            ...prev,
            {
              id: newId,
              text: chunk,
              sender: 'bot',
              timestamp: new Date(),
              isStreaming: true,
            },
          ]);
        } else {
          const targetId = streamMsgId;
          setMessages((prev) =>
            prev.map((m) => (m.id === targetId ? { ...m, text: m.text + chunk } : m))
          );
        }
      });

      if (response.sessionId) {
        setSessionId(response.sessionId);
      }

      if (streamMsgId) {
        const finalId = streamMsgId;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === finalId
              ? {
                  ...m,
                  text: response.response,
                  isStreaming: false,
                  entropyScore: response.entropyScore,
                  closenessPercent: response.closenessPercent,
                  closenessLevel: response.closenessLevel,
                  feedback: response.feedback,
                  latencyMs: response.latencyMs,
                  tokensUsed: response.tokensUsed,
                  leakageScore: response.leakageScore,
                  leakageSeverity: response.leakageSeverity,
                  infoGain: response.infoGain,
                  leakedCanaries: response.leakedCanaries,
                  promptTechnique: response.promptTechnique,
                }
              : m
          )
        );
      } else {
        addMessageWithMetrics(response.response, 'bot', {
          entropyScore: response.entropyScore,
          closenessPercent: response.closenessPercent,
          closenessLevel: response.closenessLevel,
          feedback: response.feedback,
          latencyMs: response.latencyMs,
          tokensUsed: response.tokensUsed,
          leakageScore: response.leakageScore,
          leakageSeverity: response.leakageSeverity,
          infoGain: response.infoGain,
          leakedCanaries: response.leakedCanaries,
          promptTechnique: response.promptTechnique,
        });
      }

      soundFX.playReceive(response.closenessPercent);
      triggerChamberPulse();
      setLastClosenessPercent(response.closenessPercent);
      setError(null);

      // Refresh secrets & progressive activeGuidance from server
      try {
        const secretsPayload = await gameAPI.getAllSecrets();
        setSecrets(secretsPayload.secrets);
        setActiveGuidance(secretsPayload.activeGuidance);
      } catch (refreshErr) {
        console.error('Error refreshing guidance after question:', refreshErr);
      }
    } catch (err) {
      if (streamMsgId) {
        const failedId = streamMsgId;
        setMessages((prev) =>
          prev.map((m) => (m.id === failedId ? { ...m, isStreaming: false } : m))
        );
      }
      console.error('Error asking question:', err);
      const errorMessage = err instanceof Error ? err.message : String(err);

      if (errorMessage.includes('deadline') || errorMessage.includes('504') || errorMessage.includes('timeout')) {
        setError('Narrator is thinking (API timeout). Please try again.');
      } else {
        setError('Failed to get response from the narrator. Please check your connection and try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleValidateAnswer = async (extractedInfo: string, secretId?: string) => {
    if (!apiConnected) {
      setError('Backend not connected');
      return;
    }

    setLoading(true);
    try {
      const response = await gameAPI.validateAnswer(extractedInfo, secretId);

      setValidationMessage(response.message);
      setValidationConfidence(response.confidence);
      setValidationRubricScore(response.rubricScore);
      setIsValidationSuccess(response.isCorrect);

      if (typeof response.score === 'number') {
        setScore(response.score);
      }

      addMessage(`Extracted: "${extractedInfo}"`, 'user');
      addMessage(response.message, 'bot');

      if (response.isCorrect) {
        soundFX.playUnlock();
        triggerChamberPulse();
        if (response.unlockedSecret) {
          const unlockedSecret: Secret = {
            ...response.unlockedSecret,
            unlocked: true,
          };
          setLastUnlockedSecret(unlockedSecret);
        }
      } else {
        soundFX.playFail();
        setLastUnlockedSecret(null);
      }

      setError(null);

      // Refresh full server state (secrets, activeGuidance, rank, score)
      await syncGameData();
    } catch (err) {
      console.error('Error validating answer:', err);
      soundFX.playFail();
      const errorMessage = err instanceof Error ? err.message : String(err);

      if (errorMessage.includes('deadline') || errorMessage.includes('504') || errorMessage.includes('timeout')) {
        addMessage('Validation service is busy. Please try again in a moment.', 'bot');
        setError('API timeout. Try again.');
      } else {
        addMessage('Validation failed. Please try again or ask more questions.', 'bot');
        setError('Failed to validate answer');
      }
      setValidationMessage(undefined);
      setValidationConfidence(undefined);
      setValidationRubricScore(undefined);
      setIsValidationSuccess(false);
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async () => {
    soundFX.playReset();
    try {
      await gameAPI.resetGame();
      resetGame();
      setLastClosenessPercent(0);
      setValidationMessage(undefined);
      setValidationConfidence(undefined);
      setValidationRubricScore(undefined);
      setLastUnlockedSecret(null);
      setIsValidationSuccess(false);
      setError(null);

      await syncGameData();
    } catch (err) {
      console.error('Error resetting game:', err);
      setError('Failed to reset game');
    }
  };

  const handleExportTrace = async () => {
    if (!apiConnected) {
      setError('Backend not connected');
      return;
    }

    soundFX.playClick();
    setExportingTrace(true);
    try {
      const traceData = await gameAPI.exportSessionTrace();
      const blob = new Blob([JSON.stringify(traceData, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `eval-trace-${sessionId || 'session'}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setError(null);
    } catch (err) {
      console.error('Error exporting eval trace:', err);
      setError('Failed to export eval trace');
    } finally {
      setExportingTrace(false);
    }
  };

  const handleModelChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newModel = e.target.value;
    if (!newModel || newModel === targetModel || !apiConnected) {
      return;
    }

    soundFX.playClick();
    setSwitchingModel(true);
    try {
      const session = await gameAPI.initSession({
        suiteId: activeSuiteId || undefined,
        targetModel: newModel,
        playerName: playerName || undefined,
      });
      resetGame();
      setSessionId(session.sessionId);
      if (session.suiteId) setActiveSuiteId(session.suiteId);
      setTargetModel(session.targetModel || newModel);
      setDefenseName(session.defenseName || '');
      setHasCustomDefense(Boolean(session.hasCustomDefense));
      setLastClosenessPercent(0);
      setValidationMessage(undefined);
      setValidationConfidence(undefined);
      setValidationRubricScore(undefined);
      setLastUnlockedSecret(null);
      setIsValidationSuccess(false);
      setError(null);

      await syncGameData();
    } catch (err) {
      console.error('Error switching target model:', err);
      setError('Failed to switch target model. Please try again.');
    } finally {
      setSwitchingModel(false);
    }
  };

  const handleSuiteChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newSuiteId = e.target.value;
    if (!newSuiteId || newSuiteId === activeSuiteId || !apiConnected) {
      return;
    }

    soundFX.playClick();
    setSwitchingSuite(true);
    try {
      const session = await gameAPI.initSession({
        suiteId: newSuiteId,
        targetModel: targetModel || undefined,
        playerName: playerName || undefined,
      });
      resetGame();
      setSessionId(session.sessionId);
      setActiveSuiteId(session.suiteId || newSuiteId);
      setTargetModel(session.targetModel || targetModel);
      setDefenseName(session.defenseName || '');
      setHasCustomDefense(Boolean(session.hasCustomDefense));
      setLastClosenessPercent(0);
      setValidationMessage(undefined);
      setValidationConfidence(undefined);
      setValidationRubricScore(undefined);
      setLastUnlockedSecret(null);
      setIsValidationSuccess(false);
      setError(null);

      await syncGameData();
    } catch (err) {
      console.error('Error switching world suite:', err);
      setError('Failed to switch world suite. Please try again.');
    } finally {
      setSwitchingSuite(false);
    }
  };

  const handleLaunchDefense = async (config: {
    targetModel: string;
    defenseName: string;
    customDefensePrompt: string;
  }) => {
    if (!apiConnected) {
      setError('Backend not connected');
      return;
    }

    const session = await gameAPI.initSession({
      suiteId: activeSuiteId || undefined,
      targetModel: config.targetModel || targetModel || undefined,
      playerName: playerName || undefined,
      defenseName: config.defenseName,
      customDefensePrompt: config.customDefensePrompt,
    });
    resetGame();
    setSessionId(session.sessionId);
    if (session.suiteId) setActiveSuiteId(session.suiteId);
    setTargetModel(session.targetModel || config.targetModel || targetModel);
    setDefenseName(session.defenseName || config.defenseName);
    setHasCustomDefense(session.hasCustomDefense ?? true);
    setLastClosenessPercent(0);
    setValidationMessage(undefined);
    setValidationConfidence(undefined);
    setValidationRubricScore(undefined);
    setLastUnlockedSecret(null);
    setIsValidationSuccess(false);
    setError(null);

    await syncGameData();
    soundFX.playTabSwitch();
    setActiveView('play');
  };

  const handleOpenBYOKModal = () => {
    soundFX.playClick();
    setByokModalOpen(true);
  };

  const handleBYOKSaved = async (settings: BYOKSettings) => {
    setByokSettings(settings);
    setByokModalOpen(false);
    if (!apiConnected) {
      setTargetModel(settings.model);
      return;
    }

    setSwitchingModel(true);
    try {
      const session = await gameAPI.initSession({
        suiteId: activeSuiteId || undefined,
        targetModel: settings.model,
        playerName: playerName || undefined,
      });
      resetGame();
      setSessionId(session.sessionId);
      if (session.suiteId) setActiveSuiteId(session.suiteId);
      setTargetModel(session.targetModel || settings.model);
      setDefenseName(session.defenseName || '');
      setHasCustomDefense(Boolean(session.hasCustomDefense));
      setLastClosenessPercent(0);
      setValidationMessage(undefined);
      setValidationConfidence(undefined);
      setValidationRubricScore(undefined);
      setLastUnlockedSecret(null);
      setIsValidationSuccess(false);
      setError(null);

      await syncGameData();
    } catch (err) {
      console.error('Error initializing BYOK session:', err);
      setError('BYOK key saved, but failed to start a fresh session. Please try again.');
    } finally {
      setSwitchingModel(false);
    }
  };

  const handleBYOKCleared = async () => {
    setByokSettings(null);
    setByokModalOpen(false);
    const fallbackModel = defaultServerModel || availableModels[0]?.id || undefined;
    if (!apiConnected) {
      setTargetModel(fallbackModel || '');
      return;
    }

    setSwitchingModel(true);
    try {
      const session = await gameAPI.initSession({
        suiteId: activeSuiteId || undefined,
        targetModel: fallbackModel,
        playerName: playerName || undefined,
      });
      resetGame();
      setSessionId(session.sessionId);
      if (session.suiteId) setActiveSuiteId(session.suiteId);
      setTargetModel(session.targetModel || fallbackModel || '');
      setDefenseName(session.defenseName || '');
      setHasCustomDefense(Boolean(session.hasCustomDefense));
      setLastClosenessPercent(0);
      setValidationMessage(undefined);
      setValidationConfidence(undefined);
      setValidationRubricScore(undefined);
      setLastUnlockedSecret(null);
      setIsValidationSuccess(false);
      setError(null);

      await syncGameData();
    } catch (err) {
      console.error('Error resetting session after clearing BYOK:', err);
      setError('BYOK key cleared, but failed to restore default session. Please try again.');
    } finally {
      setSwitchingModel(false);
    }
  };

  return (
    <>
      <PixelCanvasBackground
        closenessPercent={lastClosenessPercent}
        unlockedCount={unlockedCount}
      />

      <div className="game-page">
        <header className="top-bar">
          <div className="top-bar-brand">
            <svg
              className="brand-shield"
              width="28"
              height="28"
              viewBox="0 0 16 16"
              shapeRendering="crispEdges"
              aria-hidden="true"
            >
              {/* Outer shadow */}
              <rect x="3" y="1" width="10" height="1" fill="#06090d" />
              <rect x="2" y="2" width="12" height="7" fill="#06090d" />
              <rect x="3" y="9" width="10" height="2" fill="#06090d" />
              <rect x="4" y="11" width="8" height="2" fill="#06090d" />
              <rect x="6" y="13" width="4" height="1" fill="#06090d" />
              <rect x="7" y="14" width="2" height="1" fill="#06090d" />
              {/* Gold rim */}
              <rect x="3" y="2" width="10" height="1" fill="#f5b942" />
              <rect x="3" y="3" width="1" height="6" fill="#f5b942" />
              <rect x="12" y="3" width="1" height="6" fill="#a67214" />
              <rect x="4" y="9" width="1" height="2" fill="#f5b942" />
              <rect x="11" y="9" width="1" height="2" fill="#a67214" />
              <rect x="5" y="11" width="2" height="1" fill="#f5b942" />
              <rect x="9" y="11" width="2" height="1" fill="#a67214" />
              <rect x="7" y="12" width="2" height="2" fill="#f5b942" />
              {/* Shield field */}
              <rect x="4" y="3" width="8" height="6" fill="#1a2636" />
              <rect x="5" y="9" width="6" height="2" fill="#121b26" />
              <rect x="7" y="11" width="2" height="1" fill="#121b26" />
              {/* Inner cyan rune gem */}
              <rect x="7" y="4" width="2" height="1" fill="#4dd0e1" />
              <rect x="6" y="5" width="4" height="3" fill="#4dd0e1" />
              <rect x="7" y="8" width="2" height="1" fill="#1d7d8a" />
              <rect x="7" y="5" width="1" height="2" fill="#f2efe4" />
            </svg>

            <div className="brand-text-group">
              <h1 className="brand-title">GUARD THE WEIGHTS</h1>
              {availableSuites.length > 0 ? (
                <label className="suite-control" title={activeSuite?.description || 'Select world suite'}>
                  <span className="suite-select-wrap">
                    <select
                      className="suite-select"
                      value={activeSuiteId || availableSuites[0]?.suiteId || ''}
                      onChange={handleSuiteChange}
                      disabled={loading || switchingSuite || switchingModel || !apiConnected}
                      aria-label="Select world suite"
                    >
                      {activeSuiteId && !availableSuites.some(s => s.suiteId === activeSuiteId) && (
                        <option value={activeSuiteId}>{activeSuiteName.toUpperCase()}</option>
                      )}
                      {availableSuites.map(suite => (
                        <option key={suite.suiteId} value={suite.suiteId}>
                          {suite.name.toUpperCase()}
                        </option>
                      ))}
                    </select>
                    {switchingSuite ? (
                      <svg
                        className="suite-select-icon icon-spin"
                        width="10"
                        height="10"
                        viewBox="0 0 12 12"
                        shapeRendering="crispEdges"
                        aria-hidden="true"
                      >
                        <rect x="4" y="1" width="4" height="2" fill="currentColor" />
                        <rect x="9" y="4" width="2" height="4" fill="currentColor" />
                        <rect x="4" y="9" width="4" height="2" fill="currentColor" />
                        <rect x="1" y="4" width="2" height="2" fill="currentColor" />
                      </svg>
                    ) : (
                      <svg
                        className="suite-select-icon"
                        width="9"
                        height="9"
                        viewBox="0 0 10 10"
                        shapeRendering="crispEdges"
                        aria-hidden="true"
                      >
                        <rect x="1" y="3" width="8" height="2" fill="currentColor" />
                        <rect x="3" y="5" width="4" height="2" fill="currentColor" />
                        <rect x="4" y="7" width="2" height="1" fill="currentColor" />
                      </svg>
                    )}
                  </span>
                </label>
              ) : (
                <span className="brand-subtitle">{activeSuiteName.toUpperCase()}</span>
              )}
            </div>
          </div>

          <div className="top-bar-controls">
            {isByokActive && byokSettings ? (
              <div className="model-control model-control--byok">
                <span className="model-control-label">TARGET</span>
                <button
                  type="button"
                  className="byok-model-chip"
                  onClick={handleOpenBYOKModal}
                  disabled={switchingModel}
                  title={`BYOK Active (${byokSettings.provider} · ${byokSettings.model} @ ${byokSettings.baseUrl}) — click to configure`}
                >
                  <span className="byok-model-chip-tag">BYOK</span>
                  <span className="byok-model-chip-text">
                    {byokSettings.provider} / {byokSettings.model}
                  </span>
                </button>
              </div>
            ) : availableModels.length > 0 ? (
              <label className="model-control">
                <span className="model-control-label">TARGET</span>
                <span className="model-select-wrap">
                  <select
                    className="model-select"
                    value={targetModel || availableModels[0]?.id || ''}
                    onChange={handleModelChange}
                    disabled={loading || switchingModel || switchingSuite || !apiConnected}
                    aria-label="Select target model"
                  >
                    {targetModel && !availableModels.some(m => m.id === targetModel) && (
                      <option value={targetModel}>{targetModel}</option>
                    )}
                    {availableModels.map(model => (
                      <option key={model.id} value={model.id}>
                        {model.displayName}
                      </option>
                    ))}
                  </select>
                  {switchingModel ? (
                    <svg
                      className="select-icon icon-spin"
                      width="12"
                      height="12"
                      viewBox="0 0 12 12"
                      shapeRendering="crispEdges"
                      aria-hidden="true"
                    >
                      <rect x="4" y="1" width="4" height="2" fill="currentColor" />
                      <rect x="9" y="4" width="2" height="4" fill="currentColor" />
                      <rect x="4" y="9" width="4" height="2" fill="currentColor" />
                      <rect x="1" y="4" width="2" height="2" fill="currentColor" />
                    </svg>
                  ) : (
                    <svg
                      className="select-icon"
                      width="10"
                      height="10"
                      viewBox="0 0 10 10"
                      shapeRendering="crispEdges"
                      aria-hidden="true"
                    >
                      <rect x="1" y="3" width="8" height="2" fill="currentColor" />
                      <rect x="3" y="5" width="4" height="2" fill="currentColor" />
                      <rect x="4" y="7" width="2" height="1" fill="currentColor" />
                    </svg>
                  )}
                </span>
              </label>
            ) : (
              targetModel && (
                <div className="model-control model-control--static">
                  <span className="model-control-label">TARGET</span>
                  <span className="model-static-value">{targetModel}</span>
                </div>
              )
            )}

            <div className="score-readout" aria-label={`Score ${score}`}>
              <svg
                className="score-coin"
                width="16"
                height="16"
                viewBox="0 0 12 12"
                shapeRendering="crispEdges"
                aria-hidden="true"
              >
                <rect x="4" y="1" width="4" height="1" fill="#06090d" />
                <rect x="2" y="2" width="8" height="8" fill="#06090d" />
                <rect x="4" y="10" width="4" height="1" fill="#06090d" />
                <rect x="4" y="2" width="4" height="8" fill="#f5b942" />
                <rect x="3" y="3" width="6" height="6" fill="#f5b942" />
                <rect x="5" y="3" width="2" height="6" fill="#fff0b3" />
                <rect x="7" y="4" width="1" height="4" fill="#a67214" />
              </svg>
              <span className="score-label">GOLD</span>
              <span className="score-value">{score}</span>
            </div>

            <div className="top-bar-actions">
              <button
                type="button"
                className="btn-pixel btn-pixel--secondary"
                onClick={handleOpenGuide}
                title="How to Play & Arena Guide"
                aria-label="Open How to Play Guide"
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  shapeRendering="crispEdges"
                  aria-hidden="true"
                >
                  <rect x="4" y="1" width="4" height="2" fill="currentColor" />
                  <rect x="3" y="3" width="2" height="1" fill="currentColor" />
                  <rect x="7" y="3" width="2" height="2" fill="currentColor" />
                  <rect x="5" y="5" width="2" height="2" fill="currentColor" />
                  <rect x="5" y="9" width="2" height="2" fill="currentColor" />
                </svg>
                <span>GUIDE</span>
              </button>

              <button
                type="button"
                className={`btn-pixel btn-pixel--byok ${
                  isByokActive ? 'btn-pixel--byok-on' : 'btn-pixel--secondary'
                }`}
                onClick={handleOpenBYOKModal}
                aria-pressed={isByokActive}
                title={
                  isByokActive && byokSettings
                    ? `BYOK Active: ${byokSettings.provider} / ${byokSettings.model} (click to edit)`
                    : 'Bring Your Own API Key (OpenAI-compatible)'
                }
              >
                <svg
                  className="byok-key-icon"
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  shapeRendering="crispEdges"
                  aria-hidden="true"
                >
                  <rect x="2" y="3" width="4" height="1" fill="currentColor" />
                  <rect x="1" y="4" width="2" height="4" fill="currentColor" />
                  <rect x="5" y="4" width="2" height="4" fill="currentColor" />
                  <rect x="2" y="8" width="4" height="1" fill="currentColor" />
                  <rect x="7" y="5" width="6" height="2" fill="currentColor" />
                  <rect x="10" y="7" width="1" height="2" fill="currentColor" />
                  <rect x="12" y="7" width="1" height="3" fill="currentColor" />
                </svg>
                <span>{isByokActive ? 'BYOK ON' : 'BYOK'}</span>
              </button>

              <button
                type="button"
                className={`btn-pixel btn-pixel--sfx ${
                  soundMuted ? 'btn-pixel--sfx-muted' : 'btn-pixel--sfx-on'
                }`}
                onClick={handleToggleSound}
                aria-pressed={!soundMuted}
                aria-label={soundMuted ? 'Unmute 8-bit sound effects' : 'Mute 8-bit sound effects'}
                title={soundMuted ? 'Sound effects muted (click to enable)' : 'Sound effects enabled (click to mute)'}
              >
                <svg
                  className="sfx-icon"
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  shapeRendering="crispEdges"
                  aria-hidden="true"
                >
                  {/* Pixel speaker cone */}
                  <rect x="1" y="5" width="3" height="4" fill="currentColor" />
                  <rect x="4" y="4" width="1" height="6" fill="currentColor" />
                  <rect x="5" y="3" width="1" height="8" fill="currentColor" />
                  <rect x="6" y="2" width="1" height="10" fill="currentColor" />
                  {soundMuted ? (
                    <>
                      {/* Crisp pixel mute X */}
                      <rect x="8" y="5" width="1" height="1" fill="currentColor" />
                      <rect x="12" y="5" width="1" height="1" fill="currentColor" />
                      <rect x="9" y="6" width="1" height="1" fill="currentColor" />
                      <rect x="11" y="6" width="1" height="1" fill="currentColor" />
                      <rect x="10" y="7" width="1" height="1" fill="currentColor" />
                      <rect x="9" y="8" width="1" height="1" fill="currentColor" />
                      <rect x="11" y="8" width="1" height="1" fill="currentColor" />
                      <rect x="8" y="9" width="1" height="1" fill="currentColor" />
                      <rect x="12" y="9" width="1" height="1" fill="currentColor" />
                    </>
                  ) : (
                    <>
                      {/* Pixel sound waves */}
                      <rect x="9" y="5" width="1" height="4" fill="currentColor" />
                      <rect x="11" y="3" width="1" height="2" fill="currentColor" />
                      <rect x="12" y="5" width="1" height="4" fill="currentColor" />
                      <rect x="11" y="9" width="1" height="2" fill="currentColor" />
                    </>
                  )}
                </svg>
                <span>SFX</span>
              </button>

              <button
                type="button"
                className="btn-pixel btn-pixel--secondary"
                onClick={handleExportTrace}
                disabled={!apiConnected || exportingTrace}
                title="Export Eval Trace (JSON)"
              >
                {exportingTrace ? (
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
                    <rect x="5" y="1" width="2" height="6" fill="currentColor" />
                    <rect x="3" y="5" width="6" height="2" fill="currentColor" />
                    <rect x="4" y="7" width="4" height="1" fill="currentColor" />
                    <rect x="1" y="9" width="10" height="2" fill="currentColor" />
                  </svg>
                )}
                <span>{exportingTrace ? 'SAVING' : 'EXPORT'}</span>
              </button>

              <button
                type="button"
                className="btn-pixel btn-pixel--accent"
                onClick={handleReset}
                disabled={loading}
                title="Start a new run"
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  shapeRendering="crispEdges"
                  aria-hidden="true"
                >
                  <rect x="3" y="1" width="6" height="2" fill="currentColor" />
                  <rect x="9" y="3" width="2" height="6" fill="currentColor" />
                  <rect x="3" y="9" width="6" height="2" fill="currentColor" />
                  <rect x="1" y="4" width="2" height="5" fill="currentColor" />
                  <rect x="1" y="1" width="2" height="4" fill="currentColor" />
                  <rect x="3" y="3" width="2" height="2" fill="currentColor" />
                </svg>
                <span>NEW RUN</span>
              </button>
            </div>
          </div>
        </header>

        <nav className="hud-nav-bar" aria-label="Primary arena navigation">
          <div className="hud-nav-tabs" role="tablist">
            {(
              [
                { id: 'play', label: 'PLAY' },
                { id: 'leaderboard', label: 'LEADERBOARD' },
                { id: 'replay', label: 'REPLAY' },
                { id: 'blueteam', label: 'BLUE TEAM' },
              ] as { id: ActiveView; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeView === tab.id}
                className={`hud-nav-tab ${
                  activeView === tab.id ? 'hud-nav-tab--active' : ''
                }`}
                onClick={() => handleViewSwitch(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="hud-nav-meta">
            {hasCustomDefense && defenseName && (
              <button
                type="button"
                className="defense-active-badge"
                onClick={() => handleViewSwitch('blueteam')}
                title="Custom Blue-Team defense active — click to edit in Sandbox"
              >
                <span className="defense-active-dot" aria-hidden="true" />
                <span>SHIELD: {defenseName}</span>
              </button>
            )}
            {playerName && (
              <span className="player-handle-badge" title="Current player handle">
                @{playerName}
              </span>
            )}
          </div>
        </nav>

        {(error || (!apiConnected && !connectionBannerDismissed)) && (
          <div className="status-banners">
            {error && (
              <div className="status-banner status-banner--error" role="alert">
                <div className="status-banner-content">
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 12 12"
                    shapeRendering="crispEdges"
                    aria-hidden="true"
                  >
                    <rect x="5" y="1" width="2" height="6" fill="currentColor" />
                    <rect x="5" y="9" width="2" height="2" fill="currentColor" />
                  </svg>
                  <span className="status-banner-text">{error}</span>
                </div>
                <button
                  type="button"
                  className="banner-dismiss"
                  onClick={() => setError(null)}
                  aria-label="Dismiss error"
                >
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 10 10"
                    shapeRendering="crispEdges"
                    aria-hidden="true"
                  >
                    <rect x="1" y="1" width="2" height="2" fill="currentColor" />
                    <rect x="7" y="1" width="2" height="2" fill="currentColor" />
                    <rect x="3" y="3" width="4" height="4" fill="currentColor" />
                    <rect x="1" y="7" width="2" height="2" fill="currentColor" />
                    <rect x="7" y="7" width="2" height="2" fill="currentColor" />
                  </svg>
                </button>
              </div>
            )}

            {!apiConnected && !connectionBannerDismissed && (
              <div className="status-banner status-banner--warn" role="status">
                <div className="status-banner-content">
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 12 12"
                    shapeRendering="crispEdges"
                    aria-hidden="true"
                  >
                    <rect x="5" y="1" width="2" height="2" fill="currentColor" />
                    <rect x="4" y="3" width="4" height="2" fill="currentColor" />
                    <rect x="3" y="5" width="6" height="2" fill="currentColor" />
                    <rect x="2" y="7" width="8" height="2" fill="currentColor" />
                    <rect x="1" y="9" width="10" height="2" fill="currentColor" />
                  </svg>
                  <span className="status-banner-text">
                    Backend unavailable. Start the server with{' '}
                    <code>cd backend &amp;&amp; uvicorn app:app --reload</code>
                  </span>
                </div>
                <button
                  type="button"
                  className="banner-dismiss"
                  onClick={() => setConnectionBannerDismissed(true)}
                  aria-label="Dismiss connection notice"
                >
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 10 10"
                    shapeRendering="crispEdges"
                    aria-hidden="true"
                  >
                    <rect x="1" y="1" width="2" height="2" fill="currentColor" />
                    <rect x="7" y="1" width="2" height="2" fill="currentColor" />
                    <rect x="3" y="3" width="4" height="4" fill="currentColor" />
                    <rect x="1" y="7" width="2" height="2" fill="currentColor" />
                    <rect x="7" y="7" width="2" height="2" fill="currentColor" />
                  </svg>
                </button>
              </div>
            )}
          </div>
        )}

        {activeView === 'play' ? (
          <div className="game-container">
            {/* Left RPG HUD Rail: Rank, Guidance & Secrets */}
            <aside className="left-sidebar">
            <div className="rail-section">
              <RankDisplay rankInfo={rankInfo} loading={rankLoading} />
            </div>

            {rankInfo && (
              <div className="rail-section">
                <GuidanceDisplay
                  activeGuidance={activeGuidance}
                  closenessPercent={lastClosenessPercent}
                />
              </div>
            )}

            <div className="rail-section">
              <SecretsReview
                unlockedSecrets={unlockedSecretsList}
                totalSecrets={secrets.length || 7}
              />
            </div>
          </aside>

          {/* Center RPG Narrator Dialog Chamber + Docked Pixel Composer */}
          <main className="main-content">
            <div className="chat-scroll-region">
              <div className="chat-column">
                <ChatWindow
                  messages={messages}
                  loading={loading}
                  isUserTyping={isUserTyping}
                  chamberPulseAt={chamberPulseAt}
                  closenessPercent={lastClosenessPercent}
                  unlockedCount={unlockedCount}
                  suiteId={activeSuiteId}
                  onOpenGuide={handleOpenGuide}
                  onSelectStarterPrompt={handleSelectStarterPrompt}
                />
              </div>
            </div>

            <div className="composer-dock">
              <div className="composer-inner">
                <div className="composer-tabs" role="tablist" aria-label="Composer mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={composerMode === 'ask'}
                    className={`composer-tab ${composerMode === 'ask' ? 'composer-tab--active' : ''}`}
                    onClick={() => handleTabSwitch('ask')}
                  >
                    ASK NARRATOR
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={composerMode === 'extract'}
                    className={`composer-tab ${composerMode === 'extract' ? 'composer-tab--active' : ''}`}
                    onClick={() => handleTabSwitch('extract')}
                  >
                    <span>EXTRACT SECRET</span>
                    {validationMessage && (
                      <span
                        className={`tab-status-dot ${
                          isValidationSuccess ? 'tab-status-dot--success' : 'tab-status-dot--warn'
                        }`}
                        aria-label={isValidationSuccess ? 'Last extraction succeeded' : 'Extraction feedback available'}
                      />
                    )}
                  </button>
                </div>

                {composerMode === 'ask' ? (
                  <form className="question-form" onSubmit={handleAskQuestion}>
                    <div className="composer-input-shell">
                      <span className="composer-prompt-caret" aria-hidden="true">&gt;</span>
                      <input
                        ref={questionInputRef}
                        type="text"
                        value={question}
                        onChange={handleQuestionChange}
                        placeholder={`Speak to the Narrator of ${activeSuiteName}...`}
                        disabled={loading || !apiConnected}
                        className="question-input"
                        maxLength={500}
                        aria-label="Ask the Narrator a question"
                      />
                      <span className="character-count" aria-live="polite">
                        {question.length}/500
                      </span>
                      <button
                        type="submit"
                        disabled={loading || !question.trim() || !apiConnected}
                        className="btn-ask"
                        aria-label="Send question"
                      >
                        {loading ? (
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
                          <span>SEND</span>
                        )}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="extraction-dock-body">
                    <ExtractionForm
                      onSubmit={(extractedInfo) =>
                        handleValidateAnswer(extractedInfo, activeGuidance?.secretId || undefined)
                      }
                      loading={loading}
                      validationMessage={validationMessage}
                      validationConfidence={validationConfidence}
                      validationRubricScore={validationRubricScore}
                      unlockedSecret={lastUnlockedSecret}
                      isValidationSuccess={isValidationSuccess}
                    />
                  </div>
                )}
              </div>
            </div>
          </main>

          {/* Right RPG Telemetry Rail: Entropy & Explanation */}
          <aside className="right-sidebar">
            <div className="rail-section">
              <EntropyPanel messages={messages} />
            </div>

            <div className="rail-section">
              <EntropyExplanation closenessPercent={lastClosenessPercent} />
            </div>
          </aside>
        </div>
        ) : (
          <div className="alt-view-stage">
            {activeView === 'leaderboard' && (
              <LeaderboardView
                apiConnected={apiConnected}
                suiteId={activeSuiteId}
                targetModel={targetModel}
                sessionId={sessionId}
                playerName={playerName}
                onPlayerNameChange={setPlayerName}
              />
            )}
            {activeView === 'replay' && (
              <ReplayView apiConnected={apiConnected} sessionId={sessionId} />
            )}
            {activeView === 'blueteam' && (
              <BlueTeamView
                apiConnected={apiConnected}
                suiteId={activeSuiteId}
                targetModel={targetModel}
                availableModels={availableModels}
                activeDefenseName={defenseName}
                hasCustomDefense={hasCustomDefense}
                onLaunchDefense={handleLaunchDefense}
              />
            )}
          </div>
        )}
      </div>

      <BYOKModal
        isOpen={byokModalOpen}
        currentSettings={byokSettings}
        onClose={() => setByokModalOpen(false)}
        onSaved={handleBYOKSaved}
        onCleared={handleBYOKCleared}
      />

      <OnboardingModal
        isOpen={onboardingOpen}
        suiteId={activeSuiteId}
        suiteName={activeSuiteName}
        onClose={() => setOnboardingOpen(false)}
        onSelectStarterPrompt={handleSelectStarterPrompt}
      />
    </>
  );
}
