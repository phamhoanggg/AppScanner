import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Film,
  Image as ImageIcon,
  Loader2,
  ScanSearch,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { extractMediaFrames, type ExtractedFrame } from '../lib/mediaExtractor';
import { analyzeMediaForSimilarGames, type VisualFingerprint } from '../lib/aiClient';
import { formatCompact, formatCurrency } from '../lib/format';
import { GameIcon } from '../components/GameIcon';
import { appKey } from '../../scripts/segments';
import type { EnrichedGame } from '../../scripts/types';

interface SimilarGameMatch {
  game: EnrichedGame;
  similarity: number; // 0-99
  reasons: string[];
}

function escapeReg(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function scoreSimilarity(
  game: EnrichedGame,
  summary: string,
  fp: VisualFingerprint
): SimilarGameMatch | null {
  let score = 0;
  const reasons: string[] = [];
  const titleLower = game.title.toLowerCase();
  const summaryLower = summary.toLowerCase();
  const genreLower = (game.genre || '').toLowerCase();

  // 1. Direct match with AI-suggested reference titles
  for (const refTitle of fp.possibleReferenceTitles) {
    const cleanRef = refTitle.trim().toLowerCase();
    if (!cleanRef || cleanRef.length < 3) continue;
    if (titleLower === cleanRef || titleLower.includes(cleanRef) || cleanRef.includes(titleLower)) {
      score += 50;
      reasons.push(`Khớp tên tham chiếu "${refTitle}"`);
      break;
    }
  }

  // 2. Micro-niche overlap
  const nicheOverlap = game.matchedNiches.filter((n) => fp.matchedNicheIds.includes(n));
  if (nicheOverlap.length > 0) {
    score += 32;
    reasons.push(`Cùng ngách ${nicheOverlap[0]}`);
  }

  // 3. Keyword overlap (word-boundary)
  const matchedKeywords: string[] = [];
  for (const kw of fp.searchKeywords) {
    const cleanKw = kw.trim().toLowerCase();
    if (!cleanKw || cleanKw.length < 3) continue;
    const regex = new RegExp(`(^|[^a-z0-9])${escapeReg(cleanKw)}($|[^a-z0-9])`, 'i');
    if (regex.test(titleLower)) {
      score += 18;
      matchedKeywords.push(kw);
    } else if (summaryLower && regex.test(summaryLower)) {
      score += 9;
      matchedKeywords.push(kw);
    }
  }
  if (matchedKeywords.length > 0) {
    reasons.push(`Từ khóa: ${matchedKeywords.slice(0, 3).join(', ')}`);
  }

  // 4. Genre alignment
  if (fp.detectedGenre && genreLower.includes(fp.detectedGenre.toLowerCase())) {
    score += 14;
    if (reasons.length === 0) reasons.push(`Cùng thể loại ${game.genre}`);
  }

  if (score < 22) return null;

  return {
    game,
    similarity: Math.min(99, Math.round(score)),
    reasons: reasons.slice(0, 3),
  };
}

export function VisualSearchPage() {
  const { filteredGames, niches, setSelectedGame } = useData();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Store descriptions are only needed for keyword matching here, so they are not part of latest.json.
  const [summaries, setSummaries] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    fetch('./data/summaries.json')
      .then((r) => (r.ok ? r.json() : {}))
      .then((data) => {
        if (!cancelled) setSummaries(data);
      })
      .catch(() => {
        // Matching still works on titles, niches and genres
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const [frames, setFrames] = useState<ExtractedFrame[]>([]);
  const [mediaKind, setMediaKind] = useState<'image' | 'video' | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [userNote, setUserNote] = useState<string>('');
  const [extracting, setExtracting] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fingerprint, setFingerprint] = useState<VisualFingerprint | null>(null);

  const processFile = async (file: File) => {
    setError(null);
    setFingerprint(null);
    setExtracting(true);
    try {
      const extracted = await extractMediaFrames(file);
      setFrames(extracted);
      setMediaKind(file.type.startsWith('video/') ? 'video' : 'image');
      setFileName(file.name || 'Clipboard image');
    } catch (err) {
      setError((err as Error).message);
      setFrames([]);
      setMediaKind(null);
    } finally {
      setExtracting(false);
    }
  };

  // Support Ctrl+V pasting screenshots directly anywhere on this page
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/') || item.type.startsWith('video/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            processFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const handleAnalyze = async () => {
    if (frames.length === 0) return;
    setAnalyzing(true);
    setError(null);
    try {
      const microNiches = niches
        .filter((n) => n.type === 'micro_niche')
        .map((n) => ({ id: n.id, name: n.name }));
      const fp = await analyzeMediaForSimilarGames(frames, microNiches, userNote);
      setFingerprint(fp);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAnalyzing(false);
    }
  };

  const similarMatches = useMemo(() => {
    if (!fingerprint) return [];
    const bestByStore = new Map<string, SimilarGameMatch>();

    for (const g of filteredGames) {
      const match = scoreSimilarity(g, summaries[appKey(g)] ?? '', fingerprint);
      if (!match) continue;
      const dedupKey = `${g.platform}:${g.storeId}`;
      const prev = bestByStore.get(dedupKey);
      if (
        !prev ||
        match.similarity > prev.similarity ||
        (match.similarity === prev.similarity && g.metrics.estDailyDownloads > prev.game.metrics.estDailyDownloads)
      ) {
        bestByStore.set(dedupKey, match);
      }
    }

    return Array.from(bestByStore.values())
      .sort(
        (a, b) =>
          b.similarity - a.similarity ||
          b.game.metrics.estDailyDownloads - a.game.metrics.estDailyDownloads
      )
      .slice(0, 18);
  }, [filteredGames, fingerprint, summaries]);

  const handleClear = () => {
    setFrames([]);
    setMediaKind(null);
    setFileName('');
    setFingerprint(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-white flex items-center gap-2">
          <ScanSearch className="w-5 h-5 text-cyan-400" /> Tìm Game Tương Đồng Qua Ảnh / Video
        </h1>
        <span className="text-xs text-slate-400">Hỗ trợ kéo thả, chọn file hoặc dán trực tiếp (Ctrl+V)</span>
      </div>

      {/* Upload / Dropzone */}
      <div className="p-5 rounded-2xl bg-[#111827] border border-slate-800/80 space-y-4">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onClick={() => frames.length === 0 && fileInputRef.current?.click()}
          className={`rounded-xl border-2 border-dashed transition p-6 text-center ${
            frames.length === 0
              ? 'border-slate-700 hover:border-cyan-500/60 bg-slate-900/50 cursor-pointer'
              : 'border-slate-800 bg-slate-900/30'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) processFile(f);
            }}
          />

          {extracting ? (
            <div className="py-8 flex flex-col items-center gap-2 text-slate-300 text-sm">
              <Loader2 className="w-7 h-7 text-cyan-400 animate-spin" />
              <span>Đang trích xuất khung hình...</span>
            </div>
          ) : frames.length === 0 ? (
            <div className="py-4 space-y-2.5">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300">
                <Upload className="w-6 h-6" />
              </div>
              <div className="text-sm font-semibold text-white">
                Tải lên ảnh chụp Store, ảnh gameplay hoặc video gameplay/ads
              </div>
              <div className="text-xs text-slate-400 flex items-center justify-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <ImageIcon className="w-3.5 h-3.5 text-emerald-400" /> PNG / JPG / WEBP
                </span>
                <span className="inline-flex items-center gap-1">
                  <Film className="w-3.5 h-3.5 text-cyan-400" /> MP4 / WebM / MOV
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-left">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-300 flex items-center gap-2 truncate">
                  {mediaKind === 'video' ? (
                    <Film className="w-4 h-4 text-cyan-400 shrink-0" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  <span className="truncate">{fileName}</span>
                  <span className="text-slate-500">({frames.length} khung hình)</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                  >
                    Đổi file
                  </button>
                  <button
                    onClick={handleClear}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300"
                    title="Xóa"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className={`grid gap-3 ${frames.length > 1 ? 'grid-cols-2 sm:grid-cols-4' : 'max-w-xs'}`}>
                {frames.map((frame, i) => (
                  <div key={i} className="relative rounded-xl overflow-hidden border border-slate-700 bg-slate-950">
                    <img src={frame.dataUrl} alt={frame.label} className="w-full h-40 object-contain" />
                    <span className="absolute bottom-1.5 right-1.5 text-[10px] px-1.5 py-0.5 rounded bg-black/75 text-slate-200 font-mono">
                      {frame.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Action row */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={userNote}
            onChange={(e) => setUserNote(e.target.value)}
            placeholder="Ghi chú thêm (tùy chọn, vd: tìm game cùng mechanic nhưng art tối giản hơn)..."
            className="flex-1 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
          />
          <button
            onClick={handleAnalyze}
            disabled={frames.length === 0 || analyzing}
            className="flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-xs font-bold transition shrink-0"
          >
            {analyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Đang nhận diện...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" /> Phân tích & Tìm game giống
              </>
            )}
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            {error}
          </div>
        )}
      </div>

      {/* Visual Fingerprint Result */}
      {fingerprint && (
        <div className="p-5 rounded-2xl bg-gradient-to-br from-[#111827] to-cyan-950/20 border border-cyan-500/25 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-400" /> Nhận Diện Gameplay & Đồ Họa
            </h2>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
              {fingerprint.detectedGenre}
            </span>
          </div>

          {fingerprint.summary && (
            <p className="text-xs text-slate-200 leading-relaxed">{fingerprint.summary}</p>
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
              <div className="text-[11px] text-slate-400">Core Mechanic</div>
              <div className="text-slate-100 font-medium mt-0.5">{fingerprint.coreMechanic}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
              <div className="text-[11px] text-slate-400">Art Style</div>
              <div className="text-slate-100 font-medium mt-0.5">{fingerprint.artStyle}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
              <div className="text-[11px] text-slate-400">Theme</div>
              <div className="text-slate-100 font-medium mt-0.5">{fingerprint.theme}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
              <div className="text-[11px] text-slate-400">Camera & UI</div>
              <div className="text-slate-100 font-medium mt-0.5">
                {fingerprint.cameraView}
                {fingerprint.uiClues.length > 0 && ` • ${fingerprint.uiClues.slice(0, 2).join(', ')}`}
              </div>
            </div>
          </div>

          {/* AI Suggested Reference Games with 1-click store/AppMagic/Meta Ads lookup */}
          {fingerprint.possibleReferenceTitles.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                Game tham chiếu tương đồng nhất (Tra nhanh ngoài Store)
              </div>
              <div className="flex flex-wrap gap-2">
                {fingerprint.possibleReferenceTitles.map((title) => (
                  <div
                    key={title}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs"
                  >
                    <span className="font-semibold text-white">{title}</span>
                    <a
                      href={`https://play.google.com/store/search?q=${encodeURIComponent(title)}&c=apps`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                    >
                      Play
                    </a>
                    <a
                      href={`https://appmagic.rocks/top-charts/apps?search=${encodeURIComponent(title)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25"
                    >
                      AppMagic
                    </a>
                    <a
                      href={`https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=${encodeURIComponent(title)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 hover:bg-blue-500/25"
                    >
                      Ads
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Extracted Store Keywords */}
          {fingerprint.searchKeywords.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-slate-400 mr-1">Từ khóa Store:</span>
              {fingerprint.searchKeywords.map((kw) => (
                <a
                  key={kw}
                  href={`https://play.google.com/store/search?q=${encodeURIComponent(kw)}&c=apps`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-700"
                >
                  {kw} <ExternalLink className="w-2.5 h-2.5" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Matched Games in AppScanner Database */}
      {fingerprint && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">
              Game tương đồng trong dữ liệu AppScanner ({similarMatches.length})
            </h2>
          </div>

          {similarMatches.length > 0 ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {similarMatches.map(({ game, similarity, reasons }) => (
                <button
                  key={game.id}
                  onClick={() => setSelectedGame(game)}
                  className="p-3.5 rounded-2xl bg-[#111827] hover:bg-slate-800/80 border border-slate-800/80 transition text-left space-y-2.5"
                >
                  <div className="flex items-start gap-3">
                    <GameIcon src={game.icon} size={48} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-semibold text-sm text-white truncate">{game.title}</div>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                          {similarity}%
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        {game.developer} • {game.platform.toUpperCase()}/{game.country.toUpperCase()}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800/70">
                    <span className="text-cyan-300 font-semibold">
                      {formatCompact(game.metrics.estDailyDownloads)} tải/d
                    </span>
                    <span className="text-emerald-400 font-semibold">
                      {formatCurrency(game.metrics.estDailyRevenue)}/d
                    </span>
                    <span className="text-amber-300">{game.score > 0 ? `${game.score}★` : '—'}</span>
                  </div>

                  {reasons.length > 0 && (
                    <div className="text-[11px] text-slate-400 truncate">{reasons.join(' • ')}</div>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <div className="p-6 rounded-2xl bg-[#111827] border border-slate-800 text-xs text-slate-400 text-center">
              Chưa có game trùng khớp mạnh trong dữ liệu đã crawl — bạn hãy bấm trực tiếp vào các nút <strong>Play / AppMagic / Ads</strong> ở danh sách Game tham chiếu phía trên để xem ngay trên Store!
            </div>
          )}
        </section>
      )}
    </div>
  );
}
