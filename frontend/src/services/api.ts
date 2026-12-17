import axios, { AxiosInstance } from 'axios';
import {
  GameResponse,
  GameStateResponse,
  ModelsCatalogResponse,
  RankInfo,
  SecretsPayload,
  SessionInfo,
  ValidationResponse,
} from '../types/game';

const API_BASE_URL = process.env.REACT_APP_API_URL || '/api';
const SESSION_STORAGE_KEY = 'gtw_session_id';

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
      const sessionId = this.getSessionId();
      if (sessionId) {
        config.headers = config.headers || {};
        config.headers['X-Session-Id'] = sessionId;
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

  // Session endpoints
  async initSession(options?: { suiteId?: string; targetModel?: string }): Promise<SessionInfo> {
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

  async exportSessionTrace(): Promise<Record<string, unknown>> {
    try {
      const response = await this.api.get('/game/session/export');
      return response.data;
    } catch (error) {
      console.error('Error exporting session trace:', error);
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
