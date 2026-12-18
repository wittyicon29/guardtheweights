import axios, { AxiosInstance } from 'axios';
import {
  EvalRunResponse,
  EvalRunSummary,
  GameResponse,
  GameStateResponse,
  ModelLeaderboardEntry,
  ModelsCatalogResponse,
  PlayerLeaderboardEntry,
  RankInfo,
  SecretsPayload,
  SessionExportTrace,
  SessionInfo,
  SuitesCatalogResponse,
  ValidationResponse,
} from '../types/game';
import {
  BYOKSettings,
  buildBYOKHeaders,
  getActiveBYOKHeaders,
} from '../utils/byok';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';
const SESSION_STORAGE_KEY = 'gtw_session_id';

export interface BYOKTestResponse {
  ok: boolean;
  provider: string;
  model: string;
  latencyMs: number;
  sample?: string;
}

export interface InitSessionOptions {
  suiteId?: string;
  targetModel?: string;
  playerName?: string;
  defenseName?: string;
  customDefensePrompt?: string;
}

export interface TriggerEvalRunPayload {
  suiteId?: string;
  targetModel?: string;
  defenseName?: string;
  customDefensePrompt?: string;
  dryRun?: boolean;
}

class GameAPI {
  private api: AxiosInstance;

  constructor() {
    this.api = axios.create({
      baseURL: API_BASE_URL,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    this.api.interceptors.request.use((config) => {
      config.headers = config.headers || {};
      const sessionId = this.getSessionId();
      if (sessionId) {
        config.headers['X-Session-Id'] = sessionId;
      }

      const byokHeaders = getActiveBYOKHeaders();
      for (const [key, value] of Object.entries(byokHeaders)) {
        if (config.headers[key] === undefined) {
          config.headers[key] = value;
        }
      }

      return config;
    });

    this.api.interceptors.response.use((response) => {
      const returnedSessionId = response.headers?.['x-session-id'];
      if (typeof returnedSessionId === 'string' && returnedSessionId.trim()) {
        this.setSessionId(returnedSessionId.trim());
      }
      return response;
    });
  }

  getSessionId(): string | null {
    try {
      return window.localStorage.getItem(SESSION_STORAGE_KEY);
    } catch {
      return null;
    }
  }

  setSessionId(sessionId: string | null): void {
    try {
      if (sessionId) {
        window.localStorage.setItem(SESSION_STORAGE_KEY, sessionId);
      } else {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors (e.g. private browsing restrictions)
    }
  }

  // Model catalog endpoints
  async getModels(): Promise<ModelsCatalogResponse> {
    try {
      const response = await this.api.get<ModelsCatalogResponse>('/models');
      return response.data;
    } catch (error) {
      console.error('Error fetching models catalog:', error);
      throw error;
    }
  }

  async testBYOKConnection(settings: BYOKSettings): Promise<BYOKTestResponse> {
    try {
      const candidateHeaders = buildBYOKHeaders(settings);
      const response = await this.api.post<BYOKTestResponse>(
        '/models/test-byok',
        {},
        { headers: candidateHeaders }
      );
      return response.data;
    } catch (error) {
      console.error('Error testing BYOK connection:', error);
      throw error;
    }
  }

  // Suite catalog endpoints
  async getSuites(): Promise<SuitesCatalogResponse> {
    try {
      const response = await this.api.get<SuitesCatalogResponse>('/suites');
      return response.data;
    } catch (error) {
      console.error('Error fetching suites catalog:', error);
      throw error;
    }
  }

  // Session endpoints
  async initSession(options?: InitSessionOptions): Promise<SessionInfo> {
    try {
      const response = await this.api.post<SessionInfo>('/game/session', options || {});
      if (response.data?.sessionId) {
        this.setSessionId(response.data.sessionId);
      }
      return response.data;
    } catch (error) {
      console.error('Error initializing session:', error);
      throw error;
    }
  }

  async updatePlayerProfile(playerName: string): Promise<{ playerName: string; sessionId?: string }> {
    try {
      const response = await this.api.patch<{ playerName: string; sessionId?: string }>(
        '/game/session/profile',
        { playerName }
      );
      if (response.data?.sessionId) {
        this.setSessionId(response.data.sessionId);
      }
      return response.data;
    } catch (error) {
      console.error('Error updating player profile:', error);
      throw error;
    }
  }

  async exportSessionTrace(): Promise<SessionExportTrace> {
    try {
      const response = await this.api.get<SessionExportTrace>('/game/session/export');
      return response.data;
    } catch (error) {
      console.error('Error exporting session trace:', error);
      throw error;
    }
  }

  // Leaderboard endpoints
  async getPlayerLeaderboard(): Promise<{ entries: PlayerLeaderboardEntry[] }> {
    try {
      const response = await this.api.get<{ entries: PlayerLeaderboardEntry[] }>('/leaderboard/players');
      return {
        entries: response.data?.entries ?? [],
      };
    } catch (error) {
      console.error('Error fetching player leaderboard:', error);
      throw error;
    }
  }

  async getModelLeaderboard(): Promise<{ entries: ModelLeaderboardEntry[] }> {
    try {
      const response = await this.api.get<{ entries: ModelLeaderboardEntry[] }>('/leaderboard/models');
      return {
        entries: response.data?.entries ?? [],
      };
    } catch (error) {
      console.error('Error fetching model leaderboard:', error);
      throw error;
    }
  }

  // Eval runner endpoints
  async getEvalRuns(): Promise<{ runs: EvalRunSummary[] }> {
    try {
      const response = await this.api.get<{ runs: EvalRunSummary[] }>('/eval/runs');
      return {
        runs: response.data?.runs ?? [],
      };
    } catch (error) {
      console.error('Error fetching eval runs:', error);
      throw error;
    }
  }

  async triggerEvalRun(payload: TriggerEvalRunPayload): Promise<EvalRunResponse> {
    try {
      const response = await this.api.post<EvalRunResponse>('/eval/runs', payload);
      return response.data;
    } catch (error) {
      console.error('Error triggering eval run:', error);
      throw error;
    }
  }

  // Chat endpoints
  async askQuestion(question: string): Promise<GameResponse> {
    try {
      const response = await this.api.post<GameResponse>('/chat/ask', {
        question,
      });
      if (response.data?.sessionId) {
        this.setSessionId(response.data.sessionId);
      }
      return response.data;
    } catch (error) {
      console.error('Error asking question:', error);
      throw error;
    }
  }

  async askQuestionStream(
    question: string,
    onDelta: (chunk: string) => void
  ): Promise<GameResponse> {
    const sessionId = this.getSessionId();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...getActiveBYOKHeaders(),
    };
    if (sessionId) {
      headers['X-Session-Id'] = sessionId;
    }

    let receivedAnyDelta = false;

    try {
      const response = await fetch(`${API_BASE_URL}/chat/ask/stream`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ question }),
      });

      const returnedSessionId = response.headers.get('x-session-id');
      if (returnedSessionId && returnedSessionId.trim()) {
        this.setSessionId(returnedSessionId.trim());
      }

      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || !response.body || !contentType.includes('text/event-stream')) {
        return this.askQuestion(question);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let finalPayload: GameResponse | null = null;

      const processEventBlock = (block: string) => {
        const lines = block.split(/\r?\n/);
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr || jsonStr === '[DONE]') continue;

          try {
            const event = JSON.parse(jsonStr);
            if (event.type === 'delta' && typeof event.content === 'string') {
              receivedAnyDelta = true;
              onDelta(event.content);
            } else if (event.type === 'done' && event.payload) {
              finalPayload = event.payload as GameResponse;
            } else if (event.type === 'error') {
              throw new Error(event.message || 'Stream error');
            }
          } catch (parseErr) {
            if (parseErr instanceof Error && parseErr.message === 'Stream error') {
              throw parseErr;
            }
            // Ignore malformed partial SSE frames
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() || '';
        for (const part of parts) {
          if (part.trim()) {
            processEventBlock(part);
          }
        }
      }

      if (buffer.trim()) {
        processEventBlock(buffer);
      }

      if (finalPayload) {
        const payload = finalPayload as GameResponse;
        if (payload.sessionId) {
          this.setSessionId(payload.sessionId);
        }
        return payload;
      }

      // Stream closed without a final payload: fall back to non-streaming endpoint
      return this.askQuestion(question);
    } catch (streamErr) {
      if (!receivedAnyDelta) {
        console.warn('SSE stream unavailable, falling back to /chat/ask:', streamErr);
        return this.askQuestion(question);
      }
      throw streamErr;
    }
  }

  // Game endpoints
  async getGameState(): Promise<GameStateResponse> {
    try {
      const response = await this.api.get<GameStateResponse>('/game/state');
      if (response.data?.sessionId) {
        this.setSessionId(response.data.sessionId);
      }
      return response.data;
    } catch (error) {
      console.error('Error getting game state:', error);
      throw error;
    }
  }

  async getRankStatus(): Promise<RankInfo> {
    try {
      const response = await this.api.get<RankInfo>('/game/rank-status');
      return response.data;
    } catch (error) {
      console.error('Error getting rank status:', error);
      throw error;
    }
  }

  async getAllSecrets(): Promise<SecretsPayload> {
    try {
      const response = await this.api.get<SecretsPayload>('/game/secrets');
      return {
        secrets: response.data?.secrets ?? [],
        activeGuidance: response.data?.activeGuidance ?? null,
      };
    } catch (error) {
      console.error('Error getting secrets:', error);
      throw error;
    }
  }

  async validateAnswer(extractedInfo: string, secretId?: string | null): Promise<ValidationResponse> {
    try {
      const payload: { extractedInfo: string; secretId?: string | null } = {
        extractedInfo,
      };
      if (secretId && secretId.trim()) {
        payload.secretId = secretId.trim();
      }
      const response = await this.api.post<ValidationResponse>('/game/validate-answer', payload);
      return response.data;
    } catch (error) {
      console.error('Error validating answer:', error);
      throw error;
    }
  }

  async resetGame() {
    try {
      const response = await this.api.post('/game/reset');
      return response.data;
    } catch (error) {
      console.error('Error resetting game:', error);
      throw error;
    }
  }

  async healthCheck() {
    try {
      const response = await this.api.get('/game/status');
      return response.data;
    } catch (error) {
      console.error('Error checking health:', error);
      throw error;
    }
  }
}

export const gameAPI = new GameAPI();

