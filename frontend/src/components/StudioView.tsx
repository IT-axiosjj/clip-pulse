import { useEffect, useMemo, useRef, useState } from "react";
import {
  Scissors,
  Sparkles,
  Play,
  Pause,
  Plus,
  Trash2,
  Download,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Layers,
  Type,
  Activity,
  VolumeX,
  FolderOpen,
  Film,
  Sliders,
  BookMarked,
} from "lucide-react";
import { api } from "../api";
import { AIDirectorView } from "./AIDirectorView";
import { MultiClipPanel } from "./MultiClipPanel";
import type {
  AspectRatioType,
  EditClipSegment,
  EditJobItem,
  HotTrendItem,
  OverlayStyleType,
  PlatformType,
  RecipeItem,
  SmartEditPlan,
  SmartPlansResponse,
  VideoAnalysisResult,
  VideoItem,
} from "../types";

type SingleResourceTab = "source" | "plans" | "segments" | "titles";

const OVERLAY_CATALOG: Array<{
  id: OverlayStyleType;
  name: string;
  desc: string;
  previewClass: string;
}> = [
  {
    id: "douyin_neon",
    name: "抖音霓虹",
    desc: "青蓝描边 + 亮黄大字",
    previewClass: "overlay-douyin-neon border border-cyan-400/80 bg-slate-950/90 text-yellow-200",
  },
  {
    id: "xhs_editorial",
    name: "小红书杂志",
    desc: "暖白圆角 + 玫红质感",
    previewClass: "overlay-xhs-editorial border border-rose-300 bg-amber-50 text-slate-900",
  },
  {
    id: "variety_pop",
    name: "综艺爆款",
    desc: "明黄底色 + 粗红描边",
    previewClass: "overlay-variety-pop border-2 border-rose-600 bg-yellow-300 text-slate-950 font-black",
  },
  {
    id: "cyber_glitch",
    name: "赛博紫电",
    desc: "深紫玻璃 + 霓虹青字",
    previewClass: "overlay-cyber-glitch border border-purple-400/80 bg-purple-950/90 text-cyan-200",
  },
  {
    id: "minimal_gold",
    name: "极简黑金",
    desc: "暗黑磨砂 + 鎏金细边",
    previewClass: "overlay-minimal-gold border border-amber-400/80 bg-neutral-950/90 text-amber-100",
  },
  {
    id: "cinema_sub",
    name: "电影感底条",
    desc: "通栏半透 + 极简白字",
    previewClass: "overlay-cinema-sub bg-black/75 text-white border-y border-white/25 rounded-none",
  },
  {
    id: "none",
    name: "纯净无花字",
    desc: "保留原始画面不叠字",
    previewClass: "border border-dashed border-slate-500/60 bg-transparent text-slate-400",
  },
];

interface StudioViewProps {
  videos: VideoItem[];
  recipes: RecipeItem[];
  jobs: EditJobItem[];
  initialVideoId: string | null;
  initialAnalysis: VideoAnalysisResult | null;
  initialRecipe: RecipeItem | null;
  initialTrend?: HotTrendItem | null;
  onClearTrend?: () => void;
  onJobsCreated: (newJobs: EditJobItem[]) => void;
  onJobDeleted: (jobId: string) => void;
  onFailedJobsCleared: () => void;
}

export function StudioView({
  videos,
  recipes,
  jobs,
  initialVideoId,
  initialAnalysis,
  initialRecipe,
  initialTrend,
  onClearTrend,
  onJobsCreated,
  onJobDeleted,
  onFailedJobsCleared,
}: StudioViewProps) {
  const [mode, setMode] = useState<"ai" | "multi" | "single">(
    initialTrend ? "multi" : initialVideoId || initialAnalysis ? "single" : "multi"
  );
  const [stageMode, setStageMode] = useState<"live" | "output">("live");
  const [singleTab, setSingleTab] = useState<SingleResourceTab>("plans");

  const playableVideos = useMemo(() => videos.filter((v) => Boolean(v.video_url)), [videos]);
  const [videoId, setVideoId] = useState<string>(initialVideoId || playableVideos[0]?.id || "");
  const currentVideo = playableVideos.find((v) => v.id === videoId) || playableVideos[0] || null;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [previewingCut, setPreviewingCut] = useState(false);

  const [smartData, setSmartData] = useState<SmartPlansResponse | null>(null);
  const [loadingPlans, setLoadingPlans] = useState(false);
  const [activePlanId, setActivePlanId] = useState<string>("");

  const [title, setTitle] = useState("爆款二创自动成片");
  const [targetPlatform, setTargetPlatform] = useState<PlatformType>(
    initialRecipe?.platform || "douyin"
  );
  const [aspectRatio, setAspectRatio] = useState<AspectRatioType>(
    initialRecipe?.aspect_ratio || "9:16"
  );
  const [speed, setSpeed] = useState<number>(initialRecipe?.speed || 1.15);
  const [removeSilence, setRemoveSilence] = useState<boolean>(
    initialRecipe?.remove_silence ?? true
  );
  const [antiJumpCut, setAntiJumpCut] = useState<boolean>(true);
  const [overlayStyle, setOverlayStyle] = useState<OverlayStyleType>("none");
  const [headline, setHeadline] = useState<string>("");
  const [caption, setCaption] = useState<string>("");
  const [segments, setSegments] = useState<EditClipSegment[]>([]);

  const [rendering, setRendering] = useState(false);
  const [dualRendering, setDualRendering] = useState(false);
  const [clearingFailed, setClearingFailed] = useState(false);
  const [error, setError] = useState("");
  const [activeJob, setActiveJob] = useState<EditJobItem | null>(jobs[0] || null);

  const duration = smartData?.duration || currentVideo?.duration || 12;
  const failedCount = jobs.filter((j) => j.status === "failed").length;

  useEffect(() => {
    if (initialVideoId && playableVideos.some((v) => v.id === initialVideoId)) {
      setVideoId(initialVideoId);
    }
  }, [initialVideoId, playableVideos]);

  // Fetch smart auto-edit plans + real timeline scene cuts & silences whenever video changes
  useEffect(() => {
    if (!currentVideo) return;
    let cancelled = false;
    setLoadingPlans(true);
    setPreviewingCut(false);
    setError("");
    api
      .getSmartEditPlans(currentVideo.id)
      .then((res) => {
        if (cancelled) return;
        setSmartData(res);
        // Auto-apply first plan or initialRecipe/initialAnalysis
        if (initialRecipe) {
          applyRecipe(initialRecipe, res.duration, currentVideo.title);
        } else if (
          initialAnalysis &&
          initialAnalysis.video_id === currentVideo.id &&
          initialAnalysis.segments.length > 0
        ) {
          setTitle(`${currentVideo.title.slice(0, 16)} - 拆解自动剪辑`);
          setHeadline(`3秒看懂！${currentVideo.title.slice(0, 14)}`);
          setCaption("点赞收藏 · 直接复用爆款结构");
          setSegments(
            initialAnalysis.segments.map((s) => ({
              start: s.start,
              end: s.end,
              label: s.label,
              enabled: s.keep_recommended,
            }))
          );
          setActivePlanId("");
        } else if (res.plans.length > 0) {
          applySmartPlan(res.plans[0], currentVideo.title, true);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "加载智能方案失败");
      })
      .finally(() => {
        if (!cancelled) setLoadingPlans(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentVideo?.id]);

  function applySmartPlan(plan: SmartEditPlan, videoTitle?: string, defaultNoOverlay = false) {
    setActivePlanId(plan.id);
    setTargetPlatform(plan.platform);
    setAspectRatio(plan.aspect_ratio);
    setSpeed(plan.speed);
    setRemoveSilence(plan.remove_silence);
    setAntiJumpCut(plan.anti_jump_cut);
    setOverlayStyle(defaultNoOverlay ? "none" : plan.overlay_style);
    setHeadline(plan.headline);
    setCaption(plan.caption);
    setTitle(`${(videoTitle || currentVideo?.title || "视频").slice(0, 14)} - ${plan.name}`);
    setSegments(plan.segments.map((s) => ({ ...s, enabled: s.enabled ?? true })));
    setPreviewingCut(false);
    setStageMode("live");
  }

  function applyRecipe(recipe: RecipeItem, durOverride?: number, videoTitle?: string) {
    const dur = durOverride || duration;
    setActivePlanId(`recipe:${recipe.id}`);
    setTargetPlatform(recipe.platform);
    setAspectRatio(recipe.aspect_ratio);
    setSpeed(recipe.speed);
    setRemoveSilence(recipe.remove_silence);
    setOverlayStyle(recipe.overlay_style || "none");
    setHeadline(`${(videoTitle || currentVideo?.title || "").slice(0, 14)}`);
    setTitle(`${(videoTitle || currentVideo?.title || "视频").slice(0, 14)} - ${recipe.name}`);
    const hookEnd = Number(Math.min(recipe.hook_seconds, dur * 0.35).toFixed(1));
    const maxEnd = Number(Math.min(dur, recipe.max_duration).toFixed(1));
    setSegments([
      { start: 0, end: hookEnd, label: "配方开场钩子", enabled: true },
      {
        start: Number(Math.min(hookEnd + 0.3, Math.max(0.5, maxEnd - 1)).toFixed(1)),
        end: maxEnd,
        label: "配方精华主段",
        enabled: true,
      },
    ]);
    setStageMode("live");
  }

  // Real-time Cut Preview engine: plays ONLY enabled segments sequentially at selected speed!
  const enabledSegments = useMemo(
    () => segments.filter((s) => s.enabled !== false && s.end > s.start),
    [segments]
  );

  const estimatedDuration = useMemo(() => {
    const raw = enabledSegments.reduce((acc, s) => acc + Math.max(0, s.end - s.start), 0);
    return raw / Math.max(0.5, speed);
  }, [enabledSegments, speed]);

  function togglePreviewCut() {
    const vid = videoRef.current;
    if (!vid || enabledSegments.length === 0) return;
    if (previewingCut) {
      vid.pause();
      setPreviewingCut(false);
      return;
    }
    vid.playbackRate = speed;
    vid.currentTime = enabledSegments[0].start;
    setPreviewingCut(true);
    vid.play().catch(() => setPreviewingCut(false));
  }

  function handleVideoTimeUpdate() {
    const vid = videoRef.current;
    if (!vid) return;
    const t = vid.currentTime;
    setCurrentTime(t);

    if (!previewingCut || enabledSegments.length === 0) return;

    // Find which enabled segment we are currently inside
    const curIdx = enabledSegments.findIndex((s) => t >= s.start - 0.15 && t < s.end - 0.05);
    if (curIdx !== -1) return;

    // Otherwise jump to the next enabled segment after current time
    const nextSeg = enabledSegments.find((s) => s.start > t + 0.02);
    if (nextSeg) {
      vid.currentTime = nextSeg.start;
    } else {
      vid.pause();
      setPreviewingCut(false);
    }
  }

  function seekTo(sec: number) {
    const vid = videoRef.current;
    if (!vid) return;
    const clamped = Math.max(0, Math.min(duration, sec));
    vid.currentTime = clamped;
    setCurrentTime(clamped);
  }

  function handleTimelineClick(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekTo(ratio * duration);
  }

  function splitAtPlayhead() {
    const t = Number(currentTime.toFixed(2));
    const idx = segments.findIndex((s) => t > s.start + 0.3 && t < s.end - 0.3);
    if (idx === -1) {
      setError("请先将播放头移动到某个片段中间位置，再点击「在播放头切一刀」。");
      return;
    }
    setError("");
    const target = segments[idx];
    const left: EditClipSegment = { ...target, end: t, label: `${target.label} (前)` };
    const right: EditClipSegment = { ...target, start: t, label: `${target.label} (后)` };
    setSegments([...segments.slice(0, idx), left, right, ...segments.slice(idx + 1)]);
  }

  function addSegment() {
    const lastEnd = segments.length > 0 ? segments[segments.length - 1].end : 0;
    const start = Number(Math.min(lastEnd, Math.max(0, duration - 2)).toFixed(1));
    const end = Number(Math.min(duration, start + 2.5).toFixed(1));
    setSegments([
      ...segments,
      { start, end, label: `新增片段 ${segments.length + 1}`, enabled: true },
    ]);
  }

  function updateSegment(idx: number, patch: Partial<EditClipSegment>) {
    setSegments((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  }

  function moveSegment(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= segments.length) return;
    const copy = [...segments];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setSegments(copy);
  }

  function removeSegment(idx: number) {
    setSegments((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleRender() {
    if (!currentVideo) return;
    setRendering(true);
    setError("");
    try {
      const job = await api.runAutoEdit({
        video_id: currentVideo.id,
        recipe_id: null,
        title,
        target_platform: targetPlatform,
        aspect_ratio: aspectRatio,
        speed,
        remove_silence: removeSilence,
        anti_jump_cut: antiJumpCut,
        overlay_style: overlayStyle,
        headline,
        caption,
        segments,
      });
      onJobsCreated([job]);
      setActiveJob(job);
      setStageMode("output");
    } catch (err) {
      setError(err instanceof Error ? err.message : "自动剪辑失败");
    } finally {
      setRendering(false);
    }
  }

  async function handleDualExport() {
    if (!currentVideo) return;
    setDualRendering(true);
    setError("");
    try {
      const created = await api.runDualExport({
        video_id: currentVideo.id,
        title: currentVideo.title.slice(0, 14),
        speed,
        remove_silence: removeSilence,
        anti_jump_cut: antiJumpCut,
        headline,
        caption,
        segments,
      });
      onJobsCreated(created);
      if (created.length > 0) {
        setActiveJob(created[0]);
        setStageMode("output");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "双平台出片失败");
    } finally {
      setDualRendering(false);
    }
  }

  async function handleDeleteJob(jobId: string) {
    await api.deleteEditJob(jobId);
    onJobDeleted(jobId);
    if (activeJob?.id === jobId) {
      setActiveJob(jobs.find((j) => j.id !== jobId) || null);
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

  const stageAspectClass =
    aspectRatio === "9:16"
      ? "aspect-[9/16] h-full max-h-[calc(100vh-360px)] min-h-[280px]"
      : aspectRatio === "3:4"
      ? "aspect-[3/4] h-full max-h-[calc(100vh-360px)] min-h-[280px]"
      : aspectRatio === "16:9"
      ? "aspect-video w-full max-w-[540px]"
      : "max-h-[calc(100vh-360px)] min-h-[260px] w-full";

  const currentOverlayObj =
    OVERLAY_CATALOG.find((o) => o.id === overlayStyle) || OVERLAY_CATALOG[0];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {/* Mode switcher */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-1.5">
        <button
          type="button"
          onClick={() => setMode("ai")}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            mode === "ai"
              ? "bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-md shadow-indigo-500/20"
              : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          AI 剪辑
        </button>
        <button
          type="button"
          onClick={() => setMode("multi")}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            mode === "multi"
              ? "bg-indigo-600 text-white shadow-md shadow-indigo-500/20"
              : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          多片段混剪
        </button>
        <button
          type="button"
          onClick={() => setMode("single")}
          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            mode === "single"
              ? "bg-indigo-600 text-white shadow-md shadow-indigo-500/20"
              : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          }`}
        >
          <Scissors className="h-3.5 w-3.5" />
          单视频精剪
        </button>
      </div>

      {mode === "ai" ? (
        <AIDirectorView
          jobs={jobs}
          onJobCreated={(job) => onJobsCreated([job])}
        />
      ) : mode === "multi" ? (
        <MultiClipPanel
          jobs={jobs}
          activeJob={activeJob}
          initialTrend={initialTrend}
          initialRecipe={initialRecipe}
          onClearTrend={onClearTrend}
          onSelectJob={setActiveJob}
          onJobCreated={(job) => onJobsCreated([job])}
          onJobDeleted={onJobDeleted}
          onFailedJobsCleared={onFailedJobsCleared}
        />
      ) : (
        /* Unified 2-Column Layout matching AI 剪辑 & 多片段混剪: Left Preview Stage (5/12) + Right Combined Tool Card (7/12) */
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 xl:grid-cols-12">
          {/* LEFT (5/12): Live Preview, Timeline & Exported Video Stage */}
          <div className="flex min-h-[460px] flex-col rounded-2xl border border-slate-800 bg-slate-900 p-5 xl:col-span-5">
            {/* Stage Header: Live / Output Toggle + Aspect Ratio Pills */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 rounded-xl border border-slate-800/80 bg-slate-950 p-1">
                <button
                  type="button"
                  onClick={() => setStageMode("live")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    stageMode === "live"
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  实时预览
                </button>
                <button
                  type="button"
                  onClick={() => setStageMode("output")}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    stageMode === "output"
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <span>成片</span>
                  {activeJob?.output_url && (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  )}
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {(["9:16", "3:4", "16:9", "original"] as AspectRatioType[]).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => {
                      setAspectRatio(ar);
                      if (ar === "9:16") setTargetPlatform("douyin");
                      if (ar === "3:4") setTargetPlatform("xiaohongshu");
                      setStageMode("live");
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      aspectRatio === ar
                        ? "border-indigo-500/70 bg-indigo-500/12 text-indigo-300"
                        : "border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-600"
                    }`}
                  >
                    {ar === "original" ? "原比例" : ar}
                  </button>
                ))}
              </div>
            </div>

            {/* Stage Canvas */}
            <div className="studio-stage-backdrop flex flex-1 items-center justify-center rounded-2xl border border-slate-800/60 bg-slate-950/60 p-4">
              {stageMode === "output" ? (
                activeJob?.output_url ? (
                  <video
                    key={activeJob.id}
                    src={activeJob.output_url}
                    controls
                    playsInline
                    className="max-h-[calc(100vh-320px)] w-full rounded-xl bg-black object-contain shadow-lg"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-700/80 bg-slate-900 text-slate-400">
                      <Film className="h-5 w-5" />
                    </div>
                    <div className="text-sm font-semibold text-white">暂无已导出成片</div>
                    <p className="mt-1.5 max-w-[240px] text-xs leading-relaxed text-slate-400">
                      在右侧选择方案或调整片段后点击「导出成片」，成品将自动在这里播放
                    </p>
                  </div>
                )
              ) : (
                <div
                  className={`studio-canvas-dark relative flex items-center justify-center overflow-hidden rounded-2xl border border-slate-800 shadow-xl ${stageAspectClass}`}
                >
                  {currentVideo?.video_url ? (
                    <video
                      ref={videoRef}
                      key={currentVideo.id}
                      src={currentVideo.video_url}
                      onTimeUpdate={handleVideoTimeUpdate}
                      onEnded={() => setPreviewingCut(false)}
                      controls
                      playsInline
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="px-6 text-center">
                      <Sparkles className="mx-auto mb-2.5 h-8 w-8 text-indigo-500/80" />
                      <div className="studio-canvas-title text-sm font-semibold text-white">
                        暂无可用视频
                      </div>
                      <div className="studio-canvas-subtitle mt-1 text-[11px] text-slate-400">
                        请先上传视频或从素材库导入
                      </div>
                    </div>
                  )}

                  {/* WYSIWYG Hook Headline Overlay */}
                  {overlayStyle !== "none" && headline.trim() && (
                    <div className="pointer-events-none absolute inset-x-3 top-[8%] z-20 flex justify-center">
                      <div
                        className={`max-w-full rounded-xl px-3.5 py-2 text-center text-sm font-bold leading-snug shadow-lg ${currentOverlayObj.previewClass}`}
                      >
                        {headline}
                      </div>
                    </div>
                  )}

                  {/* WYSIWYG Bottom Caption Overlay */}
                  {overlayStyle !== "none" && caption.trim() && (
                    <div className="pointer-events-none absolute inset-x-4 bottom-[12%] z-20 flex justify-center">
                      <div
                        className={`rounded-lg px-3 py-1 text-center text-xs font-medium ${
                          overlayStyle === "xhs_editorial"
                            ? "bg-white/90 text-slate-900 shadow"
                            : "bg-black/75 text-white"
                        }`}
                      >
                        {caption}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Stage Footer: Interactive Timeline (live mode) OR Exported Job Info (output mode) */}
            {stageMode === "live" ? (
              <div className="mt-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={togglePreviewCut}
                      disabled={enabledSegments.length === 0}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                        previewingCut
                          ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                          : "bg-indigo-600 text-white hover:bg-indigo-500"
                      }`}
                    >
                      {previewingCut ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                      {previewingCut ? "停止试看" : "剪前试看"}
                    </button>
                    <button
                      type="button"
                      onClick={splitAtPlayhead}
                      className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-indigo-400 hover:text-indigo-300"
                    >
                      <Scissors className="h-3.5 w-3.5" />
                      {currentTime.toFixed(1)}s 切一刀
                    </button>
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-slate-400">
                    <span>
                      预计{" "}
                      <strong className="font-mono text-emerald-400">
                        {estimatedDuration.toFixed(1)}s
                      </strong>{" "}
                      ({enabledSegments.length}/{segments.length}段)
                    </span>
                  </div>
                </div>

                {/* Interactive Visual Timeline Track */}
                <div
                  onClick={handleTimelineClick}
                  className="single-timeline-track relative h-12 w-full cursor-pointer overflow-hidden rounded-xl border border-slate-800 bg-slate-950/90"
                >
                  {/* Silence zones */}
                  {(smartData?.silences || []).map((sil, i) => (
                    <div
                      key={`sil-${i}`}
                      title={`静音停顿 ${sil.start}s - ${sil.end}s`}
                      style={{
                        left: `${(sil.start / duration) * 100}%`,
                        width: `${Math.max(1, ((sil.end - sil.start) / duration) * 100)}%`,
                      }}
                      className="absolute inset-y-0 border-x border-amber-400/30 bg-amber-500/20"
                    />
                  ))}

                  {/* Segment blocks */}
                  {segments.map((seg, idx) => {
                    const leftPct = (seg.start / duration) * 100;
                    const widthPct = Math.max(2, ((seg.end - seg.start) / duration) * 100);
                    const active = seg.enabled !== false;
                    return (
                      <div
                        key={`blk-${idx}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          seekTo(seg.start);
                        }}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        className={`absolute top-1.5 bottom-1.5 flex items-center justify-center overflow-hidden rounded-lg border px-1.5 text-[10px] font-semibold transition ${
                          active
                            ? "timeline-seg-active border-indigo-400/70 bg-indigo-600/80 text-white hover:bg-indigo-500"
                            : "border-slate-700 bg-slate-800/40 text-slate-500 line-through"
                        }`}
                      >
                        <span className="truncate">{seg.label}</span>
                      </div>
                    );
                  })}

                  {/* Scene cut markers */}
                  {(smartData?.scene_cuts || []).map((cut, i) => (
                    <div
                      key={`cut-${i}`}
                      style={{ left: `${(cut / duration) * 100}%` }}
                      className="pointer-events-none absolute inset-y-0 w-0.5 bg-cyan-400/75"
                    />
                  ))}

                  {/* Playhead */}
                  <div
                    style={{ left: `${Math.min(100, (currentTime / duration) * 100)}%` }}
                    className="pointer-events-none absolute inset-y-0 w-0.5 bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)]"
                  />
                </div>

                {/* Compact legend + active style pills */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2 w-2 rounded-full bg-indigo-500" /> 保留片段
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2 w-2 rounded-full bg-amber-400/80" /> 静音气口
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block h-2 w-0.5 bg-cyan-400" /> 镜头切点
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-lg bg-slate-950 px-2 py-0.5 text-indigo-300">
                      {currentOverlayObj.name}
                    </span>
                    <span className="rounded-lg bg-slate-950 px-2 py-0.5 font-mono text-cyan-300">
                      {speed.toFixed(2)}x
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              activeJob?.output_url && (
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-800 pt-3 text-xs text-slate-400">
                  <span className="flex items-center gap-1.5 truncate font-medium text-white">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    {activeJob.title}
                  </span>
                  <span className="shrink-0 font-mono">
                    {activeJob.aspect_ratio} · {activeJob.output_duration.toFixed(1)}s
                  </span>
                </div>
              )
            )}
          </div>

          {/* RIGHT (7/12): Single Combined Tool Card containing 2 Sub-Cards */}
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 lg:grid-cols-12 xl:col-span-7">
            {/* Sub-Card 1 (7/12): Tabbed Single-Video Controls */}
            <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-950/50 lg:col-span-7">
              {/* 4 Category Tabs matching MultiClipPanel */}
              <div className="grid grid-cols-4 border-b border-slate-800 bg-slate-950/60 p-1.5">
                {[
                  {
                    id: "plans",
                    label: `方案(${smartData?.plans.length || 0})`,
                    icon: <Sparkles className="h-4 w-4" />,
                  },
                  {
                    id: "source",
                    label: `素材(${playableVideos.length})`,
                    icon: <Film className="h-4 w-4" />,
                  },
                  {
                    id: "segments",
                    label: `片段(${segments.length})`,
                    icon: <Scissors className="h-4 w-4" />,
                  },
                  {
                    id: "titles",
                    label: "花字(6)",
                    icon: <Type className="h-4 w-4" />,
                  },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSingleTab(t.id as SingleResourceTab)}
                    className={`flex flex-col items-center gap-1 rounded-2xl py-2.5 text-[11px] font-semibold transition ${
                      singleTab === t.id
                        ? "bg-indigo-600 text-white shadow-md shadow-indigo-500/25"
                        : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>

              {/* Drawer Body */}
              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                {/* TAB 1: AI SMART PLANS + TEAM RECIPES */}
                {singleTab === "plans" && (
                  <div className="space-y-4">
                    {/* Active source quick pill */}
                    {currentVideo && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="shrink-0 rounded-md bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                            {currentVideo.platform === "douyin" ? "抖音" : "小红书"}
                          </span>
                          <span className="truncate font-medium text-white">
                            {currentVideo.title}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSingleTab("source")}
                          className="shrink-0 text-[11px] font-medium text-indigo-300 hover:underline"
                        >
                          切换素材
                        </button>
                      </div>
                    )}

                    {/* AI Smart Plans */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 font-semibold text-white">
                          <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
                          AI 智能推荐方案
                        </span>
                        {smartData && (
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="flex items-center gap-1 text-cyan-300">
                              <Activity className="h-3 w-3" />
                              切点 {smartData.scene_cuts.length}
                            </span>
                            <span className="flex items-center gap-1 text-amber-300">
                              <VolumeX className="h-3 w-3" />
                              气口 {smartData.silences.length}
                            </span>
                          </div>
                        )}
                      </div>

                      {loadingPlans ? (
                        <div className="flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-400">
                          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                          正在分析音视频节奏并生成爆款剪辑方案...
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {(smartData?.plans || []).map((plan) => {
                            const active = activePlanId === plan.id;
                            return (
                              <button
                                key={plan.id}
                                type="button"
                                onClick={() => applySmartPlan(plan)}
                                className={`w-full rounded-2xl border p-3.5 text-left transition ${
                                  active
                                    ? "border-indigo-500 bg-indigo-500/12 ring-1 ring-indigo-500/30"
                                    : "border-slate-800 bg-slate-950/70 hover:border-slate-600"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-white">
                                    {plan.name}
                                  </span>
                                  <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                                    预测 {plan.predicted_score} 分
                                  </span>
                                </div>
                                <div className="mt-1 text-[11px] font-medium text-cyan-300">
                                  {plan.tagline}
                                </div>
                                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-400">
                                  {plan.reason}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Team Recipes */}
                    {recipes.length > 0 && (
                      <div className="space-y-2.5 border-t border-slate-800 pt-4">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                          <BookMarked className="h-3.5 w-3.5 text-cyan-400" />
                          套用团队配方
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {recipes.map((r) => {
                            const active = activePlanId === `recipe:${r.id}`;
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => applyRecipe(r)}
                                className={`rounded-2xl border p-3 text-left transition ${
                                  active
                                    ? "border-indigo-500 bg-indigo-500/12 ring-1 ring-indigo-500/30"
                                    : "border-slate-800 bg-slate-950/70 hover:border-slate-600"
                                }`}
                              >
                                <div className="truncate text-xs font-semibold text-white">
                                  {r.name}
                                </div>
                                <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-400">
                                  <span className="rounded bg-slate-800/80 px-1.5 py-0.5">
                                    {r.aspect_ratio}
                                  </span>
                                  <span className="rounded bg-slate-800/80 px-1.5 py-0.5 font-mono">
                                    {r.speed}x
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: SOURCE VIDEO LIBRARY */}
                {singleTab === "source" && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>点击切换要精剪的源视频素材</span>
                      {smartData && (
                        <span className="font-mono text-[11px] text-cyan-300">
                          切点 {smartData.scene_cuts.length} · 气口 {smartData.silences.length}
                        </span>
                      )}
                    </div>

                    {playableVideos.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-500">
                        暂无可剪辑视频，请点击右上角「上传视频」或「导入链接」。
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {playableVideos.map((v, idx) => {
                          const selected = currentVideo?.id === v.id;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                setVideoId(v.id);
                                setStageMode("live");
                              }}
                              className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3 text-left transition ${
                                selected
                                  ? "border-indigo-500 bg-indigo-500/12 ring-1 ring-indigo-500/30"
                                  : "border-slate-800 bg-slate-950/70 hover:border-slate-600"
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span
                                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                                    selected
                                      ? "bg-indigo-600 text-white"
                                      : "bg-slate-800 text-slate-400"
                                  }`}
                                >
                                  {idx + 1}
                                </span>
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-semibold text-white">
                                    {v.title}
                                  </div>
                                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                                    <span>{v.platform === "douyin" ? "抖音" : "小红书"}</span>
                                    <span>·</span>
                                    <span className="font-mono">{v.duration.toFixed(1)}s</span>
                                  </div>
                                </div>
                              </div>
                              {selected && (
                                <span className="shrink-0 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
                                  当前
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 3: SEGMENT LIST */}
                {singleTab === "segments" && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-400">
                        开关保留、调整起止时间或重新排序
                      </span>
                      <button
                        type="button"
                        onClick={addSegment}
                        className="flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        新增片段
                      </button>
                    </div>

                    {segments.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-500">
                        暂无片段，请套用智能方案或点击右上角「新增片段」。
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {segments.map((seg, idx) => {
                          const active = seg.enabled !== false;
                          return (
                            <div
                              key={idx}
                              className={`rounded-2xl border p-3 transition ${
                                active
                                  ? "border-slate-800 bg-slate-950/70"
                                  : "border-slate-800/60 bg-slate-950/30 opacity-60"
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => updateSegment(idx, { enabled: !active })}
                                  title={active ? "点击跳过此段" : "点击恢复保留"}
                                  className={`shrink-0 rounded-lg p-1.5 transition ${
                                    active
                                      ? "bg-indigo-500/20 text-indigo-300"
                                      : "bg-slate-800 text-slate-500"
                                  }`}
                                >
                                  {active ? (
                                    <Eye className="h-3.5 w-3.5" />
                                  ) : (
                                    <EyeOff className="h-3.5 w-3.5" />
                                  )}
                                </button>

                                <input
                                  value={seg.label}
                                  onChange={(e) => updateSegment(idx, { label: e.target.value })}
                                  className="min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-medium text-white"
                                />

                                <div className="flex shrink-0 items-center gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setStageMode("live");
                                      seekTo(seg.start);
                                    }}
                                    className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-cyan-300"
                                    title="定位播放"
                                  >
                                    <Play className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moveSegment(idx, -1)}
                                    className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                                    title="上移"
                                  >
                                    <ArrowUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moveSegment(idx, 1)}
                                    className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                                    title="下移"
                                  >
                                    <ArrowDown className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeSegment(idx)}
                                    className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                                    title="删除"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>

                              <div className="mt-2.5 flex items-center justify-between border-t border-slate-800/70 pt-2 text-[11px] text-slate-400">
                                <span>片段区间</span>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    step="0.1"
                                    min="0"
                                    max={duration}
                                    value={seg.start}
                                    onChange={(e) =>
                                      updateSegment(idx, { start: Number(e.target.value) })
                                    }
                                    className="w-16 rounded-lg border border-slate-700 bg-slate-900 px-2 py-0.5 text-center font-mono text-xs font-semibold text-cyan-300"
                                  />
                                  <span className="text-slate-500">→</span>
                                  <input
                                    type="number"
                                    step="0.1"
                                    min="0.2"
                                    max={duration}
                                    value={seg.end}
                                    onChange={(e) =>
                                      updateSegment(idx, { end: Number(e.target.value) })
                                    }
                                    className="w-16 rounded-lg border border-slate-700 bg-slate-900 px-2 py-0.5 text-center font-mono text-xs font-semibold text-cyan-300"
                                  />
                                  <span>s</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 4: VISUAL OVERLAY TITLE CARDS (identical to MultiClipPanel) */}
                {singleTab === "titles" && (
                  <div className="space-y-4">
                    <div className="space-y-2.5">
                      <div>
                        <label className="mb-1 block text-xs text-slate-400">
                          顶部钩子大字（画布实时预览）
                        </label>
                        <input
                          value={headline}
                          onChange={(e) => {
                            setHeadline(e.target.value);
                            setStageMode("live");
                          }}
                          placeholder="输入顶部吸睛标题..."
                          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs text-slate-400">
                          底部金句 / 引导字幕
                        </label>
                        <input
                          value={caption}
                          onChange={(e) => {
                            setCaption(e.target.value);
                            setStageMode("live");
                          }}
                          placeholder="输入底部引导文案..."
                          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      {OVERLAY_CATALOG.map((ov) => {
                        const active = overlayStyle === ov.id;
                        const isNone = ov.id === "none";
                        return (
                          <button
                            key={ov.id}
                            type="button"
                            onClick={() => {
                              setOverlayStyle(ov.id);
                              setStageMode("live");
                            }}
                            className={`rounded-2xl border p-2.5 text-left transition ${
                              active
                                ? "border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/30"
                                : "border-slate-800 bg-slate-950/70 hover:border-slate-600"
                            }`}
                          >
                            <div
                              className={`mb-2.5 flex h-12 items-center justify-center rounded-xl px-2 ${
                                isNone
                                  ? "overlay-preview-stage-empty border border-dashed border-slate-700 bg-slate-900/40"
                                  : "overlay-preview-stage bg-slate-900/90"
                              }`}
                            >
                              <span
                                className={`truncate rounded-lg px-2.5 py-0.5 text-[11px] font-bold ${ov.previewClass}`}
                              >
                                {isNone ? "无花字叠加" : "爆款花字示例"}
                              </span>
                            </div>
                            <div className="text-xs font-semibold text-white">{ov.name}</div>
                            <div className="mt-0.5 text-[10px] text-slate-400">{ov.desc}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Sub-Card 2 (5/12): Export Settings & History (matching MultiClipPanel) */}
            <div className="flex min-h-0 flex-col gap-4 rounded-xl border border-slate-800 bg-slate-950/50 p-4 lg:col-span-5">
              <div className="space-y-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Sliders className="h-4 w-4 text-indigo-400" />
                  导出设置
                </div>

                <div>
                  <label className="mb-1 block text-xs text-slate-400">成片名称</label>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs text-slate-400">
                    <span>全局倍速</span>
                    <strong className="rounded-md bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-indigo-300">
                      {speed.toFixed(2)}x
                    </strong>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={1.5}
                    step={0.01}
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    style={
                      {
                        "--slider-pct": `${(((speed - 0.75) / (1.5 - 0.75)) * 100).toFixed(2)}%`,
                      } as React.CSSProperties
                    }
                    className="studio-slider"
                  />
                </div>

                <div className="space-y-2 text-xs text-slate-300">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={removeSilence}
                      onChange={(e) => setRemoveSilence(e.target.checked)}
                      className="accent-indigo-500"
                    />
                    智能切除静音气口
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={antiJumpCut}
                      onChange={(e) => setAntiJumpCut(e.target.checked)}
                      className="accent-indigo-500"
                    />
                    防跳切交替推镜
                  </label>
                </div>

                {error && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                    {error}
                  </div>
                )}

                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={rendering || dualRendering || !currentVideo}
                    onClick={handleRender}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/20 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {rendering ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        导出中...
                      </>
                    ) : (
                      <>
                        <Scissors className="h-4 w-4" />
                        导出成片
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={rendering || dualRendering || !currentVideo}
                    onClick={handleDualExport}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {dualRendering ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        双版本生成中...
                      </>
                    ) : (
                      <>
                        <Layers className="h-3.5 w-3.5" />
                        双平台同出（9:16 + 3:4）
                      </>
                    )}
                  </button>
                </div>

                {activeJob?.output_url && (
                  <div className="flex gap-2">
                    <a
                      href={activeJob.output_url}
                      download={`${activeJob.title}.mp4`}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                    >
                      <Download className="h-3.5 w-3.5" />
                      下载
                    </a>
                    {window.clipPulseDesktop?.isDesktop && (
                      <button
                        type="button"
                        onClick={() => {
                          const fname = activeJob.output_url.split("/").pop() || "";
                          window.clipPulseDesktop?.revealExportFile(fname);
                        }}
                        className="flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-slate-200 hover:border-indigo-500/50"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        目录
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Export History */}
              <div className="flex min-h-0 flex-1 flex-col border-t border-slate-800 pt-3">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">导出记录 ({jobs.length})</span>
                  {failedCount > 0 && (
                    <button
                      type="button"
                      disabled={clearingFailed}
                      onClick={handleClearFailed}
                      className="rounded-lg bg-rose-500/15 px-2 py-0.5 text-[10px] font-medium text-rose-300 hover:bg-rose-500/25"
                    >
                      清理失败 ({failedCount})
                    </button>
                  )}
                </div>

                {jobs.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center text-xs text-slate-500">
                    暂无记录
                  </div>
                ) : (
                  <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                    {jobs.map((job) => (
                      <div
                        key={job.id}
                        onClick={() => {
                          setActiveJob(job);
                          if (job.output_url) setStageMode("output");
                        }}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                          activeJob?.id === job.id
                            ? "border-indigo-500/60 bg-indigo-500/10"
                            : "border-slate-800 bg-slate-900 hover:border-slate-700"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            {job.status === "failed" ? (
                              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            )}
                            <span className="truncate font-medium text-slate-200">{job.title}</span>
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-500">
                            {job.aspect_ratio} · {job.output_duration.toFixed(1)}s
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteJob(job.id);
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
        </div>
      )}
    </div>
  );
}
