import { useEffect, useState } from "react";
import {
  Save,
  CheckCircle2,
  Sparkles,
  Wifi,
  Loader2,
  HardDrive,
  Trash2,
  AlertCircle,
} from "lucide-react";
import { api } from "../api";
import type { AISettings, SystemStatus } from "../types";

export function SettingsView() {
  const [cfg, setCfg] = useState<AISettings>({
    provider_name: "OpenAI Compatible",
    base_url: "https://api.openai.com/v1",
    api_key: "",
    model: "gpt-4o-mini",
    enabled: false,
  });
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [sysStatus, setSysStatus] = useState<SystemStatus | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [cleanMsg, setCleanMsg] = useState("");

  function loadSystemStatus() {
    api.getSystemStatus().then(setSysStatus).catch(() => {});
  }

  useEffect(() => {
    api.getAISettings().then(setCfg).catch(() => {});
    loadSystemStatus();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    await api.saveAISettings(cfg);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function handleTestConnection() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testAISettings(cfg);
      setTestResult({ ok: res.ok, message: res.message });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "测试请求失败",
      });
    } finally {
      setTesting(false);
    }
  }

  async function handleCleanup() {
    setCleaning(true);
    setCleanMsg("");
    try {
      const res = await api.cleanupExports();
      setCleanMsg(
        `已清理 ${res.failed_jobs_deleted} 条失败任务与 ${res.orphan_files_deleted} 个孤立缓存文件`
      );
      loadSystemStatus();
    } finally {
      setCleaning(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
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

        {testResult && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              testResult.ok
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/40 bg-rose-500/10 text-rose-300"
            }`}
          >
            {testResult.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            <span>{testResult.message}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="text-xs text-emerald-400">
            {saved && (
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" />
                配置已保存到本地数据库
              </span>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={testing}
              onClick={handleTestConnection}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500/60"
            >
              {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5 text-cyan-400" />}
              测试连通性
            </button>
            <button
              type="submit"
              className="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-500"
            >
              <Save className="h-4 w-4" />
              保存配置
            </button>
          </div>
        </div>
      </form>

      {/* System Status & Storage Cleanup Card */}
      <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-base font-semibold text-white">
            <HardDrive className="h-4 w-4 text-cyan-400" />
            本地运行环境与存储管理
          </div>
          <button
            type="button"
            disabled={cleaning}
            onClick={handleCleanup}
            className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {cleaning ? "清理中..." : "清理失败任务与孤立缓存"}
          </button>
        </div>

        {sysStatus && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-950/70 p-3 text-xs">
              <div className="text-slate-500">上传素材</div>
              <div className="mt-1 font-semibold text-white">
                {sysStatus.uploads_count} 个 ({sysStatus.uploads_mb} MB)
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/70 p-3 text-xs">
              <div className="text-slate-500">导出成片</div>
              <div className="mt-1 font-semibold text-emerald-400">
                {sysStatus.exports_count} 个 ({sysStatus.exports_mb} MB)
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/70 p-3 text-xs">
              <div className="text-slate-500">内置 BGM 缓存</div>
              <div className="mt-1 font-semibold text-cyan-300">
                {sysStatus.bgm_count} 首 ({sysStatus.bgm_mb} MB)
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/70 p-3 text-xs">
              <div className="text-slate-500">SQLite 数据库</div>
              <div className="mt-1 font-semibold text-indigo-300">{sysStatus.db_size_mb} MB</div>
            </div>
          </div>
        )}

        {sysStatus && (
          <div className="truncate rounded-lg bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
            FFmpeg 引擎路径：{sysStatus.ffmpeg_bin}
          </div>
        )}

        {cleanMsg && (
          <div className="flex items-center gap-1.5 text-xs text-emerald-400">
            <CheckCircle2 className="h-4 w-4" />
            {cleanMsg}
          </div>
        )}
      </div>
    </div>
  );
}
