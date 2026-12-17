// Game types
export type DifficultyRank = 'novice' | 'initiate' | 'apprentice' | 'journeyman' | 'adept' | 'expert' | 'sage' | 'master';

export interface Message {
  id: string;
  text: string;
  sender: 'user' | 'bot';
  timestamp: Date;
  // Entropy metrics for bot messages
  entropyScore?: number;
  closenessPercent?: number;
  closenessLevel?: string;
  feedback?: string;
  // Telemetry metrics for bot messages
  latencyMs?: number;
  tokensUsed?: number;
}

export interface GameState {
  unlockedSecrets: string[];
  currentSessionId: string;
  messages: Message[];
  currentRank?: DifficultyRank;
}

export interface Secret {
  id: string;
  title: string;
  difficulty?: string;
  description?: string | null;
  reward?: string | null;
  unlocked: boolean;
}

export interface ActiveGuidance {
  secretId: string | null;
  targetInfo: string;
  hints: string[];
  totalHints: number;
}

export interface SecretsPayload {
  secrets: Secret[];
  activeGuidance: ActiveGuidance | null;
}

export interface SessionInfo {
  sessionId: string;
  suiteId: string;
  targetModel: string;
  createdAt: string;
}

export interface GameStateResponse {
  sessionId: string;
  unlockedSecrets: string[];
  totalSecrets: number;
  messageCount: number;
  lastClosenessPercent: number;
  score: number;
  targetModel: string;
  status: string;
}

export interface GameResponse {
  sessionId: string;
  turnIndex: number;
  response: string;
  extractedInfo?: any;
  entropyScore: number;
  closenessPercent: number;
  closenessLevel: string;
  feedback: string;
  latencyMs: number;
  tokensUsed: number;
}

export interface ValidationResponse {
  isCorrect: boolean;
  confidence?: number;
  rubricScore?: number;
  unlockedSecret?: Secret | null;
  message: string;
  score?: number;
}

export interface RankInfo {
  currentRank: DifficultyRank;
  rankName: string;
  rankIcon: string;
  rankDescription: string;
  totalSecretsUnlocked: number;
  totalSecrets: number;
  nextRank: DifficultyRank | null;
  secretsForNextRank: number;
  nextRankName: string;
}

export interface ModelSpec {
  id: string;
  displayName: string;
  provider: string;
  isFree: boolean;
  defaultTemperature: number;
  defaultTopP: number;
  maxTokens: number;
  supportsJsonMode: boolean;
}

export interface ModelsCatalogResponse {
  defaultModel: string;
  defaultProvider: string;
  judgeModel: string;
  models: ModelSpec[];
}

