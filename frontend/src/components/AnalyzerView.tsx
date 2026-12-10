import { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Scissors,
  Copy,
  Check,
  Loader2,
  Upload,
  Clock,
  Activity,
  Film,
  VolumeX,
  Play,
  Pause,
  Download,
  Settings,
} from "lucide-react";
import { api } from "../api";
import type { VideoAnalysisResult, VideoItem } from "../types";

interface AnalyzerViewProps {
  videos: VideoItem[];
  selectedVideoId: string | null;
  onSelectVideo: (id: string) => void;
  onVideoUpdated: (video: VideoItem) => void;
  onSendToStudio: (video: VideoItem, analysis: VideoAnalysisResult | null) => void;
  onOpenSettings?: () => void;
}

export function AnalyzerView({
  videos,
  selectedVideoId,
  onSelectVideo,
  onVideoUpdated,
  onSendToStudio,
  onOpenSettings,
}: AnalyzerViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const currentVideo = videos.find((v) => v.id === selectedVideoId) || videos[0] || null;
  const [analysis, setAnalysis] = useState<VideoAnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [focus, setFocus] = useState("综合爆款拆解");
  const [copied, setCopied] = useState(false);
  const [editableScript, setEditableScript] = useState("");
  const [attaching, setAttaching] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playTime, setPlayTime] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    setEditableScript(analysis?.rewrite_script || "");
  }, [analysis?.rewrite_script]);

  useEffect(() => {
    if (!currentVideo) return;
    if (selectedVideoId !== currentVideo.id) {
      onSelectVideo(currentVideo.id);
    }
    setAnalysis(null);
    setError("");
    if (currentVideo.has_analysis) {
      api
        .getAnalysis(currentVideo.id)
        .then(setAnalysis)
        .catch(() => setAnalysis(null));
    }
  }, [currentVideo?.id]);

  async function handleAnalyze() {
    if (!currentVideo) return;
    setLoading(true);
    setError("");
    try {
      const res = await api.analyzeVideo(currentVideo.id, true, focus);
      setAnalysis(res);
      onVideoUpdated({ ...currentVideo, has_analysis: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "分析失败");
    } finally {
      setLoading(false);
    }
  }

  async function handleAttachFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !currentVideo) return;
    setAttaching(true);
    try {
      const updated = await api.attachMedia(currentVideo.id, file);
      onVideoUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "关联视频失败");
    } finally {
      setAttaching(false);
    }
  }

  function jumpTo(seconds: number) {
    if (videoRef.current) {
      videoRef.current.currentTime = seconds;
      videoRef.current.play().catch(() => {});
    }
  }

  function copyScript() {
    if (!editableScript) return;
    navigator.clipboard.writeText(editableScript);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function exportMarkdownReport() {
    if (!analysis || !currentVideo) return;
    const md = [
      `# ${currentVideo.title} — 爆款视频拆解报告`,
      "",
      `- 平台：${currentVideo.platform === "douyin" ? "抖音" : "小红书"}`,
      `- 作者：@${currentVideo.author}`,
      `- 评分：爆款 ${analysis.viral_score} / 钩子 ${analysis.hook_score} / 节奏 ${analysis.pacing_score} / 完播 ${analysis.retention_score}`,
      "",
      "## 核心爆款逻辑",
      analysis.summary,
      "",
      "## 平台适配建议",
      analysis.platform_fit_note,
      "",
      "## 分镜结构时间轴",
      ...analysis.segments.map(
        (s) => `- **${s.stage} ${s.label}** (${s.start.toFixed(1)}s - ${s.end.toFixed(1)}s)：${s.visual_note}`
      ),
      "",
      "## 二创口播脚本",
      editableScript,
      "",
      "## 剪辑优化建议",
      ...analysis.editing_suggestions.map((tip, i) => `${i + 1}. ${tip}`),
    ].join("\n");
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${currentVideo.title.slice(0, 20)}-拆解报告.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!currentVideo) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-12 text-center text-slate-400">
        暂无可分析的视频素材，请先在「聚合素材库」导入视频。
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top selector bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-slate-400">选择分析视频</span>
          <select
            value={currentVideo.id}
            onChange={(e) => onSelectVideo(e.target.value)}
            className="max-w-md rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
          >
            {videos.map((v) => (
              <option key={v.id} value={v.id}>
                [{v.platform === "douyin" ? "抖音" : "小红书"}] {v.title}
              </option>
            ))}
          </select>
          <select
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="综合爆款拆解">分析重点：综合爆款拆解</option>
            <option value="黄金前3秒留存">分析重点：黄金前 3 秒留存</option>
            <option value="带货转化与CTA">分析重点：带货转化与 CTA</option>
            <option value="小红书高收藏干货">分析重点：小红书高收藏干货</option>
          </select>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleAnalyze}
            disabled={loading}
            className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-indigo-500/20 transition hover:bg-indigo-500 disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {analysis ? "重新智能拆解" : "开始智能拆解"}
          </button>
          <button
            onClick={() => onSendToStudio(currentVideo, analysis)}
            className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-sm font-medium text-emerald-300 transition hover:bg-emerald-500/20"
          >
            <Scissors className="h-4 w-4" />
            带入自动剪辑台
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Video Player & Metadata */}
        <div className="space-y-4 lg:col-span-4">
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
            {currentVideo.video_url ? (
              <div>
                <video
                  key={currentVideo.id}
                  ref={videoRef}
                  src={currentVideo.video_url}
                  controls
                  playsInline
                  preload="metadata"
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  onEnded={() => setPlaying(false)}
                  onTimeUpdate={() => setPlayTime(videoRef.current?.currentTime || 0)}
                  className="max-h-[440px] w-full bg-black object-contain"
                />
                <div className="flex items-center justify-between border-t border-slate-800 bg-slate-950/90 px-4 py-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      const v = videoRef.current;
                      if (!v) return;
                      if (v.paused) v.play().catch(() => {});
                      else v.pause();
                    }}
                    className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1 font-medium text-white hover:bg-indigo-500"
                  >
                    {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {playing ? "暂停播放" : "播放视频"}
                  </button>
                  <span className="font-mono text-slate-400">
                    {playTime.toFixed(1)}s / {currentVideo.duration.toFixed(1)}s
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <Film className="mb-3 h-10 w-10 text-slate-600" />
                <p className="text-sm text-slate-300">该记录通过分享链接导入，暂未关联本地视频文件</p>
                <label className="mt-4 flex cursor-pointer items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-xs font-medium text-indigo-300 hover:bg-slate-700">
                  {attaching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  关联本地 MP4 文件以启用 FFmpeg 探测与剪辑
                  <input type="file" accept="video/*" className="hidden" onChange={handleAttachFile} />
                </label>
              </div>
            )}

            <div className="space-y-3 p-4">
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    currentVideo.platform === "douyin"
                      ? "bg-cyan-500/15 text-cyan-300"
                      : "bg-rose-500/15 text-rose-300"
                  }`}
                >
                  {currentVideo.platform === "douyin" ? "抖音 Douyin" : "小红书 XHS"}
                </span>
                <span className="text-xs text-slate-400">@{currentVideo.author}</span>
              </div>
              <h3 className="text-base font-semibold leading-snug text-white">{currentVideo.title}</h3>
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-950/70 p-3 text-center text-xs">
                <div>
                  <div className="text-slate-500">时长</div>
                  <div className="mt-0.5 font-semibold text-slate-200">{currentVideo.duration.toFixed(1)}s</div>
                </div>
                <div>
                  <div className="text-slate-500">分辨率</div>
                  <div className="mt-0.5 font-semibold text-slate-200">
                    {currentVideo.width}×{currentVideo.height}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">互动率</div>
                  <div className="mt-0.5 font-semibold text-emerald-400">{currentVideo.engagement_rate}%</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Analysis Results */}
        <div className="space-y-5 lg:col-span-8">
          {!analysis ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-20 text-center">
              <Sparkles className="mb-3 h-10 w-10 text-indigo-400" />
              <h4 className="text-base font-semibold text-white">准备就绪，一键拆解爆款结构</h4>
              <p className="mt-2 max-w-md text-sm text-slate-400">
                点击右上角「开始智能拆解」，系统将使用 FFmpeg 探测镜头切点与静音区间，并结合大模型（或本地启发式引擎）输出黄金前 3 秒评分、分镜时间轴与二创口播脚本。
              </p>
              <button
                onClick={handleAnalyze}
                disabled={loading}
                className="mt-5 flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                立即分析当前视频
              </button>
            </div>
          ) : (
            <>
              {/* Score cards */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: "爆款综合分", val: analysis.viral_score, color: "text-indigo-400" },
                  { label: "前 3 秒钩子", val: analysis.hook_score, color: "text-amber-400" },
                  { label: "剪辑节奏感", val: analysis.pacing_score, color: "text-cyan-400" },
                  { label: "完播留存预测", val: analysis.retention_score, color: "text-emerald-400" },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4"
                  >
                    <div className="text-xs text-slate-400">{m.label}</div>
                    <div className={`mt-1 text-2xl font-bold ${m.color}`}>{m.val}</div>
                  </div>
                ))}
              </div>

              {/* Summary & FFmpeg signals */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-white">核心爆款逻辑总结</h4>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-xs text-indigo-300">
                      {analysis.mode === "llm" ? "LLM 深度分析" : "FFmpeg 信号 + 本地启发式引擎"}
                    </span>
                    {analysis.mode !== "llm" && onOpenSettings && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] text-slate-300 hover:border-indigo-500"
                      >
                        <Settings className="h-3 w-3" />
                        配置大模型
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={exportMarkdownReport}
                      className="flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <Download className="h-3 w-3" />
                      导出报告
                    </button>
                  </div>
                </div>
                <p className="text-sm leading-relaxed text-slate-300">{analysis.summary}</p>
                <p className="mt-2 rounded-xl bg-slate-950/70 px-3.5 py-2.5 text-xs text-slate-400">
                  <strong className="text-slate-200">平台适配建议：</strong>
                  {analysis.platform_fit_note}
                </p>

                <div className="mt-4 flex flex-wrap gap-3 text-xs">
                  <div className="flex items-center gap-1.5 rounded-lg bg-slate-950 px-3 py-1.5 text-cyan-300">
                    <Activity className="h-3.5 w-3.5" />
                    检测到镜头切点：{analysis.scene_cuts.length} 处
                    {analysis.scene_cuts.length > 0 && (
                      <span className="text-slate-500">
                        ({analysis.scene_cuts.slice(0, 5).map((t) => `${t}s`).join(", ")})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 rounded-lg bg-slate-950 px-3 py-1.5 text-amber-300">
                    <VolumeX className="h-3.5 w-3.5" />
                    检测到静音停顿：{analysis.detected_silences.length} 处
                  </div>
                </div>
              </div>

              {/* Clickable Storyboard Timeline */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-white">结构化分镜时间轴（点击跳转播放）</h4>
                  <span className="text-xs text-slate-500">可直接导入自动剪辑台按段重组</span>
                </div>
                <div className="space-y-3">
                  {analysis.segments.map((seg) => (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => jumpTo(seg.start)}
                      className="w-full rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-left transition hover:border-indigo-500/50 hover:bg-slate-900"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-indigo-500/20 px-2 py-0.5 text-xs font-semibold text-indigo-300">
                            {seg.stage}
                          </span>
                          <span className="text-sm font-medium text-white">{seg.label}</span>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-slate-400">
                          <span className="flex items-center gap-1 text-cyan-300">
                            <Clock className="h-3.5 w-3.5" />
                            {seg.start.toFixed(1)}s - {seg.end.toFixed(1)}s
                          </span>
                          <span>节奏 {seg.pacing_score}</span>
                        </div>
                      </div>
                      <p className="mt-2 text-xs text-slate-400">{seg.visual_note}</p>
                      <p className="mt-1.5 text-xs text-slate-300">参考口播：{seg.script_suggestion}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Rewrite script + editing suggestions */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-white">二创参考脚本</h4>
                    <button
                      onClick={copyScript}
                      className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-700"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? "已复制" : "复制脚本"}
                    </button>
                  </div>
                  <textarea
                    rows={7}
                    value={editableScript}
                    onChange={(e) => setEditableScript(e.target.value)}
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3.5 font-sans text-xs leading-relaxed text-slate-300 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
                  <h4 className="mb-3 text-sm font-semibold text-white">可执行剪辑优化建议</h4>
                  <ul className="space-y-2.5 text-xs leading-relaxed text-slate-300">
                    {analysis.editing_suggestions.map((tip, idx) => (
                      <li key={idx} className="flex gap-2">
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-[10px] font-bold text-indigo-300">
                          {idx + 1}
                        </span>
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
