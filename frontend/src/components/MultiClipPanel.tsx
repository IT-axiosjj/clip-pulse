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
  Type,
  Shuffle,
  Sliders,
} from "lucide-react";
import { api } from "../api";
import type {
  AspectRatioType,
  BgmPresetType,
  EditJobItem,
  HotTrendItem,
  OverlayStyleType,
  PlatformType,
  RecipeItem,
  TransitionType,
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

type ResourceTab = "clips" | "transitions" | "titles" | "music";

const TRANSITION_CATALOG: Array<{
  id: TransitionType;
  name: string;
  tag: string;
  gradient: string;
}> = [
  { id: "fade", name: "柔和叠化", tag: "通用高级", gradient: "from-indigo-500 to-cyan-500" },
  { id: "fadewhite", name: "闪白卡点", tag: "抖音爆款", gradient: "from-amber-400 to-white" },
  { id: "fadeblack", name: "闪黑电影", tag: "大片转场", gradient: "from-slate-800 to-slate-500" },
  { id: "wipeleft", name: "左滑切镜", tag: "干货对比", gradient: "from-cyan-500 to-blue-600" },
  { id: "slideup", name: "上滑推入", tag: "竖屏流畅", gradient: "from-emerald-400 to-teal-600" },
  { id: "circleopen", name: "圆形聚焦", tag: "吸睛开场", gradient: "from-fuchsia-500 to-pink-500" },
  { id: "dissolve", name: "颗粒溶解", tag: "复古氛围", gradient: "from-violet-500 to-indigo-600" },
  { id: "zoomin", name: "变焦推进", tag: "强冲击感", gradient: "from-rose-500 to-orange-500" },
  { id: "none", name: "无转场硬切", tag: "极速快切", gradient: "from-slate-600 to-slate-700" },
];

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
    previewClass: "overlay-douyin-neon border-2 border-cyan-400 bg-slate-950/90 text-yellow-200",
  },
  {
    id: "xhs_editorial",
    name: "小红书杂志",
    desc: "暖白圆角 + 玫红质感",
    previewClass: "overlay-xhs-editorial border border-rose-400 bg-amber-50 text-slate-900",
  },
  {
    id: "variety_pop",
    name: "综艺爆款",
    desc: "明黄底色 + 粗红描边",
    previewClass: "overlay-variety-pop border-2 border-rose-600 bg-yellow-400 text-slate-950 font-black",
  },
  {
    id: "cyber_glitch",
    name: "赛博紫电",
    desc: "深紫玻璃 + 霓虹青字",
    previewClass: "overlay-cyber-glitch border-2 border-purple-400 bg-purple-950/90 text-cyan-300",
  },
  {
    id: "minimal_gold",
    name: "极简黑金",
    desc: "暗黑磨砂 + 鎏金细边",
    previewClass: "overlay-minimal-gold border border-amber-400 bg-neutral-950/90 text-white",
  },
  {
    id: "cinema_sub",
    name: "电影感底条",
    desc: "通栏半透 + 极简白字",
    previewClass: "overlay-cinema-sub bg-black/75 text-white border-y border-white/20 rounded-none",
  },
  {
    id: "none",
    name: "纯净无花字",
    desc: "保留原始画面不叠字",
    previewClass: "border border-dashed border-slate-600 bg-transparent text-slate-400",
  },
];

const BGM_CATALOG: Array<{
  id: BgmPresetType;
  name: string;
  bpm: string;
  mood: string;
  accent: string;
}> = [
  { id: "upbeat_pop", name: "轻快卡点 Pop", bpm: "122 BPM", mood: "抖音种草 / 快切", accent: "text-cyan-400" },
  { id: "chill_lofi", name: "舒缓 Lo-Fi", bpm: "85 BPM", mood: "小红书 / Vlog", accent: "text-rose-400" },
  { id: "tech_pulse", name: "科技脉冲节拍", bpm: "128 BPM", mood: "数码 / AI 干货", accent: "text-indigo-400" },
  { id: "cinematic_epic", name: "史诗电影氛围", bpm: "92 BPM", mood: "风景 / 情绪大片", accent: "text-amber-400" },
  { id: "funky_groove", name: "律动 Funk", bpm: "116 BPM", mood: "探店 / 穿搭变装", accent: "text-fuchsia-400" },
  { id: "warm_acoustic", name: "温暖治愈原声", bpm: "96 BPM", mood: "美食 / 居家日常", accent: "text-emerald-400" },
  { id: "none", name: "不加背景音乐", bpm: "原声", mood: "仅保留视频原音", accent: "text-slate-400" },
];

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
  const [resourceTab, setResourceTab] = useState<ResourceTab>("clips");
  const [stageMode, setStageMode] = useState<"live" | "output">("live");
  const [selectedClipIdx, setSelectedClipIdx] = useState<number>(0);

  const [clips, setClips] = useState<ClipQueueItem[]>([]);
  const [title, setTitle] = useState("多片段爆款自动混剪");
  const [targetPlatform, setTargetPlatform] = useState<PlatformType>("douyin");
  const [aspectRatio, setAspectRatio] = useState<AspectRatioType>("9:16");
  const [speed, setSpeed] = useState(1.15);
  const [maxSecPerClip, setMaxSecPerClip] = useState(4.0);
  const [removeSilence, setRemoveSilence] = useState(true);
  const [antiJumpCut, setAntiJumpCut] = useState(true);
  const [transition, setTransition] = useState<TransitionType>("fade");
  const [bgmPreset, setBgmPreset] = useState<BgmPresetType>("upbeat_pop");
  const [bgmFile, setBgmFile] = useState<File | null>(null);
  const [bgmMode, setBgmMode] = useState<"duck" | "music_only">("duck");
  const [overlayStyle, setOverlayStyle] = useState<OverlayStyleType>("douyin_neon");
  const [headline, setHeadline] = useState("3秒看懂！高能混剪精华");
  const [caption, setCaption] = useState("点赞收藏 · 完整内容不错过");

  const [transitionAnimKey, setTransitionAnimKey] = useState(0);
  const [playingBgmId, setPlayingBgmId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [rendering, setRendering] = useState(false);
  const [clearingFailed, setClearingFailed] = useState(false);
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const failedCount = jobs.filter((j) => j.status === "failed").length;
  const activeClip = clips[selectedClipIdx] || clips[0] || null;

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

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
    setStageMode("live");
    setError("");
  }

  function moveClip(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= clips.length) return;
    const copy = [...clips];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setClips(copy);
    setSelectedClipIdx(target);
  }

  function removeClip(idx: number) {
    setClips((prev) => {
      const target = prev[idx];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== idx);
    });
    setSelectedClipIdx(0);
  }

  function updateClipMaxSec(idx: number, val: number) {
    setClips((prev) => prev.map((c, i) => (i === idx ? { ...c, maxSec: val } : c)));
  }

  function selectTransition(t: TransitionType) {
    setTransition(t);
    setStageMode("live");
    setTransitionAnimKey((k) => k + 1);
  }

  function toggleBgmPlay(id: BgmPresetType | "custom") {
    if (playingBgmId === id) {
      audioRef.current?.pause();
      setPlayingBgmId(null);
      return;
    }
    let src = "";
    if (id === "custom" && bgmFile) {
      src = URL.createObjectURL(bgmFile);
    } else if (id !== "none" && id !== "custom") {
      src = `/api/edit/bgm/${id}`;
    } else {
      return;
    }
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.onended = () => setPlayingBgmId(null);
    }
    audioRef.current.src = src;
    audioRef.current
      .play()
      .then(() => setPlayingBgmId(id))
      .catch(() => setPlayingBgmId(null));
  }

  async function handleRender() {
    if (clips.length === 0) {
      setError("请先在左侧「素材」栏拖入至少 1 个视频片段");
      setResourceTab("clips");
      return;
    }
    setRendering(true);
    setError("");
    try {
      const fd = new FormData();
      for (const c of clips) fd.append("files", c.file);
      if (bgmFile) fd.append("bgm_file", bgmFile);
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
      setStageMode("output");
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

  const stageAspectClass =
    aspectRatio === "9:16"
      ? "aspect-[9/16] h-full max-h-[calc(100vh-280px)] min-h-[340px]"
      : aspectRatio === "3:4"
      ? "aspect-[3/4] h-full max-h-[calc(100vh-280px)] min-h-[340px]"
      : aspectRatio === "16:9"
      ? "aspect-video w-full max-w-[540px]"
      : "aspect-[9/16] h-full max-h-[calc(100vh-280px)] min-h-[340px]";

  const currentOverlayObj =
    OVERLAY_CATALOG.find((o) => o.id === overlayStyle) || OVERLAY_CATALOG[0];

  const stageAnimClass =
    transitionAnimKey > 0 && transition !== "none" && transition !== "fadewhite" && transition !== "fadeblack"
      ? `anim-tr-${transition}`
      : "";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {initialTrend && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-5 py-3 text-xs">
          <div className="flex items-center gap-2 text-emerald-200">
            <Flame className="h-4 w-4 text-amber-400" />
            <span>
              已套用{initialTrend.platform === "douyin" ? "抖音" : "小红书"}热点灵感：
              <strong className="ml-1 text-white">「{initialTrend.title}」</strong>
              （已自动配置对应画幅、花字、转场与音乐）
            </span>
          </div>
          {onClearTrend && (
            <button type="button" onClick={onClearTrend} className="rounded p-1 hover:bg-emerald-500/20">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Unified 2-Column Layout: Left Preview Stage (5/12) + Right Combined Tool Card (7/12) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 xl:grid-cols-12">
        {/* LEFT (5/12): Live Preview & Exported Video Stage */}
        <div className="flex min-h-[460px] flex-col rounded-2xl border border-slate-800 bg-slate-900 p-5 xl:col-span-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 rounded-xl bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => setStageMode("live")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  stageMode === "live" ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                实时预览
              </button>
              <button
                type="button"
                onClick={() => setStageMode("output")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  stageMode === "output" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                成片 {activeJob ? "●" : ""}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {(["9:16", "3:4", "16:9"] as AspectRatioType[]).map((ar) => (
                <button
                  key={ar}
                  type="button"
                  onClick={() => {
                    setAspectRatio(ar);
                    if (ar === "9:16") setTargetPlatform("douyin");
                    if (ar === "3:4") setTargetPlatform("xiaohongshu");
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    aspectRatio === ar
                      ? "border-cyan-500 bg-cyan-500/15 text-cyan-300"
                      : "border-slate-700 bg-slate-950 text-slate-400"
                  }`}
                >
                  {ar}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-1 items-center justify-center rounded-2xl bg-slate-950/60 p-4">
            {stageMode === "output" && activeJob?.output_url ? (
              <video
                key={activeJob.id}
                src={activeJob.output_url}
                controls
                playsInline
                className="max-h-[calc(100vh-280px)] w-full rounded-xl bg-black object-contain"
              />
            ) : (
              <div
                key={transitionAnimKey}
                className={`studio-canvas-dark relative flex items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-950 shadow-2xl ${stageAspectClass} ${stageAnimClass}`}
              >
                {activeClip ? (
                  <video
                    key={activeClip.previewUrl}
                    src={activeClip.previewUrl}
                    controls
                    playsInline
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="px-6 text-center">
                    <Sparkles className="mx-auto mb-2.5 h-9 w-9 text-indigo-400/80" />
                    <div className="text-sm font-semibold text-white">实时预览</div>
                  </div>
                )}

                {transitionAnimKey > 0 && transition === "fadewhite" && (
                  <div className="anim-flash-white pointer-events-none absolute inset-0 bg-white opacity-0" />
                )}
                {transitionAnimKey > 0 && transition === "fadeblack" && (
                  <div className="anim-flash-black pointer-events-none absolute inset-0 bg-black opacity-0" />
                )}

                {overlayStyle !== "none" && headline.trim() && (
                  <div className="pointer-events-none absolute inset-x-3 top-[8%] flex justify-center">
                    <div
                      className={`max-w-full rounded-xl px-3.5 py-2 text-center text-sm font-bold leading-snug shadow-xl ${currentOverlayObj.previewClass}`}
                    >
                      {headline}
                    </div>
                  </div>
                )}

                {overlayStyle !== "none" && caption.trim() && (
                  <div className="pointer-events-none absolute inset-x-4 bottom-[12%] flex justify-center">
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

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-lg bg-slate-950 px-2.5 py-1 text-cyan-300">
                {TRANSITION_CATALOG.find((x) => x.id === transition)?.name}
              </span>
              <span className="rounded-lg bg-slate-950 px-2.5 py-1 text-indigo-300">
                {currentOverlayObj.name}
              </span>
              <span className="rounded-lg bg-slate-950 px-2.5 py-1 text-emerald-300">
                {bgmFile ? bgmFile.name.slice(0, 10) : BGM_CATALOG.find((x) => x.id === bgmPreset)?.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setStageMode("live");
                setTransitionAnimKey((k) => k + 1);
              }}
              className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:border-indigo-400"
            >
              演示转场
            </button>
          </div>
        </div>

        {/* RIGHT (7/12): Single Combined Tool Card containing 2 Sub-Cards */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 lg:grid-cols-12 xl:col-span-7">
          {/* Sub-Card 1 (7/12): Visual Resource & Effects Library */}
          <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-950/50 lg:col-span-7">
          {/* Resource Category Tabs */}
          <div className="grid grid-cols-4 border-b border-slate-800 bg-slate-950/60 p-1.5">
            {[
              { id: "clips", label: `素材(${clips.length})`, icon: <Film className="h-4 w-4" /> },
              { id: "transitions", label: "转场(8)", icon: <Shuffle className="h-4 w-4" /> },
              { id: "titles", label: "花字(6)", icon: <Type className="h-4 w-4" /> },
              { id: "music", label: "音乐(6)", icon: <Music className="h-4 w-4" /> },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setResourceTab(t.id as ResourceTab)}
                className={`flex flex-col items-center gap-1 rounded-2xl py-2.5 text-[11px] font-semibold transition ${
                  resourceTab === t.id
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
            {/* TAB 1: CLIPS */}
            {resourceTab === "clips" && (
              <div className="space-y-4">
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
                      : "border-slate-700 bg-slate-950/50 hover:border-indigo-500/60"
                  }`}
                >
                  <Upload className="mx-auto mb-2 h-6 w-6 text-indigo-400" />
                  <div className="text-xs font-semibold text-white">拖入视频片段</div>
                  <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500">
                    <Upload className="h-3.5 w-3.5" />
                    选择文件
                    <input
                      type="file"
                      accept="video/*"
                      multiple
                      className="hidden"
                      onChange={(e) => addFiles(e.target.files)}
                    />
                  </label>
                </div>

                {clips.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    暂无片段。导入后点击任意片段可在中间大画布实时预览效果。
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {clips.map((c, idx) => (
                      <div
                        key={`${c.file.name}-${idx}`}
                        onClick={() => {
                          setSelectedClipIdx(idx);
                          setStageMode("live");
                        }}
                        className={`cursor-pointer rounded-2xl border p-3 transition ${
                          selectedClipIdx === idx
                            ? "border-indigo-500 bg-indigo-500/10"
                            : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white">
                              {idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-white">
                                {c.file.name}
                              </div>
                              <div className="text-[11px] text-slate-500">{formatSize(c.file.size)}</div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                moveClip(idx, -1);
                              }}
                              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                moveClip(idx, 1);
                              }}
                              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeClip(idx);
                              }}
                              className="rounded p-1 text-slate-500 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="mt-2.5 flex items-center justify-between border-t border-slate-800/70 pt-2 text-[11px] text-slate-400">
                          <span>本段截取时长</span>
                          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="number"
                              min="1"
                              max="30"
                              step="0.5"
                              value={c.maxSec}
                              onChange={(e) => updateClipMaxSec(idx, Number(e.target.value) || 3)}
                              className="w-16 rounded-lg border border-slate-700 bg-slate-900 px-2 py-0.5 text-center text-xs font-semibold text-cyan-300"
                            />
                            <span>秒</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: 8 VISUAL TRANSITION CARDS */}
            {resourceTab === "transitions" && (
              <div className="space-y-3">
                <div className="text-xs text-slate-400">
                  点击任意转场卡片，中间大画布会立即演示对应过渡动效：
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {TRANSITION_CATALOG.map((tr) => {
                    const active = transition === tr.id;
                    return (
                      <button
                        key={tr.id}
                        type="button"
                        onClick={() => selectTransition(tr.id)}
                        className={`group overflow-hidden rounded-2xl border p-2.5 text-left transition ${
                          active
                            ? "border-indigo-500 bg-indigo-500/15 ring-1 ring-indigo-500/40"
                            : "border-slate-800 bg-slate-950/70 hover:border-slate-600"
                        }`}
                      >
                        {/* Visual split-frame preview thumbnail */}
                        <div className="relative mb-2.5 flex h-16 w-full overflow-hidden rounded-xl bg-slate-900">
                          <div className={`w-1/2 bg-gradient-to-br ${tr.gradient} opacity-80`} />
                          <div className="w-1/2 bg-slate-800/90" />
                          <div className="absolute inset-0 flex items-center justify-center">
                            <span className="rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                              A → B
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-white">{tr.name}</span>
                          <span className="text-[10px] text-cyan-300">{tr.tag}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 3: 6 VISUAL OVERLAY TITLE CARDS */}
            {resourceTab === "titles" && (
              <div className="space-y-4">
                <div className="space-y-2.5">
                  <div>
                    <label className="mb-1 block text-xs text-slate-400">顶部钩子大字（画布实时预览）</label>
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
                    <label className="mb-1 block text-xs text-slate-400">底部金句 / 引导字幕</label>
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
                    return (
                      <button
                        key={ov.id}
                        type="button"
                        onClick={() => {
                          setOverlayStyle(ov.id);
                          setStageMode("live");
                        }}
                        className={`rounded-2xl border p-3 text-left transition ${
                          active
                            ? "border-indigo-500 bg-indigo-500/15 ring-1 ring-indigo-500/40"
                            : "border-slate-800 bg-slate-950/70 hover:border-slate-600"
                        }`}
                      >
                        <div className="mb-2 flex h-12 items-center justify-center rounded-xl bg-slate-900/90 px-2">
                          <span className={`truncate rounded-lg px-2.5 py-1 text-[11px] font-bold ${ov.previewClass}`}>
                            爆款花字示例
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

            {/* TAB 4: 6 VISUAL MUSIC CARDS WITH ONE-CLICK AUDITION */}
            {resourceTab === "music" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/80 p-2">
                  <button
                    type="button"
                    onClick={() => setBgmMode("duck")}
                    className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition ${
                      bgmMode === "duck" ? "bg-indigo-600 text-white" : "text-slate-400"
                    }`}
                  >
                    保留原声 + BGM铺底
                  </button>
                  <button
                    type="button"
                    onClick={() => setBgmMode("music_only")}
                    className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition ${
                      bgmMode === "music_only" ? "bg-indigo-600 text-white" : "text-slate-400"
                    }`}
                  >
                    纯音乐卡点 (静音原声)
                  </button>
                </div>

                <div className="space-y-2">
                  {BGM_CATALOG.map((m) => {
                    const active = !bgmFile && bgmPreset === m.id;
                    const playing = playingBgmId === m.id;
                    return (
                      <div
                        key={m.id}
                        onClick={() => {
                          setBgmFile(null);
                          setBgmPreset(m.id);
                        }}
                        className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3 transition ${
                          active
                            ? "border-indigo-500 bg-indigo-500/15"
                            : "border-slate-800 bg-slate-950/70 hover:border-slate-600"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-white">{m.name}</span>
                            <span className={`text-[10px] font-mono ${m.accent}`}>{m.bpm}</span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400">{m.mood}</div>
                        </div>

                        {m.id !== "none" && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleBgmPlay(m.id);
                            }}
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition ${
                              playing
                                ? "bg-amber-500 text-slate-950"
                                : "bg-slate-800 text-cyan-300 hover:bg-indigo-600 hover:text-white"
                            }`}
                          >
                            {playing ? (
                              <Square className="h-3.5 w-3.5 fill-current" />
                            ) : (
                              <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/60 p-3.5 text-center">
                  <label className="flex cursor-pointer items-center justify-center gap-2 text-xs font-medium text-indigo-300 hover:text-indigo-200">
                    <Upload className="h-4 w-4" />
                    {bgmFile ? `已选自定义音乐：${bgmFile.name}` : "上传本地 MP3 / WAV / M4A 音乐"}
                    <input
                      type="file"
                      accept="audio/*,.mp3,.wav,.m4a"
                      className="hidden"
                      onChange={(e) => {
                        audioRef.current?.pause();
                        setPlayingBgmId(null);
                        setBgmFile(e.target.files?.[0] || null);
                      }}
                    />
                  </label>
                  {bgmFile && (
                    <div className="mt-2 flex justify-center gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => toggleBgmPlay("custom")}
                        className="text-cyan-300 hover:underline"
                      >
                        {playingBgmId === "custom" ? "停止试听" : "试听自定义音乐"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBgmFile(null)}
                        className="text-rose-400 hover:underline"
                      >
                        移除
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

          {/* Sub-Card 2 (5/12): Export Settings & History */}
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
                <div className="mb-1 flex justify-between text-xs text-slate-400">
                  <span>倍速</span>
                  <strong className="text-indigo-300">{speed.toFixed(2)}x</strong>
                </div>
                <input
                  type="range"
                  min="0.8"
                  max="1.5"
                  step="0.05"
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="w-full accent-indigo-500"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs text-slate-400">
                  <span>每段时长</span>
                  <strong className="text-cyan-300">{maxSecPerClip}s</strong>
                </div>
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
                  className="w-full accent-indigo-500"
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
                  跳过片头静音
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={antiJumpCut}
                    onChange={(e) => setAntiJumpCut(e.target.checked)}
                    className="accent-indigo-500"
                  />
                  防跳切推镜
                </label>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {error}
                </div>
              )}

              <button
                type="button"
                disabled={rendering || clips.length === 0}
                onClick={handleRender}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 hover:brightness-110 disabled:opacity-50"
              >
                {rendering ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    导出中...
                  </>
                ) : (
                  <>
                    <Scissors className="h-4 w-4" />
                    导出成片 ({clips.length})
                  </>
                )}
              </button>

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
                        onSelectJob(job);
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
      </div>
    </div>
  );
}
