import type { ProviderHealthRecord, ProviderStatus } from '../types.ts';

export const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function redactSecrets(message: string): string {
  return message
    .replace(/(key|token|secret|password|authorization)=([^&\s]+)/gi, '$1=***')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer ***');
}

export interface FetchRetryOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  maxRetries?: number;
}

/**
 * Shared resilient HTTP fetcher for all provider connectors:
 * - Bounded timeout (default 15s)
 * - Exponential backoff + jitter on 429/5xx, honoring Retry-After
 * - Immediate fail (no retry) on 401/403 credential/permission issues
 */
export async function fetchWithRetry(
  url: string,
  options: FetchRetryOptions = {}
): Promise<Response> {
  const {
    method = 'GET',
    headers = {},
    body,
    timeoutMs = 15000,
    maxRetries = 2,
  } = options;

  let lastErr: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'User-Agent': DEFAULT_USER_AGENT, ...headers },
        body,
        signal: controller.signal,
      });

      if (res.ok) return res;

      // Never retry auth/permission errors
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        return res;
      }

      // Retryable: 429 or 5xx
      if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
        const retryAfter = Number(res.headers.get('retry-after'));
        const baseDelay = Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(12000, retryAfter * 1000)
          : Math.min(8000, 1000 * Math.pow(2, attempt));
        const jitter = Math.round(Math.random() * 400);
        await sleep(baseDelay + jitter);
        continue;
      }

      return res;
    } catch (err) {
      lastErr = err as Error;
      if (attempt < maxRetries) {
        await sleep(800 * Math.pow(2, attempt) + Math.round(Math.random() * 300));
        continue;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(redactSecrets(lastErr?.message || 'Network request failed'));
}

export class ProviderRunTracker {
  private readonly startMs = Date.now();
  public requestsMade = 0;
  public recordsCollected = 0;
  private errors: string[] = [];

  constructor(
    private readonly id: string,
    private readonly name: string,
    private readonly category: ProviderHealthRecord['category'],
    private readonly enabled = true
  ) {}

  addError(err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    this.errors.push(redactSecrets(msg));
  }

  finish(note?: string): ProviderHealthRecord {
    const latencyMs = Date.now() - this.startMs;
    let status: ProviderStatus = 'success';
    if (!this.enabled) {
      status = 'disabled';
    } else if (this.recordsCollected === 0 && this.errors.length > 0) {
      status = 'failed';
    } else if (this.errors.length > 0) {
      status = 'partial';
    }

    return {
      id: this.id,
      name: this.name,
      category: this.category,
      enabled: this.enabled,
      status,
      recordsCollected: this.recordsCollected,
      requestsMade: this.requestsMade,
      latencyMs,
      lastSyncedAt: new Date().toISOString(),
      note,
      error: this.errors.length > 0 ? this.errors.slice(0, 2).join(' | ') : undefined,
    };
  }
}
