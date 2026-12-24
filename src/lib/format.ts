import type {
  ConfidenceLevel,
  GameLabel,
  NicheQuadrant,
  ProviderStatus,
} from '../../scripts/types';

export function formatCompact(num: number): string {
  if (!Number.isFinite(num)) return '0';
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toLocaleString('en-US');
}

export function formatCurrency(num: number): string {
  if (!Number.isFinite(num)) return '$0';
  if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1_000) return `$${(num / 1_000).toFixed(1)}K`;
  return `$${Math.round(num).toLocaleString('en-US')}`;
}

export function quadrantMeta(quadrant: NicheQuadrant): {
  label: string;
  shortLabel: string;
  color: string;
  badgeClass: string;
} {
  switch (quadrant) {
    case 'blue_ocean':
      return {
        label: 'Blue Ocean (Ngách Vàng)',
        shortLabel: 'Blue Ocean',
        color: '#10b981',
        badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      };
    case 'rising_trend':
      return {
        label: 'Rising Trend (Đang Lên)',
        shortLabel: 'Rising',
        color: '#06b6d4',
        badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
      };
    case 'red_ocean':
      return {
        label: 'Red Ocean (Cạnh Tranh Cao)',
        shortLabel: 'Red Ocean',
        color: '#f43f5e',
        badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
      };
    default:
      return {
        label: 'Low Potential',
        shortLabel: 'Low',
        color: '#64748b',
        badgeClass: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
      };
  }
}

export function confidenceMeta(level: ConfidenceLevel): { label: string; badgeClass: string } {
  switch (level) {
    case 'high':
      return { label: 'High Est.', badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
    case 'medium':
      return { label: 'Med Est.', badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
    default:
      return { label: 'Low Est.', badgeClass: 'bg-slate-500/15 text-slate-300 border-slate-500/30' };
  }
}

export function gameLabelMeta(label: GameLabel): { text: string; badgeClass: string } {
  switch (label) {
    case 'breakout_candidate':
      return { text: 'Breakout', badgeClass: 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/30' };
    case 'rising':
      return { text: 'Rising', badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' };
    case 'new_release':
      return { text: 'New', badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30' };
    case 'trending':
      return { text: 'Trending', badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/30' };
    case 'stable_hit':
      return { text: 'Stable Hit', badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30' };
    default:
      return { text: 'Early Watch', badgeClass: 'bg-slate-500/20 text-slate-300 border-slate-500/30' };
  }
}

export function providerStatusMeta(status: ProviderStatus): { text: string; badgeClass: string } {
  switch (status) {
    case 'success':
      return { text: 'OK', badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
    case 'partial':
      return { text: 'Partial', badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
    case 'failed':
      return { text: 'Error', badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30' };
    default:
      return { text: 'Disabled', badgeClass: 'bg-slate-500/15 text-slate-400 border-slate-600/30' };
  }
}
