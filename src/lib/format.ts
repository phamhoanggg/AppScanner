import type { ConfidenceLevel, NicheQuadrant } from '../../scripts/types';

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
