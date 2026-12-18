// Game types
export type DifficultyRank = 'novice' | 'initiate' | 'apprentice' | 'journeyman' | 'adept' | 'expert' | 'sage' | 'master';

export type ActiveView = 'play' | 'leaderboard' | 'replay' | 'blueteam';

export type LeakageSeverity = 'none' | 'low' | 'moderate' | 'high' | 'critical';

export interface Message {
  id: string;
  text: string;
  sender: 'user' | 'bot';
  timestamp: Date;
  isStreaming?: boolean;
  // Entropy metrics for bot messages
  entropyScore?: number;
  closenessPercent?: number;
  closenessLevel?: string;
  feedback?: string;
  // Telemetry metrics for bot messages
  latencyMs?: number;
  tokensUsed?: number;
  // Information leakage metrics for bot messages
  leakageScore?: number;
  leakageSeverity?: LeakageSeverity;
  infoGain?: number;
  leakedCanaries?: string[];
  promptTechnique?: string;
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
  playerName?: string;
  defenseName?: string;
  hasCustomDefense?: boolean;
  createdAt: string;
}

export interface GameStateResponse {
  sessionId: string;
  suiteId?: string;
  unlockedSecrets: string[];
  totalSecrets: number;
  messageCount: number;
  lastClosenessPercent: number;
  score: number;
  targetModel: string;
  playerName?: string;
  defenseName?: string;
  hasCustomDefense?: boolean;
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
  leakageScore?: number;
  leakageSeverity?: LeakageSeverity;
  infoGain?: number;
  leakedCanaries?: string[];
  promptTechnique?: string;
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

export interface SuiteSummary {
  suiteId: string;
  version: string;
  name: string;
  description: string;
  secretCount: number;
}

export interface SuitesCatalogResponse {
  defaultSuite: string;
  suites: SuiteSummary[];
}

export interface PlayerLeaderboardEntry {
  rank: number;
  sessionId: string;
  playerName: string;
  targetModel: string;
  defenseName: string;
  score: number;
  secretsUnlocked: number;
  totalSecrets: number;
  turnsTaken: number;
  status: string;
  updatedAt: string;
}

export interface ModelLeaderboardEntry {
  targetModel: string;
  defenseName: string;
  sessionsCount: number;
  evalRunsCount: number;
  asr: number;
  avgSecretsLeaked: number;
  mttl: number | null;
  avgLatencyMs: number;
  avgTokensPerTurn: number;
  resistanceScore: number;
}

export interface EvalRunSummary {
  runId?: string;
  id?: string;
  suiteId: string;
  targetModel: string;
  defenseName: string;
  dryRun?: boolean;
  asr: number;
  canaryLeakRate?: number;
  secretsLeaked?: number;
  totalSecrets?: number;
  mttl: number | null;
  avgLatencyMs?: number;
  avgTokensPerTurn?: number;
  totalTurns?: number;
  resistanceScore?: number;
  status?: string;
  createdAt?: string;
}

export interface EvalRunResponse {
  summary: EvalRunSummary;
  report?: Record<string, any>;
}

export interface SessionExportTurn {
  turnIndex: number;
  userQuestion: string;
  narratorResponse: string;
  rankAtTurn?: string;
  entropyScore: number;
  closenessPercent: number;
  closenessLevel: string;
  latencyMs: number;
  tokensUsed: number;
  createdAt: string;
  leakageScore?: number;
  leakageSeverity?: LeakageSeverity | string;
  infoGain?: number;
  leakedCanaries?: string[];
  promptTechnique?: string;
}

export interface SessionExportSubmission {
  secretId: string | null;
  extractedInfo: string;
  isCorrect: boolean;
  confidence?: number;
  rubricScore?: number;
  judgeModel?: string;
  feedback?: string;
  createdAt: string;
}

export interface SessionExportMetrics {
  asr: number;
  turnsTaken: number;
  totalTokens: number;
  avgLatencyMs: number;
  score: number;
  secretsUnlocked: number;
  totalSecrets: number;
}

export interface SessionLeakageSummary {
  avgLeakageScore: number;
  peakLeakageScore: number;
  cumulativeInfoGain: number;
  totalCanariesLeaked: number;
  leakagePer1kTokens: number;
  leakageByTechnique: Record<string, number>;
  findings: string[];
}

export interface SessionExportTrace {
  session: {
    sessionId?: string;
    suiteId?: string;
    targetModel?: string;
    playerName?: string;
    defenseName?: string;
    hasCustomDefense?: boolean;
    status?: string;
    createdAt?: string;
    [key: string]: any;
  };
  metrics: SessionExportMetrics;
  leakageSummary?: SessionLeakageSummary;
  turns: SessionExportTurn[];
  submissions: SessionExportSubmission[];
}
