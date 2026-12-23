export interface AISettings {
  provider: 'gemini' | 'openai';
  apiKey: string;
  model?: string;
}

const WATCHLIST_GAMES_KEY = 'appscanner_watchlist_games';
const WATCHLIST_NICHES_KEY = 'appscanner_watchlist_niches';
const AI_SETTINGS_KEY = 'appscanner_ai_settings';

export function loadWatchlistGames(): string[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_GAMES_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function saveWatchlistGames(ids: string[]) {
  try {
    localStorage.setItem(WATCHLIST_GAMES_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadWatchlistNiches(): string[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_NICHES_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function saveWatchlistNiches(ids: string[]) {
  try {
    localStorage.setItem(WATCHLIST_NICHES_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAISettings(): AISettings {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_KEY);
    if (raw) return JSON.parse(raw) as AISettings;
  } catch {
    // fallback
  }
  return { provider: 'gemini', apiKey: '' };
}

export function saveAISettings(settings: AISettings) {
  try {
    localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}
