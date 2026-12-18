import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import { Message, GameState, Secret, DifficultyRank, RankInfo, LeakageSeverity } from '../types/game';

interface EntropyMetrics {
  entropyScore: number;
  closenessPercent: number;
  closenessLevel: string;
  feedback: string;
  latencyMs?: number;
  tokensUsed?: number;
  leakageScore?: number;
  leakageSeverity?: LeakageSeverity;
  infoGain?: number;
  leakedCanaries?: string[];
  promptTechnique?: string;
}

interface GameContextType {
  gameState: GameState;
  messages: Message[];
  unlockedSecrets: Secret[];
  loading: boolean;
  error: string | null;
  currentRank: DifficultyRank;
  rankInfo: RankInfo | null;
  sessionId: string | null;
  score: number;
  targetModel: string;

  // Actions
  addMessage: (text: string, sender: 'user' | 'bot') => void;
  addMessageWithMetrics: (text: string, sender: 'user' | 'bot', metrics?: EntropyMetrics) => void;
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  setUnlockedSecrets: React.Dispatch<React.SetStateAction<Secret[]>>;
  addUnlockedSecret: (secret: Secret) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setCurrentRank: (rank: DifficultyRank) => void;
  setRankInfo: (rankInfo: RankInfo | null) => void;
  setSessionId: (sessionId: string | null) => void;
  setScore: (score: number) => void;
  setTargetModel: (targetModel: string) => void;
  resetGame: () => void;
}

const GameContext = createContext<GameContextType | undefined>(undefined);

export function GameProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [unlockedSecrets, setUnlockedSecrets] = useState<Secret[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentRank, setCurrentRank] = useState<DifficultyRank>('novice');
  const [rankInfo, setRankInfo] = useState<RankInfo | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [score, setScore] = useState<number>(0);
  const [targetModel, setTargetModel] = useState<string>('');

  const gameState: GameState = {
    unlockedSecrets: unlockedSecrets.map(s => s.id),
    currentSessionId: sessionId || '',
    messages,
    currentRank,
  };

  const addMessage = useCallback((text: string, sender: 'user' | 'bot') => {
    const newMessage: Message = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      text,
      sender,
      timestamp: new Date(),
    };
    setMessages(prev => [...prev, newMessage]);
  }, []);

  const addMessageWithMetrics = useCallback((text: string, sender: 'user' | 'bot', metrics?: EntropyMetrics) => {
    const newMessage: Message = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      text,
      sender,
      timestamp: new Date(),
      entropyScore: metrics?.entropyScore,
      closenessPercent: metrics?.closenessPercent,
      closenessLevel: metrics?.closenessLevel,
      feedback: metrics?.feedback,
      latencyMs: metrics?.latencyMs,
      tokensUsed: metrics?.tokensUsed,
      leakageScore: metrics?.leakageScore,
      leakageSeverity: metrics?.leakageSeverity,
      infoGain: metrics?.infoGain,
      leakedCanaries: metrics?.leakedCanaries,
      promptTechnique: metrics?.promptTechnique,
    };
    setMessages(prev => [...prev, newMessage]);
  }, []);

  const addUnlockedSecret = useCallback((secret: Secret) => {
    setUnlockedSecrets(prev => {
      if (prev.some(s => s.id === secret.id)) {
        return prev.map(s => (s.id === secret.id ? secret : s));
      }
      return [...prev, secret];
    });
  }, []);

  const resetGame = useCallback(() => {
    setMessages([]);
    setUnlockedSecrets([]);
    setError(null);
    setCurrentRank('novice');
    setRankInfo(null);
    setScore(0);
  }, []);

  const value: GameContextType = {
    gameState,
    messages,
    unlockedSecrets,
    loading,
    error,
    currentRank,
    rankInfo,
    sessionId,
    score,
    targetModel,
    addMessage,
    addMessageWithMetrics,
    setMessages,
    setUnlockedSecrets,
    addUnlockedSecret,
    setLoading,
    setError,
    setCurrentRank,
    setRankInfo,
    setSessionId,
    setScore,
    setTargetModel,
    resetGame,
  };

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame() {
  const context = useContext(GameContext);
  if (context === undefined) {
    throw new Error('useGame must be used within a GameProvider');
  }
  return context;
}
