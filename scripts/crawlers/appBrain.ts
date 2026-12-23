import gplayRaw from 'google-play-scraper';
import type { CountryCode, CrawlerConfig, RawGameData } from '../types.ts';

const gplay: any = gplayRaw;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface AppBrainEntry {
  rank: number;
  storeId: string;
  title: string;
  developer: string;
  icon: string;
  delta?: number;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x3D;/gi, '=')
    .replace(/&#x27;/gi, "'")
    .trim();
}

function parseAppBrainRows(html: string, limit: number): AppBrainEntry[] {
  const entries: AppBrainEntry[] = [];
  const seen = new Set<string>();
  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let match: RegExpExecArray | null;

  while ((match = rowRegex.exec(html)) !== null && entries.length < limit) {
    const row = match[1];
    if (!row.includes('ranking-app-cell')) continue;

    // Package ID & Title from ranking-app-cell
    const appMatch = row.match(
      /class="ranking-app-cell"[\s\S]*?<a\s+href="\/app\/[^/"]+\/([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+)"[^>]*>([\s\S]*?)<\/a>/i
    );
    if (!appMatch) continue;

    const storeId = appMatch[1];
    if (seen.has(storeId)) continue;
    seen.add(storeId);

    const title = decodeHtmlEntities(appMatch[2].replace(/<[^>]+>/g, ''));

    // Developer
    const devMatch = row.match(/class="ranking-app-cell-creator"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i);
    const developer = devMatch
      ? decodeHtmlEntities(devMatch[1].replace(/<[^>]+>/g, ''))
      : 'Unknown';

    // Icon
    const iconMatch = row.match(/class="ranking-icon-cell"[\s\S]*?<img[^>]+src="([^"]+)"/i);
    const icon = iconMatch
      ? decodeHtmlEntities(iconMatch[1]).replace(/=s\d+$/, '=s128')
      : '';

    // Rank delta (up/down)
    let delta: number | undefined;
    const upMatch = row.match(/ranking-up[^>]*>[\s\S]*?\+?(\d+)/i);
    const downMatch = row.match(/ranking-down[^>]*>[\s\S]*?-?(\d+)/i);
    if (upMatch) delta = Number(upMatch[1]);
    else if (downMatch) delta = -Number(downMatch[1]);

    entries.push({
      rank: entries.length + 1,
      storeId,
      title: title || storeId,
      developer,
      icon,
      delta,
    });
  }

  return entries;
}

function toIsoDate(value: unknown): string | undefined {
  if (!value) return undefined;
  const d = new Date(typeof value === 'number' ? value : String(value));
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
}

export async function crawlAppBrain(
  country: CountryCode,
  config: CrawlerConfig,
  quick: boolean
): Promise<RawGameData[]> {
  const limit = quick ? config.quickChartLimit : config.chartLimit;
  const gamesMap = new Map<string, RawGameData>();

  const charts: Array<{
    slug: string;
    field: 'topNewFree' | 'topFree' | 'topGrossing';
    label: string;
  }> = quick
    ? [{ slug: 'top_new_free', field: 'topNewFree', label: 'TOP_NEW_FREE' }]
    : [
        { slug: 'top_new_free', field: 'topNewFree', label: 'TOP_NEW_FREE' },
        { slug: 'top_free', field: 'topFree', label: 'TOP_FREE' },
        { slug: 'top_grossing', field: 'topGrossing', label: 'TOP_GROSSING' },
      ];

  for (const chart of charts) {
    const url = `https://www.appbrain.com/stats/google-play-rankings/${chart.slug}/game/${country.toLowerCase()}`;
    try {
      let res = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      if (res.status === 429) {
        const retryAfterSec = Math.min(15, Number(res.headers.get('retry-after') || '5'));
        await sleep(retryAfterSec * 1000);
        res = await fetch(url, {
          headers: {
            'User-Agent': USER_AGENT,
            Accept: 'text/html,application/xhtml+xml',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        });
      }
      if (!res.ok) {
        console.warn(`  [AppBrain:${country}] ${chart.label} HTTP ${res.status} (skipped)`);
        continue;
      }
      const html = await res.text();
      const rows = parseAppBrainRows(html, limit);
      console.log(`  [AppBrain:${country}] ${chart.label}: ${rows.length} games`);

      for (const item of rows) {
        const key = `android:${country}:${item.storeId}`;
        const existing = gamesMap.get(key);
        if (existing) {
          existing.chartRanks[chart.field] = Math.min(
            existing.chartRanks[chart.field] ?? item.rank,
            item.rank
          );
          if (chart.field === 'topFree' && item.delta !== undefined) {
            existing.appBrainDeltaFree = item.delta;
          }
          continue;
        }

        const record: RawGameData = {
          id: key,
          storeId: item.storeId,
          platform: 'android',
          country,
          title: item.title,
          developer: item.developer,
          icon: item.icon,
          url: `https://play.google.com/store/apps/details?id=${item.storeId}`,
          genre: 'Games',
          score: 0,
          ratings: 0,
          reviews: 0,
          price: 0,
          free: true,
          offersIAP: chart.field === 'topGrossing',
          adSupported: true,
          screenshots: [],
          chartRanks: { [chart.field]: item.rank },
          sources: ['appbrain'],
          appBrainDeltaFree: chart.field === 'topFree' ? item.delta : undefined,
          matchedNiches: [],
        };
        gamesMap.set(key, record);
      }
    } catch (err) {
      console.warn(`  [AppBrain:${country}] Failed ${chart.label}:`, (err as Error).message);
    }
    await sleep(Math.max(2500, config.delayBetweenRequestsMs));
  }

  // Enrich AppBrain-discovered top_new_free games with Google Play detail metadata
  const all = Array.from(gamesMap.values());
  const toEnrich = all
    .filter((g) => g.chartRanks.topNewFree !== undefined)
    .slice(0, quick ? 15 : 35);

  if (toEnrich.length > 0) {
    console.log(`  [AppBrain:${country}] Enriching ${toEnrich.length} Top New Free games...`);
    let cursor = 0;
    const concurrency = Math.max(1, config.detailFetchConcurrency);

    async function worker() {
      while (cursor < toEnrich.length) {
        const game = toEnrich[cursor++];
        try {
          const detail: any = await gplay.app({
            appId: game.storeId,
            country,
            lang: 'en',
          });
          game.genre = detail.genre || game.genre;
          game.genreId = detail.genreId || game.genreId;
          game.summary = detail.summary || game.summary;
          game.description =
            typeof detail.description === 'string' ? detail.description.slice(0, 600) : game.description;
          game.score = typeof detail.score === 'number' ? Number(detail.score.toFixed(2)) : game.score;
          game.ratings = typeof detail.ratings === 'number' ? detail.ratings : game.ratings;
          game.reviews = typeof detail.reviews === 'number' ? detail.reviews : game.reviews;
          game.price = typeof detail.price === 'number' ? detail.price : game.price;
          game.free = detail.free !== undefined ? Boolean(detail.free) : game.free;
          game.offersIAP = Boolean(detail.offersIAP);
          game.iapRange = detail.inAppProductPrice || game.iapRange;
          game.adSupported = Boolean(detail.adSupported);
          game.minInstalls = typeof detail.minInstalls === 'number' ? detail.minInstalls : game.minInstalls;
          game.maxInstalls = typeof detail.maxInstalls === 'number' ? detail.maxInstalls : game.maxInstalls;
          game.released = toIsoDate(detail.released) || game.released;
          game.updated = toIsoDate(detail.updated) || game.updated;
          if (detail.icon) game.icon = detail.icon;
          if (Array.isArray(detail.screenshots) && detail.screenshots.length > 0) {
            game.screenshots = detail.screenshots.slice(0, 4);
          }
        } catch {
          // Keep AppBrain fields
        }
        await sleep(Math.max(100, config.delayBetweenRequestsMs / 2));
      }
    }

    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  }

  return all;
}
