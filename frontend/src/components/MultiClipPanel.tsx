import { useEffect, useRef, useState } from "react";
import {
  Upload,
  Scissors,
  ArrowUp,
  ArrowDown,
  Trash2,
  Loader2,
  Download,
  FolderOpen,
  CheckCircle2,
  AlertCircle,
  Film,
  Sparkles,
  Music,
  Flame,
  X,
  Play,
  Square,
  Eye,
} from "lucide-react";
import { api } from "../api";
import type {
  AIDirectorPlan,
  AspectRatioType,
  EditJobItem,
  HotTrendItem,
  OverlayStyleType,
  PlatformType,
  RecipeItem,
} from "../types";

interface ClipQueueItem {
  file: File;
  maxSec: number;
  previewUrl: string;
}

interface MultiClipPanelProps {
  jobs: EditJobItem[];
  activeJob: EditJobItem | null;
  initialTrend?: HotTrendItem | null;
  initialRecipe?: RecipeItem | null;
  onClearTrend?: () => void;
  onSelectJob: (job: EditJobItem | null) => void;
  onJobCreated: (job: EditJobItem) => void;
  onJobDeleted: (jobId: string) => void;
  onFailedJobsCleared: () => void;
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / 1024).toFixed(0)} KB`;
}

export function MultiClipPanel({
  jobs,
  activeJob,
  initialTrend,
  initialRecipe,
  onClearTrend,
  onSelectJob,
  onJobCreated,
  onJobDeleted,
  onFailedJobsCleared,
}: MultiClipPanelProps) {
  const [clips, setClips] = useState<ClipQueueItem[]>([]);
  const [previewClip, setPreviewClip] = useState<ClipQueueItem | null>(null);
  const [title, setTitle] = useState("多片段爆款自动混剪");
  const [targetPlatform, setTargetPlatform] = useState<PlatformType>("douyin");
  const [aspectRatio, setAspectRatio] = useState<AspectRatioType>("9:16");
  const [speed, setSpeed] = useState(1.15);
  const [maxSecPerClip, setMaxSecPerClip] = useState(4.0);
  const [removeSilence, setRemoveSilence] = useState(true);
  const [antiJumpCut, setAntiJumpCut] = useState(true);
  const [transition, setTransition] = useState<"none" | "fade" | "fadewhite" | "wipeleft">("fade");
  const [bgmPreset, setBgmPreset] = useState<"none" | "upbeat_pop" | "chill_lofi" | "tech_pulse">("upbeat_pop");
  const [bgmFile, setBgmFile] = useState<File | null>(null);
  const [bgmMode, setBgmMode] = useState<"duck" | "music_only">("duck");
  const [overlayStyle, setOverlayStyle] = useState<OverlayStyleType>("douyin_neon");
  const [headline, setHeadline] = useState("3秒看懂！高能混剪精华");
  const [caption, setCaption] = useState("点赞收藏 · 完整内容不错过");
  const [rendering, setRendering] = useState(false);
  const [aiDirecting, setAiDirecting] = useState(false);
  const [aiPrompt, setAiPrompt] = useState(
    "帮我剪成一条 15 秒抖音强节奏种草视频，自动挑最精彩高光段，配吸睛标题和轻快音乐"
  );
  const [directorPlan, setDirectorPlan] = useState<AIDirectorPlan | null>(null);
  const [clearingFailed, setClearingFailed] = useState(false);
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);

  // BGM audition player
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingBgm, setPlayingBgm] = useState(false);

  const failedCount = jobs.filter((j) => j.status === "failed").length;

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  // Auto-populate when coming from RadarView "套用开剪"
  useEffect(() => {
    if (!initialTrend) return;
    const isDy = initialTrend.platform === "douyin";
    const cleanTopic = initialTrend.title.slice(0, 18);
    setTargetPlatform(initialTrend.platform);
    setAspectRatio(isDy ? "9:16" : "3:4");
    setSpeed(isDy ? 1.15 : 1.05);
    setMaxSecPerClip(isDy ? 3.5 : 4.5);
    setTransition(isDy ? "fadewhite" : "fade");
    setBgmPreset(isDy ? "upbeat_pop" : "chill_lofi");
    setOverlayStyle(isDy ? "douyin_neon" : "xhs_editorial");
    setTitle(`${cleanTopic} - 同款混剪`);
    setHeadline(isDy ? `爆火！${cleanTopic}` : `${cleanTopic}｜保姆级合集`);
    setCaption(isDy ? "点赞收藏 · 跟着热点拍一条" : "先码住备用 · 评论区看同款");
  }, [initialTrend?.id]);

  // Auto-populate when coming from RecipesView "套用到多片段混剪"
  useEffect(() => {
    if (!initialRecipe) return;
    setTargetPlatform(initialRecipe.platform);
    setAspectRatio(initialRecipe.aspect_ratio);
    setSpeed(initialRecipe.speed);
    setRemoveSilence(initialRecipe.remove_silence);
    if (initialRecipe.transition) setTransition(initialRecipe.transition);
    if (initialRecipe.bgm_preset) setBgmPreset(initialRecipe.bgm_preset);
    if (initialRecipe.overlay_style) setOverlayStyle(initialRecipe.overlay_style);
    setTitle(`配方混剪 - ${initialRecipe.name}`);
  }, [initialRecipe?.id]);

  function addFiles(incoming: FileList | File[] | null) {
    if (!incoming) return;
    const arr = Array.from(incoming).filter(
      (f) => f.type.startsWith("video/") || /\.(mp4|mov|webm|mkv|avi)$/i.test(f.name)
    );
    if (arr.length === 0) return;
    const mapped: ClipQueueItem[] = arr.map((file) => ({
      file,
      maxSec: maxSecPerClip,
      previewUrl: URL.createObjectURL(file),
    }));
    setClips((prev) => [...prev, ...mapped]);
    setError("");
  }

  function moveClip(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= clips.length) return;
    const copy = [...clips];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setClips(copy);
  }

  function removeClip(idx: number) {
    setClips((prev) => {
      const target = prev[idx];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== idx);
    });
  }

  function clearClips() {
    clips.forEach((c) => URL.revokeObjectURL(c.previewUrl));
    setClips([]);
  }

  function updateClipMaxSec(idx: number, val: number) {
    setClips((prev) => prev.map((c, i) => (i === idx ? { ...c, maxSec: val } : c)));
  }

  function toggleBgmPreview() {
    if (playingBgm) {
      audioRef.current?.pause();
      setPlayingBgm(false);
      return;
    }
    let src = "";
    if (bgmFile) {
      src = URL.createObjectURL(bgmFile);
    } else if (bgmPreset !== "none") {
      src = `/api/edit/bgm/${bgmPreset}`;
    } else {
      return;
    }
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.onended = () => setPlayingBgm(false);
    }
    audioRef.current.src = src;
    audioRef.current
      .play()
      .then(() => setPlayingBgm(true))
      .catch(() => setPlayingBgm(false));
  }

  function applyPreset(preset: "dy" | "xhs" | "wide") {
    if (preset === "dy") {
      setTargetPlatform("douyin");
      setAspectRatio("9:16");
      setSpeed(1.15);
      setMaxSecPerClip(3.5);
      setTransition("fadewhite");
      setBgmPreset("upbeat_pop");
      setOverlayStyle("douyin_neon");
    } else if (preset === "xhs") {
      setTargetPlatform("xiaohongshu");
      setAspectRatio("3:4");
      setSpeed(1.05);
      setMaxSecPerClip(4.5);
      setTransition("fade");
      setBgmPreset("chill_lofi");
      setOverlayStyle("xhs_editorial");
    } else {
      setTargetPlatform("douyin");
      setAspectRatio("16:9");
      setSpeed(1.05);
      setMaxSecPerClip(5.0);
      setTransition("wipeleft");
      setBgmPreset("tech_pulse");
      setOverlayStyle("minimal_gold");
    }
  }

  async function handleRender() {
    if (clips.length === 0) {
      setError("请先拖入或选择至少 1 个本地视频片段");
      return;
    }
    setRendering(true);
    setError("");
    try {
      const fd = new FormData();
      for (const c of clips) {
        fd.append("files", c.file);
      }
      if (bgmFile) {
        fd.append("bgm_file", bgmFile);
      }
      fd.append("title", title);
      fd.append("target_platform", targetPlatform);
      fd.append("aspect_ratio", aspectRatio);
      fd.append("speed", String(speed));
      fd.append("max_sec_per_clip", String(maxSecPerClip));
      fd.append("clip_durations", JSON.stringify(clips.map((c) => c.maxSec)));
      fd.append("remove_silence", String(removeSilence));
      fd.append("anti_jump_cut", String(antiJumpCut));
      fd.append("transition", transition);
      fd.append("bgm_preset", bgmPreset);
      fd.append("bgm_mode", bgmMode);
      fd.append("overlay_style", overlayStyle);
      fd.append("headline", headline);
      fd.append("caption", caption);

      const job = await api.runMultiClipEdit(fd);
      onJobCreated(job);
      onSelectJob(job);
    } catch (err) {
      setError(err instanceof Error ? err.message : "多片段自动剪辑失败");
    } finally {
      setRendering(false);
    }
  }

  async function handleClearFailed() {
    setClearingFailed(true);
    try {
      await api.clearFailedJobs();
      onFailedJobsCleared();
    } finally {
      setClearingFailed(false);
    }
  }

  async function handleAIDirectorRun() {
    if (clips.length === 0) {
      setError("请先在上方拖入或选择至少 1 个本地视频片段，再让 AI 导演自动剪辑");
      return;
    }
    setAiDirecting(true);
    setError("");
    try {
      const fd = new FormData();
      for (const c of clips) {
        fd.append("files", c.file);
      }
      if (bgmFile) {
        fd.append("bgm_file", bgmFile);
      }
      fd.append("prompt", aiPrompt.trim() || "帮我自动挑高光剪成爆款短视频");
      const res = await api.runAIDirectorEdit(fd);
      setDirectorPlan(res.plan);
      onJobCreated(res.job);
      onSelectJob(res.job);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI 导演自动剪辑失败");
    } finally {
      setAiDirecting(false);
    }
  }

  return (
    <div className="space-y-4">
      {initialTrend && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-emerald-200">
            <Flame className="h-4 w-4 text-amber-400" />
            <span>
              已一键套用{initialTrend.platform === "douyin" ? "抖音" : "小红书"}热点灵感：
              <strong className="ml-1 text-white">「{initialTrend.title}」</strong>
              （已自动配置对应画幅、花字标题、转场与 BGM，只需拖入你的视频片段即可成片！）
            </span>
          </div>
          {onClearTrend && (
            <button
              type="button"
              onClick={onClearTrend}
              className="rounded-md p-1 text-emerald-300 hover:bg-emerald-500/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Multi-clip upload + Simple Settings */}
        <div className="space-y-4 lg:col-span-7">
          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              addFiles(e.dataTransfer.files);
            }}
            className={`rounded-2xl border-2 border-dashed p-6 text-center transition ${
              dragOver
                ? "border-indigo-400 bg-indigo-500/10"
                : "border-slate-700 bg-slate-900/60 hover:border-indigo-500/60"
            }`}
          >
            <Upload className="mx-auto mb-2.5 h-8 w-8 text-indigo-400" />
            <div className="text-sm font-semibold text-white">
              拖入多个视频片段，或点击批量选择（MP4 / MOV / WebM）
            </div>
            <p className="mt-1 text-xs text-slate-400">
              支持单段预览与自定义截取秒数、平滑转场拼接、在线试听 BGM 与爆款花字烧录
            </p>
            <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500">
              <Upload className="h-3.5 w-3.5" />
              批量选择视频片段
              <input
                type="file"
                accept="video/*"
                multiple
                className="hidden"
                onChange={(e) => addFiles(e.target.files)}
              />
            </label>
          </div>

          {/* Uploaded clip queue with per-clip duration & preview */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-white">
                待剪辑片段队列（{clips.length} 段）
              </span>
              {clips.length > 0 && (
                <button
                  type="button"
                  onClick={clearClips}
                  className="text-xs text-slate-500 hover:text-rose-400"
                >
                  清空队列
                </button>
              )}
            </div>

            {clips.length === 0 ? (
              <div className="rounded-xl bg-slate-950/60 py-7 text-center text-xs text-slate-500">
                尚未添加片段。上传 2~6 个实拍或素材片段即可体验一键自动混剪。
              </div>
            ) : (
              <div className="space-y-2">
                {clips.map((c, idx) => (
                  <div
                    key={`${c.file.name}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-indigo-500/20 text-xs font-bold text-indigo-300">
                        {idx + 1}
                      </span>
                      <Film className="h-4 w-4 shrink-0 text-slate-500" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-white">{c.file.name}</div>
                        <div className="text-[11px] text-slate-500">{formatSize(c.file.size)}</div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <div className="flex items-center gap-1 text-[11px] text-slate-400">
                        <span>截取</span>
                        <input
                          type="number"
                          min="1"
                          max="30"
                          step="0.5"
                          value={c.maxSec}
                          onChange={(e) => updateClipMaxSec(idx, Number(e.target.value) || 3)}
                          className="w-14 rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-center text-xs text-cyan-300"
                        />
                        <span>秒</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewClip(c)}
                        title="预览该片段"
                        className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-cyan-300"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveClip(idx, -1)}
                        className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveClip(idx, 1)}
                        className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeClip(idx)}
                        className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* AI Director One-Sentence Auto-Edit Card */}
          <div className="space-y-3 rounded-2xl border border-indigo-500/40 bg-indigo-500/10 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Sparkles className="h-4 w-4 text-indigo-400" />
                一句话 AI 导演自动剪辑（自动挑高光 + 智能排序 + 配乐出片）
              </div>
              <span className="rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-[10px] font-medium text-indigo-300">
                支持大模型 / 本地高光双引擎
              </span>
            </div>

            <textarea
              rows={2}
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="输入你的剪辑需求，如：帮我剪成 12 秒抖音快切爆款，挑最精彩画面，配霓虹标题..."
              className="w-full rounded-xl border border-indigo-500/30 bg-slate-950/90 px-3.5 py-2 text-xs text-white focus:border-indigo-400 focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {[
                  "15秒抖音快切爆款，自动挑高光画面",
                  "小红书 3:4 舒缓氛围种草合集",
                  "10秒纯音乐卡点高能引流切片",
                  "数码科技干货横屏 16:9 评测混剪",
                ].map((presetText) => (
                  <button
                    key={presetText}
                    type="button"
                    onClick={() => setAiPrompt(presetText)}
                    className="rounded-full border border-slate-700 bg-slate-950/70 px-2.5 py-1 text-[11px] text-slate-300 hover:border-indigo-400 hover:text-indigo-300"
                  >
                    {presetText}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={aiDirecting || rendering || clips.length === 0}
                onClick={handleAIDirectorRun}
                className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 hover:bg-indigo-500 disabled:opacity-50"
              >
                {aiDirecting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    AI 导演分析高光并自动渲染中...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    AI 导演一键自动出片
                  </>
                )}
              </button>
            </div>

            {directorPlan && (
              <div className="rounded-xl border border-indigo-500/30 bg-slate-950/80 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-indigo-300">
                    AI 导演剪辑决策单（{directorPlan.mode === "llm" ? "大模型总导演" : "本地高光智能导演"}）
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {directorPlan.aspect_ratio} · {directorPlan.speed}x · {directorPlan.transition}
                  </span>
                </div>
                <p className="mt-1.5 leading-relaxed text-slate-300">{directorPlan.director_note}</p>
                <div className="mt-2.5 space-y-1.5">
                  {directorPlan.clip_plan.map((step, i) => (
                    <div
                      key={`${step.clip_index}-${i}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 font-semibold text-indigo-300">
                          {i + 1}. {step.role}
                        </span>
                        <span className="font-medium text-white">{step.filename}</span>
                      </div>
                      <div className="text-slate-400">
                        <span className="font-mono text-cyan-300">
                          {step.start.toFixed(1)}s - {step.end.toFixed(1)}s
                        </span>{" "}
                        · {step.reason}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Presets, Transitions, BGM & Overlays */}
          <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-white">
                <Sparkles className="h-4 w-4 text-amber-400" />
                成片风格、转场与 BGM 配乐
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPreset("dy")}
                  className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-xs text-cyan-300 hover:bg-cyan-500/20"
                >
                  抖音 9:16 快切
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("xhs")}
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/20"
                >
                  小红书 3:4 种草
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("wide")}
                  className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-500/20"
                >
                  横屏 16:9
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">成片名称</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  新片段默认上限：<strong className="text-cyan-300">{maxSecPerClip}s</strong>
                </label>
                <input
                  type="range"
                  min="1.5"
                  max="10"
                  step="0.5"
                  value={maxSecPerClip}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setMaxSecPerClip(v);
                    setClips((prev) => prev.map((c) => ({ ...c, maxSec: v })));
                  }}
                  className="mt-2 w-full accent-indigo-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  全局倍速：<strong className="text-indigo-300">{speed.toFixed(2)}x</strong>
                </label>
                <input
                  type="range"
                  min="0.8"
                  max="1.5"
                  step="0.05"
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="mt-2 w-full accent-indigo-500"
                />
              </div>
            </div>

            {/* Transition & BGM Controls with Audition Button */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">片段转场效果</label>
                <select
                  value={transition}
                  onChange={(e) => setTransition(e.target.value as "none" | "fade" | "fadewhite" | "wipeleft")}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="fade">柔和叠化 (Fade)</option>
                  <option value="fadewhite">闪白卡点 (抖音热门)</option>
                  <option value="wipeleft">左滑切镜 (干货对比)</option>
                  <option value="none">无转场硬切</option>
                </select>
              </div>
              <div>
                <label className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
                  <span className="flex items-center gap-1">
                    <Music className="h-3 w-3 text-cyan-400" /> BGM 背景音乐
                  </span>
                  {(bgmPreset !== "none" || bgmFile) && (
                    <button
                      type="button"
                      onClick={toggleBgmPreview}
                      className="flex items-center gap-1 text-[11px] font-medium text-cyan-300 hover:underline"
                    >
                      {playingBgm ? (
                        <>
                          <Square className="h-2.5 w-2.5 fill-current" /> 停止
                        </>
                      ) : (
                        <>
                          <Play className="h-2.5 w-2.5 fill-current" /> 试听
                        </>
                      )}
                    </button>
                  )}
                </label>
                <select
                  value={bgmPreset}
                  onChange={(e) => {
                    audioRef.current?.pause();
                    setPlayingBgm(false);
                    setBgmPreset(e.target.value as "none" | "upbeat_pop" | "chill_lofi" | "tech_pulse");
                    setBgmFile(null);
                  }}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="upbeat_pop">内置：轻快卡点节奏</option>
                  <option value="chill_lofi">内置：小红书舒缓氛围</option>
                  <option value="tech_pulse">内置：科技脉冲节拍</option>
                  <option value="none">不加 BGM</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">音频混音模式</label>
                <select
                  value={bgmMode}
                  onChange={(e) => setBgmMode(e.target.value as "duck" | "music_only")}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="duck">保留原声（BGM 轻声铺底）</option>
                  <option value="music_only">纯音乐卡点（静音原声）</option>
                </select>
              </div>
              <div className="flex items-center justify-between sm:col-span-3">
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-indigo-300 hover:text-indigo-200">
                  <Upload className="h-3.5 w-3.5" />
                  {bgmFile ? `已选自定义 BGM：${bgmFile.name}` : "或上传本地 MP3 / WAV 作为背景音乐"}
                  <input
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a"
                    className="hidden"
                    onChange={(e) => {
                      audioRef.current?.pause();
                      setPlayingBgm(false);
                      setBgmFile(e.target.files?.[0] || null);
                    }}
                  />
                </label>
                {bgmFile && (
                  <button
                    type="button"
                    onClick={() => {
                      audioRef.current?.pause();
                      setPlayingBgm(false);
                      setBgmFile(null);
                    }}
                    className="text-[11px] text-slate-500 hover:text-rose-400"
                  >
                    清除自定义音频
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="顶部花字标题（留空不叠加）"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <input
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="底部引导金句（可选）"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={removeSilence}
                  onChange={(e) => setRemoveSilence(e.target.checked)}
                  className="accent-indigo-500"
                />
                自动跳过片头静音
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={antiJumpCut}
                  onChange={(e) => setAntiJumpCut(e.target.checked)}
                  className="accent-indigo-500"
                />
                防跳切交替推镜
              </label>
              <select
                value={overlayStyle}
                onChange={(e) => setOverlayStyle(e.target.value as OverlayStyleType)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200"
              >
                <option value="douyin_neon">花字：抖音霓虹</option>
                <option value="xhs_editorial">花字：小红书杂志</option>
                <option value="minimal_gold">花字：极简黑金</option>
                <option value="none">不加花字</option>
              </select>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={rendering || clips.length === 0}
              onClick={handleRender}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 hover:from-indigo-500 hover:to-cyan-500 disabled:opacity-50"
            >
              {rendering ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  正在自动混剪 {clips.length} 个片段（含转场与 BGM 混音）...
                </>
              ) : (
                <>
                  <Scissors className="h-4 w-4" />
                  一键自动混剪成片（{aspectRatio} · {clips.length} 段）
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right: Output Preview & History */}
        <div className="space-y-4 lg:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <span className="text-sm font-semibold text-white">成片预览（{jobs.length}）</span>
              <div className="flex items-center gap-1.5">
                {failedCount > 0 && (
                  <button
                    type="button"
                    disabled={clearingFailed}
                    onClick={handleClearFailed}
                    className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20"
                  >
                    清理失败 ({failedCount})
                  </button>
                )}
                {window.clipPulseDesktop?.isDesktop && activeJob?.output_url && (
                  <button
                    type="button"
                    onClick={() => {
                      const fname = activeJob.output_url.split("/").pop() || "";
                      window.clipPulseDesktop?.revealExportFile(fname);
                    }}
                    className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:border-indigo-500/50"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    打开目录
                  </button>
                )}
                {activeJob?.output_url && (
                  <a
                    href={activeJob.output_url}
                    download={`${activeJob.title}.mp4`}
                    className="flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
                  >
                    <Download className="h-3.5 w-3.5" />
                    下载 MP4
                  </a>
                )}
              </div>
            </div>

            {activeJob?.status === "failed" ? (
              <div className="border-b border-slate-800 bg-rose-500/10 p-5 text-xs text-rose-300">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertCircle className="h-4 w-4" />
                  该导出任务渲染失败：{activeJob.title}
                </div>
                <p className="mt-1.5 break-all text-slate-400">
                  {activeJob.error_message || "历史失败任务，可点击右上角「清理失败」移除。"}
                </p>
              </div>
            ) : activeJob?.output_url ? (
              <div className="border-b border-slate-800">
                <video
                  key={activeJob.id}
                  src={activeJob.output_url}
                  controls
                  playsInline
                  className="max-h-[340px] w-full bg-black object-contain"
                />
                <div className="flex items-center justify-between px-4 py-2.5 text-xs text-slate-400">
                  <span className="flex items-center gap-1.5 truncate text-white">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    {activeJob.title}
                  </span>
                  <span className="shrink-0">
                    {activeJob.aspect_ratio} · {activeJob.output_duration.toFixed(1)}s ({activeJob.segments_count}段)
                  </span>
                </div>
              </div>
            ) : (
              <div className="px-4 py-16 text-center text-xs text-slate-500">
                在左侧上传多个视频片段并点击「一键自动混剪成片」，成片将直接在此播放并支持下载。
              </div>
            )}

            {jobs.length > 0 && (
              <div className="max-h-56 space-y-1.5 overflow-y-auto p-3">
                {jobs.map((job) => (
                  <div
                    key={job.id}
                    onClick={() => onSelectJob(job)}
                    className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
                      activeJob?.id === job.id
                        ? "border-indigo-500/60 bg-indigo-500/10"
                        : "border-slate-800 bg-slate-950/50 hover:border-slate-700"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            job.status === "failed"
                              ? "bg-rose-500/20 text-rose-300"
                              : "bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          {job.status === "failed" ? "失败" : "完成"}
                        </span>
                        <span className="truncate font-medium text-slate-200">{job.title}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {job.target_platform === "douyin" ? "抖音" : "小红书"} · {job.aspect_ratio} ·{" "}
                        {job.output_duration.toFixed(1)}s
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation();
                        await api.deleteEditJob(job.id);
                        onJobDeleted(job.id);
                      }}
                      className="rounded p-1 text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Single uploaded clip preview modal */}
      {previewClip && (
        <div
          onClick={() => setPreviewClip(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <span className="truncate text-sm font-semibold text-white">
                片段预览：{previewClip.file.name}（截取前 {previewClip.maxSec}s）
              </span>
              <button
                type="button"
                onClick={() => setPreviewClip(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <video
              src={previewClip.previewUrl}
              controls
              autoPlay
              playsInline
              className="max-h-[65vh] w-full bg-black object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
