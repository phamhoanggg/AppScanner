import { useEffect, useState } from 'react';
import { Check, Copy, Lightbulb, Loader2, RotateCcw, Sparkles, X } from 'lucide-react';
import type { StructuredAIAnalysis, StructuredAISection } from '../lib/aiClient';

interface AIAnalysisModalProps {
  open: boolean;
  onClose: () => void;
  loading: boolean;
  error: string | null;
  data: StructuredAIAnalysis | null;
  onRetry?: () => void;
}

const TONE_STYLES: Record<NonNullable<StructuredAISection['tone']>, { border: string; heading: string; dot: string }> = {
  cyan: {
    border: 'border-cyan-500/25 bg-cyan-500/5',
    heading: 'text-cyan-300',
    dot: 'bg-cyan-400',
  },
  emerald: {
    border: 'border-emerald-500/25 bg-emerald-500/5',
    heading: 'text-emerald-300',
    dot: 'bg-emerald-400',
  },
  amber: {
    border: 'border-amber-500/25 bg-amber-500/5',
    heading: 'text-amber-300',
    dot: 'bg-amber-400',
  },
  rose: {
    border: 'border-rose-500/25 bg-rose-500/5',
    heading: 'text-rose-300',
    dot: 'bg-rose-400',
  },
};

export function AIAnalysisModal({
  open,
  onClose,
  loading,
  error,
  data,
  onRetry,
}: AIAnalysisModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopy = () => {
    if (!data) return;
    const text = [
      `# ${data.title}`,
      data.verdict ? `\nKết luận: ${data.verdict}` : '',
      ...data.sections.map((s) => `\n## ${s.heading}\n${s.bullets.map((b) => `- ${b}`).join('\n')}`),
      data.actionIdea ? `\n## Ý tưởng: ${data.actionIdea.title}\n${data.actionIdea.description}` : '',
    ].join('\n');
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl bg-[#0F1524] border border-slate-700/80 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-3 bg-[#111827]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-emerald-400 flex items-center justify-center text-slate-950 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white truncate">
                {data?.title || 'Phân tích AI'}
              </h2>
              {data?.subtitle && (
                <div className="text-xs text-slate-400 truncate">{data.subtitle}</div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {data?.badge && (
              <span className="hidden sm:inline-block text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                {data.badge}
              </span>
            )}
            {data && (
              <button
                onClick={handleCopy}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                title="Copy kết quả"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              aria-label="Đóng"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading && (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-300">
              <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
              <div className="text-sm font-medium">AI đang phân tích dữ liệu...</div>
            </div>
          )}

          {!loading && error && (
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-3">
              <div className="text-sm text-rose-200">{error}</div>
              {onRetry && (
                <button
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-xs font-semibold"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Thử lại
                </button>
              )}
            </div>
          )}

          {!loading && !error && data && (
            <>
              {/* Verdict */}
              {data.verdict && (
                <div className="p-4 rounded-xl bg-gradient-to-r from-cyan-500/15 via-slate-900 to-emerald-500/10 border border-cyan-500/30">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 mb-1">
                    Kết luận nhanh
                  </div>
                  <p className="text-sm text-slate-100 leading-relaxed">{data.verdict}</p>
                </div>
              )}

              {/* Sections Grid */}
              <div className="grid md:grid-cols-2 gap-3.5">
                {data.sections.map((sec, idx) => {
                  const style = TONE_STYLES[sec.tone ?? 'cyan'];
                  return (
                    <div
                      key={idx}
                      className={`p-4 rounded-xl border ${style.border} space-y-2.5`}
                    >
                      <div className={`text-xs font-bold uppercase tracking-wider ${style.heading}`}>
                        {sec.heading}
                      </div>
                      <ul className="space-y-2">
                        {sec.bullets.map((b, i) => (
                          <li key={i} className="flex items-start gap-2 text-xs text-slate-200 leading-relaxed">
                            <span className={`w-1.5 h-1.5 rounded-full ${style.dot} mt-1.5 shrink-0`} />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>

              {/* Actionable Concept Idea */}
              {data.actionIdea && (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
                    <Lightbulb className="w-4 h-4" /> Đề xuất triển khai: {data.actionIdea.title}
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">{data.actionIdea.description}</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
