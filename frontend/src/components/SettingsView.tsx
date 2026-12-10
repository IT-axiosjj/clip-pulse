import { useEffect, useState } from "react";
import { Save, CheckCircle2, Sparkles } from "lucide-react";
import { api } from "../api";
import type { AISettings } from "../types";

export function SettingsView() {
  const [cfg, setCfg] = useState<AISettings>({
    provider_name: "OpenAI Compatible",
    base_url: "https://api.openai.com/v1",
    api_key: "",
    model: "gpt-4o-mini",
    enabled: false,
  });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.getAISettings().then(setCfg).catch(() => {});
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    await api.saveAISettings(cfg);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-indigo-300">
          <Sparkles className="h-4 w-4" />
          双模式智能拆解说明
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
          未启用外部大模型 API 时，ClipPulse 会自动使用「FFmpeg 真实音视频探测 + 本地爆款启发式引擎」完成拆解与剪辑；
          配置任意 OpenAI 兼容接口（如 OpenAI、Gemini OpenAI 兼容端点、DeepSeek、通义千问）后，可获得更深度的二创口播脚本与运营点评。
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-white">LLM API 配置</h3>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={cfg.enabled}
              onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })}
              className="h-4 w-4 accent-indigo-500"
            />
            启用大模型增强拆解
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              setCfg({
                ...cfg,
                provider_name: "OpenAI",
                base_url: "https://api.openai.com/v1",
                model: "gpt-4o-mini",
              })
            }
            className="rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs text-slate-300 hover:border-indigo-500"
          >
            预设：OpenAI
          </button>
          <button
            type="button"
            onClick={() =>
              setCfg({
                ...cfg,
                provider_name: "Gemini (OpenAI 兼容)",
                base_url: "https://generativelanguage.googleapis.com/v1beta/openai",
                model: "gemini-2.0-flash",
              })
            }
            className="rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs text-slate-300 hover:border-indigo-500"
          >
            预设：Gemini
          </button>
          <button
            type="button"
            onClick={() =>
              setCfg({
                ...cfg,
                provider_name: "DeepSeek",
                base_url: "https://api.deepseek.com/v1",
                model: "deepseek-chat",
              })
            }
            className="rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs text-slate-300 hover:border-indigo-500"
          >
            预设：DeepSeek
          </button>
        </div>

        <div>
          <label className="mb-1.5 block text-xs text-slate-400">API Base URL</label>
          <input
            value={cfg.base_url}
            onChange={(e) => setCfg({ ...cfg, base_url: e.target.value })}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs text-slate-400">Model 名称</label>
            <input
              value={cfg.model}
              onChange={(e) => setCfg({ ...cfg, model: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-slate-400">API Key（仅保存在本地 SQLite）</label>
            <input
              type="password"
              value={cfg.api_key}
              onChange={(e) => setCfg({ ...cfg, api_key: e.target.value })}
              placeholder="sk-..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <div className="text-xs text-emerald-400">
            {saved && (
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" />
                配置已保存到本地数据库
              </span>
            )}
          </div>
          <button
            type="submit"
            className="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-500"
          >
            <Save className="h-4 w-4" />
            保存配置
          </button>
        </div>
      </form>
    </div>
  );
}
