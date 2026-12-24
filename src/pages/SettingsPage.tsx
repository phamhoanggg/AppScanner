import { useState } from 'react';
import { Activity, Check, Cloud, KeyRound, Settings, ShieldCheck, Zap } from 'lucide-react';
import { loadAISettings, saveAISettings, type AISettings } from '../lib/storage';
import { testAIConnection } from '../lib/aiClient';
import { providerStatusMeta } from '../lib/format';
import { useData } from '../context/DataContext';

export function SettingsPage() {
  const { dataset, niches, providersHealth } = useData();
  const [settings, setSettings] = useState<AISettings>(() => loadAISettings());
  const [savedToast, setSavedToast] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const updateSettings = (next: AISettings) => {
    setSettings(next);
    saveAISettings(next);
    setTestMsg(null);
  };

  const handleSave = () => {
    saveAISettings(settings);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2000);
  };

  const handleTest = async () => {
    saveAISettings(settings);
    setTesting(true);
    setTestMsg(null);
    try {
      const reply = await testAIConnection();
      setTestMsg({ ok: true, text: reply });
    } catch (err) {
      setTestMsg({ ok: false, text: (err as Error).message });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <h1 className="text-xl font-bold text-white flex items-center gap-2">
        <Settings className="w-5 h-5 text-cyan-400" /> Cài Đặt
      </h1>

      {/* AI Key Configuration */}
      <section className="p-5 rounded-2xl bg-[#111827] border border-slate-800/80 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <KeyRound className="w-4 h-4 text-cyan-400" /> AI API Key (Lưu trên trình duyệt)
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Provider</label>
            <select
              value={settings.provider}
              onChange={(e) =>
                updateSettings({ ...settings, provider: e.target.value as 'gemini' | 'openai', model: '' })
              }
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
            >
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Model</label>
            <select
              value={settings.model || (settings.provider === 'gemini' ? 'gemini-helium' : 'gpt-4o-mini')}
              onChange={(e) => updateSettings({ ...settings, model: e.target.value })}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
            >
              {settings.provider === 'gemini' ? (
                <>
                  <option value="gemini-helium">gemini-helium</option>
                  <option value="gemini-2.5-flash">gemini-2.5-flash</option>
                  <option value="gemini-2.0-flash">gemini-2.0-flash</option>
                  <option value="gemini-flash-latest">gemini-flash-latest</option>
                </>
              ) : (
                <>
                  <option value="gpt-4o-mini">gpt-4o-mini</option>
                  <option value="gpt-4o">gpt-4o</option>
                </>
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">API Key (tự động lưu)</label>
            <input
              type="password"
              value={settings.apiKey}
              onChange={(e) => updateSettings({ ...settings, apiKey: e.target.value })}
              placeholder={settings.provider === 'gemini' ? 'AIza...' : 'sk-...'}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white placeholder:text-slate-500"
            />
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            onClick={handleSave}
            className="px-4 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition"
          >
            Lưu
          </button>
          <button
            onClick={handleTest}
            disabled={testing || !settings.apiKey.trim()}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 text-xs font-semibold transition"
          >
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            {testing ? 'Đang kiểm tra...' : 'Test kết nối'}
          </button>
          {savedToast && (
            <span className="text-xs text-emerald-400 flex items-center gap-1">
              <Check className="w-4 h-4" /> Đã lưu
            </span>
          )}
        </div>

        {testMsg && (
          <div
            className={`p-3 rounded-xl text-xs border ${
              testMsg.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {testMsg.text}
          </div>
        )}
      </section>

      {/* Provider Health */}
      <section className="p-4 rounded-2xl bg-[#111827] border border-slate-800/80 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <Activity className="w-4 h-4 text-emerald-400" /> Trạng Thái Nguồn Dữ Liệu (Provider Health)
          </div>
          <span className="text-[11px] text-slate-400 font-mono">{providersHealth?.date ?? '—'}</span>
        </div>

        {providersHealth && providersHealth.providers.length > 0 ? (
          <div className="divide-y divide-slate-800/70">
            {providersHealth.providers.map((p) => {
              const st = providerStatusMeta(p.status);
              return (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-100 flex items-center gap-2">
                      <span>{p.name}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded border ${st.badgeClass}`}>
                        {st.text}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      {p.error || p.note || '—'}
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono text-[11px] text-slate-300">
                    <div>{p.recordsCollected} rec</div>
                    <div className="text-slate-500">{(p.latencyMs / 1000).toFixed(1)}s</div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-xs text-slate-400">Chạy `npm run crawl:quick` để cập nhật trạng thái nguồn.</div>
        )}
      </section>

      {/* Transparency on Estimation */}
      <section className="p-4 rounded-2xl bg-[#111827] border border-slate-800/80 space-y-2">
        <div className="flex items-center gap-2 font-bold text-sm text-white">
          <ShieldCheck className="w-4 h-4 text-emerald-400" /> Công Thức Chấm Điểm
        </div>
        <ul className="text-xs text-slate-300 space-y-1 list-disc pl-4">
          <li><strong>Est. Downloads:</strong> Top Free rank + tốc độ rating/ngày + mốc installs.</li>
          <li><strong>Est. Revenue:</strong> Top Grossing rank hoặc DAU &times; ARPDAU theo thể loại.</li>
          <li><strong>Opportunity:</strong> 40% Demand + 30% (100 &minus; Comp) + 15% Newcomer + 15% Quality Gap.</li>
        </ul>
      </section>

      {/* Deployment Info */}
      <section className="p-4 rounded-2xl bg-[#111827] border border-slate-800/80 space-y-2">
        <div className="flex items-center gap-2 font-bold text-sm text-white">
          <Cloud className="w-4 h-4 text-cyan-400" /> Deploy & Dữ Liệu
        </div>
        <ul className="text-xs text-slate-300 space-y-1 list-disc pl-4">
          <li><strong>GitHub Pages:</strong> Bật <em>Settings &gt; Pages &gt; GitHub Actions</em> (cron 08:00 GMT+7).</li>
          <li><strong>AI Daily Report:</strong> Thêm Secret <code className="text-emerald-300">GEMINI_API_KEY</code> trên GitHub Repo.</li>
          <li><strong>Cloudflare Pages:</strong> Build <code className="text-cyan-300">npm run build</code> &rarr; Output <code className="text-cyan-300">dist</code>.</li>
        </ul>
        <div className="pt-2 text-[11px] text-slate-400 border-t border-slate-800 flex gap-4">
          <span>Cập nhật: <strong className="text-slate-200">{dataset?.date ?? '—'}</strong></span>
          <span>Games: <strong className="text-slate-200">{dataset?.totalGames ?? 0}</strong></span>
          <span>Ngách: <strong className="text-slate-200">{niches.length}</strong></span>
        </div>
      </section>
    </div>
  );
}
