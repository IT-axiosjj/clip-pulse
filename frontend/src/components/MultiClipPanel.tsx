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
  Pause,
  Type,
  Shuffle,
  Sliders,
  Video,
} from "lucide-react";
import { api } from "../api";
import {
  AUDIO_FILE_ACCEPT,
  SUPPORTED_AUDIO_SUMMARY,
  isSupportedAudioFile,
} from "../audioFormats";
import type {
  AspectRatioType,
  BgmPresetType,
  CameraMotionType,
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

type ResourceTab = "clips" | "motion" | "transitions" | "titles" | "music";

const CAMERA_MOTION_CATALOG: Array<{
  id: CameraMotionType;
  name: string;
  tag: string;
}> = [
  { id: "auto_cinematic", name: "电影自动", tag: "智能轮换" },
  { id: "push_in", name: "推镜头", tag: "缓慢推进" },
  { id: "pull_out", name: "拉镜头", tag: "全景拉远" },
  { id: "pan_right", name: "右横移", tag: "平滑右扫" },
  { id: "pan_left", name: "左横移", tag: "平滑左扫" },
  { id: "tilt_up", name: "仰拍升降", tag: "自下而上" },
  { id: "tilt_down", name: "俯拍升降", tag: "自上而下" },
  { id: "handheld", name: "手持质感", tag: "微晃真实" },
  { id: "focus_pull", name: "移焦合焦", tag: "虚实切换" },
  { id: "crash_zoom", name: "冲击变焦", tag: "卡点爆冲" },
  { id: "static", name: "固定镜头", tag: "原画静止" },
];

function renderCameraMotionDiagram(id: CameraMotionType, active: boolean) {
  const accent = active ? "text-indigo-500" : "text-slate-400";
  const box = active ? "border-indigo-500 bg-indigo-500/15" : "border-slate-400/70 bg-slate-400/10";
  const outer = active ? "border-indigo-400/50" : "border-slate-400/35";

  switch (id) {
    case "auto_cinematic":
      return (
        <div className="flex items-center gap-1.5">
          <Sparkles className={`h-4 w-4 ${accent}`} />
          <span className={`text-[11px] font-bold tracking-wider ${accent}`}>AUTO</span>
        </div>
      );
    case "push_in":
      return (
        <div className={`relative flex h-9 w-14 items-center justify-center rounded-md border border-dashed ${outer}`}>
          <div className={`flex h-5 w-8 items-center justify-center rounded border-2 ${box}`}>
            <span className={`text-[9px] font-bold ${accent}`}>+</span>
          </div>
        </div>
      );
    case "pull_out":
      return (
        <div className={`relative flex h-9 w-14 items-center justify-center rounded-md border-2 ${box}`}>
          <div className={`flex h-4 w-7 items-center justify-center rounded border border-dashed ${outer}`}>
            <span className={`text-[9px] font-bold ${accent}`}>-</span>
          </div>
        </div>
      );
    case "pan_right":
      return (
        <div className="flex items-center gap-1">
          <div className={`h-7 w-9 rounded border ${outer}`} />
          <span className={`text-sm font-bold ${accent}`}>→</span>
        </div>
      );
    case "pan_left":
      return (
        <div className="flex items-center gap-1">
          <span className={`text-sm font-bold ${accent}`}>←</span>
          <div className={`h-7 w-9 rounded border ${outer}`} />
        </div>
      );
    case "tilt_up":
      return (
        <div className="flex flex-col items-center leading-none">
          <span className={`text-xs font-bold ${accent}`}>↑</span>
          <div className={`mt-0.5 h-5 w-10 rounded border ${box}`} />
        </div>
      );
    case "tilt_down":
      return (
        <div className="flex flex-col items-center leading-none">
          <div className={`mb-0.5 h-5 w-10 rounded border ${box}`} />
          <span className={`text-xs font-bold ${accent}`}>↓</span>
        </div>
      );
    case "handheld":
      return (
        <div className={`flex h-7 w-12 -rotate-3 items-center justify-center rounded border-2 ${box}`}>
          <span className={`text-[10px] font-bold ${accent}`}>≈</span>
        </div>
      );
    case "focus_pull":
      return (
        <div className="flex items-center gap-2">
          <div className="h-5 w-5 rounded-full bg-slate-400/35 blur-[2px]" />
          <div className={`h-6 w-6 rounded-full border-2 ${box}`} />
        </div>
      );
    case "crash_zoom":
      return (
        <div className={`flex h-9 w-14 items-center justify-center rounded-md border ${outer}`}>
          <div className={`flex h-6 w-9 items-center justify-center rounded border-2 ${box}`}>
            <span className={`text-[10px] font-black ${accent}`}>⚡</span>
          </div>
        </div>
      );
    default:
      return (
        <div className={`flex h-8 w-12 items-center justify-center rounded-md border ${outer}`}>
          <div className={`h-2 w-2 rounded-full ${active ? "bg-indigo-500" : "bg-slate-400"}`} />
        </div>
      );
  }
}

const TRANSITION_CATALOG: Array<{
  id: TransitionType;
  name: string;
  tag: string;
}> = [
  { id: "fade", name: "柔和叠化", tag: "通用高级" },
  { id: "fadewhite", name: "闪白卡点", tag: "抖音爆款" },
  { id: "fadeblack", name: "闪黑电影", tag: "大片转场" },
  { id: "wipeleft", name: "左滑切镜", tag: "干货对比" },
  { id: "slideup", name: "上滑推入", tag: "竖屏流畅" },
  { id: "circleopen", name: "圆形聚焦", tag: "吸睛开场" },
  { id: "dissolve", name: "颗粒溶解", tag: "复古氛围" },
  { id: "zoomin", name: "变焦推进", tag: "强冲击感" },
  { id: "none", name: "无转场硬切", tag: "极速快切" },
];

function renderTransitionDiagram(id: TransitionType, active: boolean) {
  const accent = active ? "text-indigo-500" : "text-slate-400";
  const barA = active ? "bg-indigo-500/25 border-indigo-400/50" : "bg-slate-400/20 border-slate-400/35";
  const barB = active ? "bg-indigo-500/12 border-indigo-400/30" : "bg-slate-400/10 border-slate-400/20";

  switch (id) {
    case "fade":
      return (
        <div className="relative flex h-full w-full items-center justify-center">
          <div className={`h-8 w-10 -mr-3 rounded-md border ${barA}`} />
          <div className={`h-8 w-10 -ml-3 rounded-md border backdrop-blur-[1px] ${barB}`} />
        </div>
      );
    case "fadewhite":
      return (
        <div className="relative flex h-full w-full items-center justify-center gap-1">
          <div className={`h-8 w-8 rounded-md border ${barA}`} />
          <div className="h-9 w-2.5 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.9)] ring-1 ring-slate-300/60" />
          <div className={`h-8 w-8 rounded-md border ${barB}`} />
        </div>
      );
    case "fadeblack":
      return (
        <div className="relative flex h-full w-full items-center justify-center gap-1">
          <div className={`h-8 w-8 rounded-md border ${barA}`} />
          <div className="transition-thumb-black-bar h-9 w-2.5 rounded-full ring-1 ring-slate-500/40" />
          <div className={`h-8 w-8 rounded-md border ${barB}`} />
        </div>
      );
    case "wipeleft":
      return (
        <div className="relative flex h-full w-full items-center justify-center">
          <div className={`flex h-8 w-20 overflow-hidden rounded-md border ${barB}`}>
            <div className={`w-1/2 border-r-2 border-indigo-500/80 ${active ? "bg-indigo-500/20" : "bg-slate-400/20"}`} />
            <div className="flex w-1/2 items-center justify-center">
              <span className={`text-[11px] font-bold ${accent}`}>←</span>
            </div>
          </div>
        </div>
      );
    case "slideup":
      return (
        <div className="relative flex h-full w-full items-center justify-center">
          <div className={`flex h-9 w-14 flex-col overflow-hidden rounded-md border ${barB}`}>
            <div className={`h-1/2 border-b-2 border-indigo-500/80 ${active ? "bg-indigo-500/20" : "bg-slate-400/20"}`} />
            <div className="flex h-1/2 items-center justify-center">
              <span className={`text-[10px] font-bold ${accent}`}>↑</span>
            </div>
          </div>
        </div>
      );
    case "circleopen":
      return (
        <div className="relative flex h-full w-full items-center justify-center">
          <div className={`flex h-9 w-9 items-center justify-center rounded-full border border-dashed ${active ? "border-indigo-400/70" : "border-slate-400/50"}`}>
            <div className={`h-5 w-5 rounded-full border-2 ${active ? "border-indigo-500 bg-indigo-500/20" : "border-slate-400 bg-slate-400/15"}`} />
          </div>
        </div>
      );
    case "dissolve":
      return (
        <div className="grid grid-cols-5 gap-1">
          {[1, 1, 0.6, 0.35, 0.15, 1, 0.7, 0.45, 0.25, 0.1, 0.85, 0.55, 0.3, 0.15, 0.1].map((op, i) => (
            <span
              key={i}
              style={{ opacity: op }}
              className={`h-1.5 w-1.5 rounded-[2px] ${active ? "bg-indigo-500" : "bg-slate-400"}`}
            />
          ))}
        </div>
      );
    case "zoomin":
      return (
        <div className="relative flex h-full w-full items-center justify-center">
          <div className={`flex h-9 w-14 items-center justify-center rounded-md border ${barB}`}>
            <div className={`h-5 w-8 rounded border-2 ${active ? "border-indigo-500 bg-indigo-500/15" : "border-slate-400 bg-slate-400/15"}`} />
          </div>
        </div>
      );
    default:
      return (
        <div className="relative flex h-full w-full items-center justify-center gap-1.5">
          <div className={`h-8 w-8 rounded-md border ${barA}`} />
          <div className={`h-9 w-0.5 rounded-full ${active ? "bg-indigo-500" : "bg-slate-400/70"}`} />
          <div className={`h-8 w-8 rounded-md border ${barB}`} />
        </div>
      );
  }
}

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

const BGM_CATALOG: Array<{
  id: BgmPresetType;
  name: string;
  bpm: string;
  mood: string;
}> = [
  { id: "upbeat_pop", name: "轻快卡点 Pop", bpm: "122 BPM", mood: "抖音种草 / 快切" },
  { id: "chill_lofi", name: "舒缓 Lo-Fi", bpm: "85 BPM", mood: "小红书 / Vlog" },
  { id: "tech_pulse", name: "科技脉冲节拍", bpm: "128 BPM", mood: "数码 / AI 干货" },
  { id: "cinematic_epic", name: "史诗电影氛围", bpm: "92 BPM", mood: "风景 / 情绪大片" },
  { id: "funky_groove", name: "律动 Funk", bpm: "116 BPM", mood: "探店 / 穿搭变装" },
  { id: "warm_acoustic", name: "温暖治愈原声", bpm: "96 BPM", mood: "美食 / 居家日常" },
  { id: "none", name: "不加背景音乐", bpm: "原声", mood: "仅保留视频原音" },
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
  const [cameraMotion, setCameraMotion] = useState<CameraMotionType>("static");
  const [bgmPreset, setBgmPreset] = useState<BgmPresetType>("upbeat_pop");
  const [bgmFile, setBgmFile] = useState<File | null>(null);
  const [bgmMode, setBgmMode] = useState<"duck" | "music_only">("duck");
  const [overlayStyle, setOverlayStyle] = useState<OverlayStyleType>("none");
  const [headline, setHeadline] = useState("3秒看懂！高能混剪精华");
  const [caption, setCaption] = useState("点赞收藏 · 完整内容不错过");

  const [transitionDemo, setTransitionDemo] = useState<{
    type: TransitionType;
    runId: number;
  } | null>(null);
  const transitionTimerRef = useRef<number | null>(null);
  const [motionDemo, setMotionDemo] = useState<{
    type: CameraMotionType;
    runId: number;
  } | null>(null);
  const motionTimerRef = useRef<number | null>(null);
  const [playingBgmId, setPlayingBgmId] = useState<string | null>(null);
  const [bgmPreviewLoading, setBgmPreviewLoading] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const customBgmUrlRef = useRef<string | null>(null);
  const customBgmTranscodedRef = useRef(false);

  const [rendering, setRendering] = useState(false);
  const [clearingFailed, setClearingFailed] = useState(false);
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [bgmDragOver, setBgmDragOver] = useState(false);

  const failedCount = jobs.filter((j) => j.status === "failed").length;
  const activeClip = clips[selectedClipIdx] || clips[0] || null;

  function revokeCustomBgmUrl() {
    if (customBgmUrlRef.current) {
      URL.revokeObjectURL(customBgmUrlRef.current);
      customBgmUrlRef.current = null;
    }
    customBgmTranscodedRef.current = false;
  }

  function clearCustomBgm() {
    if (playingBgmId === "custom") {
      audioRef.current?.pause();
      setPlayingBgmId(null);
    }
    revokeCustomBgmUrl();
    setBgmFile(null);
  }

  function handleSelectCustomBgm(file: File | null) {
    audioRef.current?.pause();
    setPlayingBgmId(null);
    revokeCustomBgmUrl();
    if (!file) {
      setBgmFile(null);
      return;
    }
    if (!isSupportedAudioFile(file)) {
      setError(`不支持的音乐格式：${file.name}。支持 ${SUPPORTED_AUDIO_SUMMARY}`);
      return;
    }
    setError("");
    setBgmFile(file);
  }

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      if (customBgmUrlRef.current) {
        URL.revokeObjectURL(customBgmUrlRef.current);
        customBgmUrlRef.current = null;
      }
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
      if (motionTimerRef.current !== null) {
        window.clearTimeout(motionTimerRef.current);
      }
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

  function triggerTransitionDemo(t: TransitionType) {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
    }
    setStageMode("live");
    setTransitionDemo((prev) => ({ type: t, runId: (prev?.runId ?? 0) + 1 }));
    transitionTimerRef.current = window.setTimeout(() => {
      setTransitionDemo(null);
      transitionTimerRef.current = null;
    }, 1280);
  }

  function selectTransition(t: TransitionType) {
    setTransition(t);
    triggerTransitionDemo(t);
  }

  function triggerMotionDemo(m: CameraMotionType) {
    if (motionTimerRef.current !== null) {
      window.clearTimeout(motionTimerRef.current);
    }
    setStageMode("live");
    if (m === "static") {
      setMotionDemo(null);
      return;
    }
    setMotionDemo((prev) => ({ type: m, runId: (prev?.runId ?? 0) + 1 }));
    motionTimerRef.current = window.setTimeout(() => {
      setMotionDemo(null);
      motionTimerRef.current = null;
    }, 2300);
  }

  function selectCameraMotion(m: CameraMotionType) {
    setCameraMotion(m);
    triggerMotionDemo(m);
  }

  async function toggleBgmPlay(id: BgmPresetType | "custom") {
    if (playingBgmId === id) {
      audioRef.current?.pause();
      setPlayingBgmId(null);
      return;
    }
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.onended = () => setPlayingBgmId(null);
    }

    if (id === "custom" && bgmFile) {
      setError("");
      if (!customBgmUrlRef.current) {
        customBgmUrlRef.current = URL.createObjectURL(bgmFile);
      }
      audioRef.current.src = customBgmUrlRef.current;
      try {
        await audioRef.current.play();
        setPlayingBgmId(id);
        return;
      } catch {
        // Fallback: browser cannot natively decode formats such as WMA / AIFF / APE / AMR
        if (!customBgmTranscodedRef.current) {
          setBgmPreviewLoading(true);
          try {
            const blob = await api.previewCustomBgm(bgmFile);
            revokeCustomBgmUrl();
            customBgmUrlRef.current = URL.createObjectURL(blob);
            customBgmTranscodedRef.current = true;
            audioRef.current.src = customBgmUrlRef.current;
            await audioRef.current.play();
            setPlayingBgmId(id);
            return;
          } catch (err) {
            setPlayingBgmId(null);
            setError(
              err instanceof Error
                ? err.message
                : `无法试听该音乐文件（${bgmFile.name}），请确认文件未损坏`
            );
            return;
          } finally {
            setBgmPreviewLoading(false);
          }
        }
        setPlayingBgmId(null);
        return;
      }
    }

    if (id !== "none" && id !== "custom") {
      audioRef.current.src = `/api/edit/bgm/${id}`;
      audioRef.current
        .play()
        .then(() => setPlayingBgmId(id))
        .catch(() => setPlayingBgmId(null));
    }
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
      fd.append("camera_motion", cameraMotion);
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
                      ? "border-indigo-500/70 bg-indigo-500/12 text-indigo-300"
                      : "border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-600"
                  }`}
                >
                  {ar}
                </button>
              ))}
            </div>
          </div>

          <div className="studio-stage-backdrop flex flex-1 items-center justify-center rounded-2xl border border-slate-800/60 bg-slate-950/60 p-4">
            {stageMode === "output" ? (
              activeJob?.output_url ? (
                <video
                  key={activeJob.id}
                  src={activeJob.output_url}
                  controls
                  playsInline
                  className="max-h-[calc(100vh-280px)] w-full rounded-xl bg-black object-contain shadow-lg"
                />
              ) : (
                <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-700/80 bg-slate-900 text-slate-400">
                    <Film className="h-5 w-5" />
                  </div>
                  <div className="text-sm font-semibold text-white">暂无已导出成片</div>
                  <p className="mt-1.5 max-w-[240px] text-xs leading-relaxed text-slate-400">
                    在右侧导入视频片段并点击「导出成片」后，成品将自动在这里播放
                  </p>
                </div>
              )
            ) : (
              <div
                className={`studio-canvas-dark relative flex items-center justify-center overflow-hidden rounded-2xl border border-slate-800 shadow-xl ${stageAspectClass}`}
              >
                <div
                  key={motionDemo ? `cm-${motionDemo.runId}` : "cm-idle"}
                  className={`flex h-full w-full items-center justify-center ${
                    motionDemo ? `anim-cm-${motionDemo.type}` : ""
                  }`}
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
                      <Sparkles className="mx-auto mb-2.5 h-8 w-8 text-indigo-500/80" />
                      <div className="studio-canvas-title text-sm font-semibold text-white">实时预览</div>
                      <div className="studio-canvas-subtitle mt-1 text-[11px] text-slate-400">导入片段后自动呈现画面</div>
                    </div>
                  )}
                </div>

                {transitionDemo && (
                  <div
                    key={transitionDemo.runId}
                    className={`tr-demo-stage tr-type-${transitionDemo.type}`}
                  >
                    <div className="tr-scene-layer tr-scene-a">
                      <span className="tr-scene-badge">镜头 A</span>
                    </div>
                    <div className="tr-scene-layer tr-scene-b">
                      <span className="tr-scene-badge">镜头 B</span>
                    </div>
                    {transitionDemo.type === "fadewhite" && (
                      <div className="tr-flash-overlay is-white" />
                    )}
                    {transitionDemo.type === "fadeblack" && (
                      <div className="tr-flash-overlay is-black" />
                    )}
                    {transitionDemo.type === "wipeleft" && (
                      <div className="tr-wipe-edge" />
                    )}
                    {transitionDemo.type === "dissolve" && (
                      <div className="tr-dissolve-grain" />
                    )}
                  </div>
                )}

                {overlayStyle !== "none" && headline.trim() && (
                  <div className="pointer-events-none absolute inset-x-3 top-[8%] z-20 flex justify-center">
                    <div
                      className={`max-w-full rounded-xl px-3.5 py-2 text-center text-sm font-bold leading-snug shadow-lg ${currentOverlayObj.previewClass}`}
                    >
                      {headline}
                    </div>
                  </div>
                )}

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

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-lg bg-slate-950 px-2.5 py-1 text-purple-300">
                {CAMERA_MOTION_CATALOG.find((x) => x.id === cameraMotion)?.name}
              </span>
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
              onClick={() => triggerTransitionDemo(transition)}
              className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-indigo-400 hover:text-indigo-300"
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
          <div className="grid grid-cols-5 border-b border-slate-800 bg-slate-950/60 p-1.5">
            {[
              { id: "clips", label: `素材(${clips.length})`, icon: <Film className="h-4 w-4" /> },
              { id: "motion", label: "运镜(10)", icon: <Video className="h-4 w-4" /> },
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

            {/* TAB 2: VISUAL CAMERA MOTION CARDS */}
            {resourceTab === "motion" && (
              <div className="space-y-3">
                <div className="text-xs text-slate-400">
                  点击运镜卡片，左侧预览画布即时演示：
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {CAMERA_MOTION_CATALOG.map((cm) => {
                    const active = cameraMotion === cm.id;
                    return (
                      <button
                        key={cm.id}
                        type="button"
                        onClick={() => selectCameraMotion(cm.id)}
                        className={`group overflow-hidden rounded-2xl border p-2.5 text-left transition ${
                          active
                            ? "border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/30"
                            : "border-slate-800 bg-slate-950/70 hover:border-slate-600"
                        }`}
                      >
                        <div
                          className={`transition-thumb-stage mb-2.5 flex h-14 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-800/80 bg-slate-900/90 transition ${
                            active ? "is-active border-indigo-500/40" : ""
                          }`}
                        >
                          {renderCameraMotionDiagram(cm.id, active)}
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-white">{cm.name}</span>
                          <span className="rounded-md bg-slate-800/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                            {cm.tag}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 3: 8 VISUAL TRANSITION CARDS */}
            {resourceTab === "transitions" && (
              <div className="space-y-3">
                <div className="text-xs text-slate-400">
                  点击任意转场卡片，左侧预览画布会立即演示对应过渡动效：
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
                            ? "border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/30"
                            : "border-slate-800 bg-slate-950/70 hover:border-slate-600"
                        }`}
                      >
                        {/* Clean monochrome geometric diagram thumbnail */}
                        <div
                          className={`transition-thumb-stage mb-2.5 flex h-14 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-800/80 bg-slate-900/90 transition ${
                            active ? "is-active border-indigo-500/40" : ""
                          }`}
                        >
                          {renderTransitionDiagram(tr.id, active)}
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-white">{tr.name}</span>
                          <span className="rounded-md bg-slate-800/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                            {tr.tag}
                          </span>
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
                          <span className={`truncate rounded-lg px-2.5 py-0.5 text-[11px] font-bold ${ov.previewClass}`}>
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

            {/* TAB 4: 6 VISUAL MUSIC CARDS WITH ONE-CLICK AUDITION */}
            {resourceTab === "music" && (
              <div
                className="space-y-3"
                onDragOver={(e) => {
                  e.preventDefault();
                  setBgmDragOver(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setBgmDragOver(false);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setBgmDragOver(false);
                  const dropped = e.dataTransfer.files?.[0] || null;
                  if (dropped) {
                    handleSelectCustomBgm(dropped);
                  }
                }}
              >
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
                          clearCustomBgm();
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
                            <span className="rounded-md bg-slate-800/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                              {m.bpm}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400">{m.mood}</div>
                        </div>

                        {m.id !== "none" && (
                          <button
                            type="button"
                            aria-label={playing ? "暂停试听" : "试听音乐"}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleBgmPlay(m.id);
                            }}
                            className={`music-play-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition active:scale-95 ${
                              playing
                                ? "is-playing border-indigo-500 bg-indigo-600 text-white shadow-sm shadow-indigo-500/30"
                                : "border-slate-700 bg-slate-900 text-slate-300 hover:border-indigo-500 hover:bg-indigo-600 hover:text-white"
                            }`}
                          >
                            {playing ? (
                              <Pause className="h-3.5 w-3.5 fill-current" />
                            ) : (
                              <Play className="ml-0.5 h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div
                  className={`rounded-2xl border border-dashed p-3.5 text-center transition ${
                    bgmDragOver
                      ? "border-indigo-400 bg-indigo-500/15"
                      : bgmFile
                        ? "border-indigo-500 bg-indigo-500/10"
                        : "border-slate-700 bg-slate-950/60 hover:border-indigo-500/60"
                  }`}
                >
                  <label className="flex cursor-pointer items-center justify-center gap-2 text-xs font-medium text-indigo-300 hover:text-indigo-200">
                    <Upload className="h-4 w-4 shrink-0" />
                    <span className="break-all">
                      {bgmDragOver
                        ? "松开即可上传音乐"
                        : bgmFile
                          ? `已选音乐：${bgmFile.name}`
                          : "上传音乐"}
                    </span>
                    <input
                      type="file"
                      accept={AUDIO_FILE_ACCEPT}
                      className="hidden"
                      onChange={(e) => {
                        handleSelectCustomBgm(e.target.files?.[0] || null);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {bgmFile && (
                    <div className="mt-2 flex justify-center gap-3 text-xs">
                      <button
                        type="button"
                        disabled={bgmPreviewLoading}
                        onClick={() => toggleBgmPlay("custom")}
                        className="text-cyan-300 hover:underline disabled:opacity-60"
                      >
                        {bgmPreviewLoading
                          ? "转码试听中..."
                          : playingBgmId === "custom"
                            ? "停止试听"
                            : "试听自定义音乐"}
                      </button>
                      <button
                        type="button"
                        onClick={clearCustomBgm}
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

              <div className="space-y-3">
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs text-slate-400">
                    <span>倍速</span>
                    <strong className="rounded-md bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-indigo-300">
                      {speed.toFixed(2)}x
                    </strong>
                  </div>
                  <input
                    type="range"
                    min={0.8}
                    max={1.5}
                    step={0.01}
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    style={
                      {
                        "--slider-pct": `${(((speed - 0.8) / (1.5 - 0.8)) * 100).toFixed(2)}%`,
                      } as React.CSSProperties
                    }
                    className="studio-slider"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs text-slate-400">
                    <span>每段时长</span>
                    <strong className="rounded-md bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-indigo-300">
                      {maxSecPerClip.toFixed(1)}s
                    </strong>
                  </div>
                  <input
                    type="range"
                    min={1.5}
                    max={10}
                    step={0.1}
                    value={maxSecPerClip}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setMaxSecPerClip(v);
                      setClips((prev) =>
                        prev.length > 0 ? prev.map((c) => ({ ...c, maxSec: v })) : prev
                      );
                    }}
                    style={
                      {
                        "--slider-pct": `${(((maxSecPerClip - 1.5) / (10 - 1.5)) * 100).toFixed(2)}%`,
                      } as React.CSSProperties
                    }
                    className="studio-slider"
                  />
                </div>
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
