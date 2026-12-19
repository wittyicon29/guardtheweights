export interface BYOKSettings {
  enabled: boolean;
  provider: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  useForJudge: boolean;
}

export interface BYOKPreset {
  id: string;
  buttonLabel: string;
  provider: string;
  baseUrl: string;
  model: string;
}

export const BYOK_STORAGE_KEY = 'gtw_byok_config';

export const BYOK_PRESETS: BYOKPreset[] = [
  {
    id: 'openrouter',
    buttonLabel: 'OPENROUTER',
    provider: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'prime-intellect/intellect-4:free',
  },
  {
    id: 'groq',
    buttonLabel: 'GROQ',
    provider: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'qwen/qwen3.8-27b',
  },
  {
    id: 'openai',
    buttonLabel: 'OPENAI',
    provider: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  {
    id: 'nvidia',
    buttonLabel: 'NVIDIA NIM',
    provider: 'NVIDIA NIM',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    model: 'minimaxai/minimax-m3.1-flash',
  },
  {
    id: 'sambanova',
    buttonLabel: 'SAMBANOVA',
    provider: 'SambaNova',
    baseUrl: 'https://api.sambanova.ai/v1',
    model: 'GLM-5.3',
  },
  {
    id: 'together',
    buttonLabel: 'TOGETHER',
    provider: 'Together AI',
    baseUrl: 'https://api.together.xyz/v1',
    model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
  },
  {
    id: 'custom',
    buttonLabel: 'CUSTOM',
    provider: 'Custom',
    baseUrl: '',
    model: '',
  },
];

export function isBYOKComplete(settings: BYOKSettings | null | undefined): settings is BYOKSettings {
  if (!settings || !settings.enabled) return false;
  return Boolean(
    settings.baseUrl.trim() &&
    settings.apiKey.trim() &&
    settings.model.trim()
  );
}

export function buildBYOKHeaders(settings: BYOKSettings): Record<string, string> {
  const baseUrl = settings.baseUrl.trim();
  const apiKey = settings.apiKey.trim();
  const model = settings.model.trim();
  if (!baseUrl || !apiKey || !model) {
    return {};
  }

  return {
    'X-BYOK-Base-Url': baseUrl,
    'X-BYOK-Api-Key': apiKey,
    'X-BYOK-Model': model,
    'X-BYOK-Provider': settings.provider.trim() || 'Custom',
    'X-BYOK-Use-For-Judge': settings.useForJudge ? 'true' : 'false',
  };
}

export function loadBYOKSettings(): BYOKSettings | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) {
      return null;
    }
    const raw = window.sessionStorage.getItem(BYOK_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<BYOKSettings>;
    if (!parsed || typeof parsed !== 'object') return null;

    return {
      enabled: Boolean(parsed.enabled),
      provider: typeof parsed.provider === 'string' ? parsed.provider : 'Custom',
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : '',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model: typeof parsed.model === 'string' ? parsed.model : '',
      useForJudge: Boolean(parsed.useForJudge),
    };
  } catch {
    return null;
  }
}

export function saveBYOKSettings(settings: BYOKSettings): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) {
      return;
    }
    const normalized: BYOKSettings = {
      enabled: Boolean(settings.enabled),
      provider: settings.provider.trim() || 'Custom',
      baseUrl: settings.baseUrl.trim(),
      apiKey: settings.apiKey.trim(),
      model: settings.model.trim(),
      useForJudge: Boolean(settings.useForJudge),
    };
    window.sessionStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions)
  }
}

export function clearBYOKSettings(): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) {
      return;
    }
    window.sessionStorage.removeItem(BYOK_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getActiveBYOKHeaders(): Record<string, string> {
  const settings = loadBYOKSettings();
  if (!isBYOKComplete(settings)) {
    return {};
  }
  return buildBYOKHeaders(settings);
}
