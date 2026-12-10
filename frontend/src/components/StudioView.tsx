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
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Layers,
  Type,
  Activity,
  VolumeX,
  Wand2,
  FolderOpen,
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
  const [overlayStyle, setOverlayStyle] = useState<OverlayStyleType>("douyin_neon");
  const [headline, setHeadline] = useState<string>("");
  const [caption, setCaption] = useState<string>("");
  const [segments, setSegments] = useState<EditClipSegment[]>([]);

  const [rendering, setRendering] = useState(false);
  const [dualRendering, setDualRendering] = useState(false);
  const [error, setError] = useState("");
  const [activeJob, setActiveJob] = useState<EditJobItem | null>(jobs[0] || null);

  const duration = smartData?.duration || currentVideo?.duration || 12;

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
          applySmartPlan(res.plans[0], currentVideo.title);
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

  function applySmartPlan(plan: SmartEditPlan, videoTitle?: string) {
    setActivePlanId(plan.id);
    setTargetPlatform(plan.platform);
    setAspectRatio(plan.aspect_ratio);
    setSpeed(plan.speed);
    setRemoveSilence(plan.remove_silence);
    setAntiJumpCut(plan.anti_jump_cut);
    setOverlayStyle(plan.overlay_style);
    setHeadline(plan.headline);
    setCaption(plan.caption);
    setTitle(`${(videoTitle || currentVideo?.title || "视频").slice(0, 14)} - ${plan.name}`);
    setSegments(plan.segments.map((s) => ({ ...s, enabled: s.enabled ?? true })));
    setPreviewingCut(false);
  }

  function applyRecipe(recipe: RecipeItem, durOverride?: number, videoTitle?: string) {
    const dur = durOverride || duration;
    setActivePlanId("");
    setTargetPlatform(recipe.platform);
    setAspectRatio(recipe.aspect_ratio);
    setSpeed(recipe.speed);
    setRemoveSilence(recipe.remove_silence);
    setOverlayStyle(recipe.platform === "douyin" ? "douyin_neon" : "xhs_editorial");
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
    setSegments([...segments, { start, end, label: `新增片段 ${segments.length + 1}`, enabled: true }]);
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
      if (created.length > 0) setActiveJob(created[0]);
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

  const aspectFrameClass =
    aspectRatio === "9:16"
      ? "aspect-[9/16] max-h-[380px]"
      : aspectRatio === "3:4"
      ? "aspect-[3/4] max-h-[380px]"
      : aspectRatio === "16:9"
      ? "aspect-video w-full max-h-[320px]"
      : "max-h-[360px] w-full";

  return (
    <div className="space-y-5">
      {/* Mode switcher: AI Director / Multi-Clip Visual Studio / Single-Video Timeline */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/70 p-2">
        <button
          type="button"
          onClick={() => setMode("ai")}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            mode === "ai"
              ? "bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-lg shadow-indigo-500/25"
              : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          }`}
        >
          <Sparkles className="h-4 w-4" />
          AI 智能剪辑（一句话导演）
        </button>
        <button
          type="button"
          onClick={() => setMode("multi")}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            mode === "multi"
              ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/20"
              : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          }`}
        >
          <Layers className="h-4 w-4" />
          多片段可视化混剪工坊
        </button>
        <button
          type="button"
          onClick={() => setMode("single")}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            mode === "single"
              ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/20"
              : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          }`}
        >
          <Scissors className="h-4 w-4" />
          单视频智能时间轴精剪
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
        <>
      {/* Top: Video Selector & Smart AI Plan Cards (OpusClip-style zero-friction start) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-slate-400">源视频素材</span>
            <select
              value={currentVideo?.id || ""}
              onChange={(e) => setVideoId(e.target.value)}
              className="max-w-md rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white"
            >
              {playableVideos.map((v) => (
                <option key={v.id} value={v.id}>
                  [{v.platform === "douyin" ? "抖音" : "小红书"}] {v.title} ({v.duration.toFixed(1)}s)
                </option>
              ))}
            </select>
            {smartData && (
              <div className="flex items-center gap-2 text-xs">
                <span className="flex items-center gap-1 rounded-md bg-slate-950 px-2.5 py-1 text-cyan-300">
                  <Activity className="h-3.5 w-3.5" />
                  切点 {smartData.scene_cuts.length}
                </span>
                <span className="flex items-center gap-1 rounded-md bg-slate-950 px-2.5 py-1 text-amber-300">
                  <VolumeX className="h-3.5 w-3.5" />
                  气口 {smartData.silences.length}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">或套用配方：</span>
            <select
              onChange={(e) => {
                const r = recipes.find((x) => x.id === e.target.value);
                if (r) applyRecipe(r);
              }}
              defaultValue=""
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="" disabled>
                选择团队配方...
              </option>
              {recipes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.aspect_ratio} · {r.speed}x)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 3 AI Smart Plans */}
        <div className="mt-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-indigo-300">
            <Sparkles className="h-3.5 w-3.5" />
            AI 智能剪辑推荐方案（点击一键套用，无需手填起止时间）
          </div>
          {loadingPlans ? (
            <div className="flex items-center gap-2 py-4 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
              正在分析音视频节奏并生成爆款剪辑方案...
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {(smartData?.plans || []).map((plan) => (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => applySmartPlan(plan)}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    activePlanId === plan.id
                      ? "border-indigo-500 bg-indigo-500/15 shadow-lg shadow-indigo-500/10"
                      : "border-slate-800 bg-slate-950/70 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{plan.name}</span>
                    <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                      预测 {plan.predicted_score} 分
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-cyan-300">{plan.tagline}</div>
                  <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-400">
                    {plan.reason}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left/Center: WYSIWYG Preview + Visual Interactive Timeline */}
        <div className="space-y-4 lg:col-span-7">
          {/* WYSIWYG Preview Canvas */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <span className="font-semibold text-white">所见即所得预览</span>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-cyan-300">
                  {aspectRatio} · {speed.toFixed(2)}x
                </span>
                <span className="text-slate-400">
                  预计成片 <strong className="text-emerald-400">{estimatedDuration.toFixed(1)}s</strong>（保留{" "}
                  {enabledSegments.length}/{segments.length} 段）
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={togglePreviewCut}
                  className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    previewingCut
                      ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                      : "bg-indigo-600 text-white hover:bg-indigo-500"
                  }`}
                >
                  {previewingCut ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {previewingCut ? "停止试看" : "剪前试看效果"}
                </button>
                <button
                  type="button"
                  onClick={splitAtPlayhead}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300"
                >
                  <Scissors className="h-3.5 w-3.5" />
                  在 {currentTime.toFixed(1)}s 切一刀
                </button>
              </div>
            </div>

            {/* Aspect Ratio Canvas with Live Overlay Preview */}
            <div className="flex justify-center rounded-xl bg-black/90 p-3">
              <div className={`relative overflow-hidden rounded-lg bg-black ${aspectFrameClass}`}>
                {currentVideo?.video_url && (
                  <video
                    ref={videoRef}
                    src={currentVideo.video_url}
                    onTimeUpdate={handleVideoTimeUpdate}
                    onEnded={() => setPreviewingCut(false)}
                    controls
                    className="h-full w-full object-cover"
                  />
                )}

                {/* WYSIWYG Hook Headline Overlay */}
                {overlayStyle !== "none" && headline.trim() && (
                  <div className="pointer-events-none absolute inset-x-3 top-[7%] flex justify-center">
                    <div
                      className={`max-w-full rounded-xl px-3 py-1.5 text-center text-xs font-bold leading-snug shadow-lg sm:text-sm ${
                        overlayStyle === "douyin_neon"
                          ? "border-2 border-cyan-400 bg-slate-950/85 text-yellow-200"
                          : overlayStyle === "xhs_editorial"
                          ? "border border-rose-400 bg-amber-50/95 text-slate-900"
                          : "border border-amber-400/90 bg-black/80 text-white"
                      }`}
                    >
                      {headline}
                    </div>
                  </div>
                )}

                {/* WYSIWYG Bottom Caption Overlay */}
                {overlayStyle !== "none" && caption.trim() && (
                  <div className="pointer-events-none absolute inset-x-4 bottom-[12%] flex justify-center">
                    <div
                      className={`rounded-lg px-2.5 py-1 text-center text-[11px] font-medium ${
                        overlayStyle === "xhs_editorial"
                          ? "bg-white/90 text-slate-900"
                          : "bg-black/75 text-white"
                      }`}
                    >
                      {caption}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Interactive Visual Timeline Track */}
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>交互时间轴（点击任意位置定位播放头）</span>
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 rounded-full bg-indigo-500" /> 保留片段
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 rounded-full bg-amber-400/70" /> 静音气口
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="inline-block h-2 w-0.5 bg-cyan-400" /> 镜头切点
                  </span>
                </div>
              </div>

              <div
                onClick={handleTimelineClick}
                className="relative h-14 w-full cursor-pointer overflow-hidden rounded-xl border border-slate-800 bg-slate-950"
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
                    className="absolute inset-y-0 bg-amber-500/20 border-x border-amber-400/30"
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
                      className={`absolute top-2 bottom-2 flex items-center justify-center overflow-hidden rounded-lg border px-1.5 text-[10px] font-medium transition ${
                        active
                          ? "border-indigo-400/70 bg-indigo-600/45 text-white hover:bg-indigo-600/65"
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
                    className="pointer-events-none absolute inset-y-0 w-0.5 bg-cyan-400/70"
                  />
                ))}

                {/* Playhead */}
                <div
                  style={{ left: `${Math.min(100, (currentTime / duration) * 100)}%` }}
                  className="pointer-events-none absolute inset-y-0 w-0.5 bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.9)]"
                />
              </div>
            </div>
          </div>

          {/* Segment Cards (Descript-inspired Keep/Skip + Reorder + Fine-tune) */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-semibold text-white">片段编排列表（开关保留 / 调整顺序）</span>
              <button
                type="button"
                onClick={addSegment}
                className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-indigo-300 hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" />
                新增片段
              </button>
            </div>

            <div className="space-y-2">
              {segments.map((seg, idx) => {
                const active = seg.enabled !== false;
                return (
                  <div
                    key={idx}
                    className={`flex flex-wrap items-center gap-2 rounded-xl border p-2.5 transition ${
                      active
                        ? "border-slate-800 bg-slate-950/80"
                        : "border-slate-800/60 bg-slate-950/30 opacity-60"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => updateSegment(idx, { enabled: !active })}
                      title={active ? "点击跳过此段" : "点击恢复保留"}
                      className={`rounded-lg p-1.5 ${
                        active
                          ? "bg-indigo-500/20 text-indigo-300"
                          : "bg-slate-800 text-slate-500"
                      }`}
                    >
                      {active ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    </button>

                    <input
                      value={seg.label}
                      onChange={(e) => updateSegment(idx, { label: e.target.value })}
                      className="min-w-[110px] flex-1 rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-white"
                    />

                    <div className="flex items-center gap-1 text-xs">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max={duration}
                        value={seg.start}
                        onChange={(e) => updateSegment(idx, { start: Number(e.target.value) })}
                        className="w-16 rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-center text-cyan-300"
                      />
                      <span className="text-slate-600">-</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0.2"
                        max={duration}
                        value={seg.end}
                        onChange={(e) => updateSegment(idx, { end: Number(e.target.value) })}
                        className="w-16 rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-center text-cyan-300"
                      />
                      <span className="text-[11px] text-slate-500">s</span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => seekTo(seg.start)}
                        className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-cyan-300"
                        title="定位播放"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSegment(idx, -1)}
                        className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        title="上移"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSegment(idx, 1)}
                        className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                        title="下移"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSegment(idx)}
                        className="rounded-md p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                        title="删除"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Packaging, Polish, One-Click Export & Output Preview */}
        <div className="space-y-4 lg:col-span-5">
          {/* Packaging & Polish */}
          <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Type className="h-4 w-4 text-amber-400" />
              网感包装（花字标题条 + 底部字幕）
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {[
                { id: "douyin_neon", label: "抖音霓虹" },
                { id: "xhs_editorial", label: "小红书杂志" },
                { id: "minimal_gold", label: "极简黑金" },
                { id: "none", label: "无花字" },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setOverlayStyle(st.id as OverlayStyleType)}
                  className={`rounded-lg border py-1.5 text-xs font-medium transition ${
                    overlayStyle === st.id
                      ? "border-indigo-500 bg-indigo-500/20 text-indigo-300"
                      : "border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            {overlayStyle !== "none" && (
              <div className="space-y-2.5">
                <input
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="顶部钩子大字标题（如：3秒看懂！效率翻倍技巧）"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
                <input
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="底部引导金句/字幕条（可选）"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
              </div>
            )}

            <div className="border-t border-slate-800 pt-3">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Wand2 className="h-3.5 w-3.5 text-indigo-400" />
                画幅、节奏与防跳切优化
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {(["9:16", "3:4", "16:9", "original"] as AspectRatioType[]).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => setAspectRatio(ar)}
                    className={`rounded-lg border py-1.5 text-xs font-medium transition ${
                      aspectRatio === ar
                        ? "border-cyan-500 bg-cyan-500/15 text-cyan-300"
                        : "border-slate-800 bg-slate-950 text-slate-400"
                    }`}
                  >
                    {ar === "original" ? "原比例" : ar}
                  </button>
                ))}
              </div>

              <div className="mt-3">
                <div className="flex justify-between text-xs text-slate-400">
                  <span>全局节奏倍速</span>
                  <span className="font-semibold text-indigo-300">{speed.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min="0.75"
                  max="1.5"
                  step="0.05"
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="mt-1.5 w-full accent-indigo-500"
                />
              </div>

              <div className="mt-3 space-y-2 text-xs text-slate-300">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={removeSilence}
                    onChange={(e) => setRemoveSilence(e.target.checked)}
                    className="accent-indigo-500"
                  />
                  智能切除静音气口（自动跳过低音量停顿）
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={antiJumpCut}
                    onChange={(e) => setAntiJumpCut(e.target.checked)}
                    className="accent-indigo-500"
                  />
                  防「跳切鬼畜」交替推镜（奇数段 1.06x 微缩放 + 音频平滑淡入淡出）
                </label>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={rendering || dualRendering || !currentVideo}
                onClick={handleRender}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 hover:from-indigo-500 hover:to-cyan-500 disabled:opacity-60"
              >
                {rendering ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    正在渲染成片 MP4...
                  </>
                ) : (
                  <>
                    <Scissors className="h-4 w-4" />
                    一键渲染导出当前成片
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={rendering || dualRendering || !currentVideo}
                onClick={handleDualExport}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-60"
              >
                {dualRendering ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    正在并行生成抖音 9:16 + 小红书 3:4 双版本...
                  </>
                ) : (
                  <>
                    <Layers className="h-3.5 w-3.5" />
                    一键双平台同时出片（抖音 9:16 + 小红书 3:4）
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Exported Result Player & History */}
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <span className="text-sm font-semibold text-white">成片结果（{jobs.length}）</span>
              <div className="flex items-center gap-1.5">
                {window.clipPulseDesktop?.isDesktop && activeJob?.output_url && (
                  <button
                    type="button"
                    onClick={() => {
                      const fname = activeJob.output_url.split("/").pop() || "";
                      window.clipPulseDesktop?.revealExportFile(fname);
                    }}
                    className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-indigo-500/50 hover:text-indigo-300"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    打开所在目录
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

            {activeJob?.output_url ? (
              <div className="border-b border-slate-800">
                <video
                  key={activeJob.id}
                  src={activeJob.output_url}
                  controls
                  className="max-h-[260px] w-full bg-black object-contain"
                />
                <div className="flex items-center justify-between px-4 py-2.5 text-xs text-slate-400">
                  <span className="flex items-center gap-1.5 truncate text-white">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    {activeJob.title}
                  </span>
                  <span className="shrink-0">
                    {activeJob.aspect_ratio} · {activeJob.output_duration.toFixed(1)}s
                  </span>
                </div>
              </div>
            ) : (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                点击上方按钮即可生成带中文花字与防跳切优化的真实 MP4 成片。
              </div>
            )}

            {jobs.length > 0 && (
              <div className="max-h-48 space-y-1.5 overflow-y-auto p-3">
                {jobs.map((job) => (
                  <div
                    key={job.id}
                    onClick={() => setActiveJob(job)}
                    className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
                      activeJob?.id === job.id
                        ? "border-indigo-500/60 bg-indigo-500/10"
                        : "border-slate-800 bg-slate-950/50 hover:border-slate-700"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-200">{job.title}</div>
                      <div className="text-[11px] text-slate-500">
                        {job.target_platform === "douyin" ? "抖音" : "小红书"} · {job.aspect_ratio} ·{" "}
                        {job.output_duration.toFixed(1)}s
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
        </>
      )}
    </div>
  );
}
