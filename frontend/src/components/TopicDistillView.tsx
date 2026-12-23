import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  AtSign,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Flame,
  Hash,
  KeyRound,
  Layers,
  Loader2,
  MessageCircle,
  MessageSquare,
  Minus,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Tv,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { api } from "../api";
import type {
  DistilledTopicItem,
  HotTrendItem,
  TopicCollectJobStatus,
  TopicDistillConfig,
  TopicDistillSnapshot,
  TopicDraftResult,
  TopicPlanEstimate,
} from "../types";

interface Props {
  onSendToStudio: (trend: HotTrendItem) => void;
}

type LeaderboardFilter = "all" | "rising" | "video" | "sponsor" | "undone";
type SubTab = "leaderboard" | "wall" | "runs";
type RawPlatformKey = "yt" | "tt" | "ch" | "rd" | "x" | "xhs" | "dy" | "cm";

const PLATFORM_MATRIX: Array<{ key: string; short: string; label: string; activeClass: string }> = [
  { key: "x", short: "X", label: "X (Twitter)", activeClass: "bg-slate-700 text-white td-solid-badge" },
  { key: "yt", short: "Y", label: "YouTube", activeClass: "bg-rose-500 text-white td-solid-badge" },
  { key: "tt", short: "T", label: "TikTok", activeClass: "bg-cyan-500 text-white td-solid-badge" },
  { key: "rd", short: "R", label: "Reddit", activeClass: "bg-orange-500 text-white td-solid-badge" },
  { key: "xhs", short: "小", label: "小红书", activeClass: "bg-pink-500 text-white td-solid-badge" },
  { key: "dy", short: "抖", label: "抖音", activeClass: "bg-indigo-600 text-white td-solid-badge" },
];

const PLATFORM_CARD_ACCENT: Record<string, { bar: string; dot: string; badge: string }> = {
  x: { bar: "from-slate-500 to-slate-400", dot: "bg-slate-400", badge: "X" },
  yt: { bar: "from-rose-500 to-red-400", dot: "bg-rose-500", badge: "YT" },
  tt: { bar: "from-cyan-500 to-teal-400", dot: "bg-cyan-500", badge: "TT" },
  rd: { bar: "from-orange-500 to-amber-400", dot: "bg-orange-500", badge: "RD" },
  xhs: { bar: "from-pink-500 to-rose-400", dot: "bg-pink-500", badge: "小" },
  dy: { bar: "from-indigo-500 to-violet-400", dot: "bg-indigo-500", badge: "抖" },
};

const TIKTOK_RANGE_OPTIONS: Array<{ value: "this-week" | "this-month" | ""; label: string; hint: string }> = [
  { value: "this-week", label: "近一周", hint: "TikTok / Reddit / 抖音最新爆款" },
  { value: "this-month", label: "近一月", hint: "TikTok / Reddit / 抖音兼顾热度" },
  { value: "", label: "不限时间", hint: "全周期高播素材" },
];

function ModernSelect<T extends string>({
  value,
  options,
  onChange,
  icon,
}: {
  value: T;
  options: Array<{ value: T; label: string; hint?: string }>;
  onChange: (next: T) => void;
  icon?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const current = options.find((o) => o.value === value) ?? options[0];

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        data-open={open ? "true" : "false"}
        onClick={() => setOpen((v) => !v)}
        className="td-select-trigger min-w-[152px]"
      >
        <span className="inline-flex items-center gap-2 truncate">
          {icon && <span className="text-indigo-400">{icon}</span>}
          <span>{current?.label}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${
            open ? "rotate-180 text-indigo-400" : ""
          }`}
        />
      </button>

      {open && (
        <div className="td-select-menu min-w-[205px]">
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value || "__all__"}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition ${
                  active
                    ? "bg-indigo-500/15 text-indigo-300"
                    : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold">{opt.label}</div>
                  {opt.hint && <div className="mt-0.5 text-[10px] text-slate-400">{opt.hint}</div>}
                </div>
                {active && <Check className="h-3.5 w-3.5 shrink-0 text-indigo-400" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function QuotaStepper({
  label,
  unit,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  unit?: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}) {
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  return (
    <div className="td-stepper">
      <span className="text-[11px] font-medium text-slate-400">{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={value <= min}
          onClick={() => onChange(clamp(value - 1))}
          className="td-stepper-btn"
          aria-label={`减少${label}`}
        >
          <Minus className="h-3 w-3" />
        </button>
        <input
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(clamp(Number(e.target.value) || 0))}
          className="td-input-bare td-number-clean !w-6 text-center font-bold tabular-nums text-indigo-300"
        />
        <button
          type="button"
          disabled={value >= max}
          onClick={() => onChange(clamp(value + 1))}
          className="td-stepper-btn"
          aria-label={`增加${label}`}
        >
          <Plus className="h-3 w-3" />
        </button>
      </div>
      {unit && <span className="pr-0.5 text-[11px] text-slate-400">{unit}</span>}
    </div>
  );
}

const RAW_PLATFORM_META: Record<RawPlatformKey, { name: string; metricLabel: string; color: string }> = {
  yt: { name: "YouTube", metricLabel: "播放", color: "bg-rose-500" },
  tt: { name: "TikTok", metricLabel: "播放", color: "bg-cyan-500" },
  ch: { name: "对标频道", metricLabel: "播放", color: "bg-indigo-500" },
  rd: { name: "Reddit", metricLabel: "赞", color: "bg-orange-500" },
  x: { name: "X", metricLabel: "浏览", color: "bg-slate-400" },
  xhs: { name: "小红书", metricLabel: "赞", color: "bg-rose-400" },
  dy: { name: "抖音", metricLabel: "赞", color: "bg-pink-500" },
  cm: { name: "YouTube 热评", metricLabel: "赞", color: "bg-amber-500" },
};

function fmtCn(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  if (n >= 1e8) return `${(n / 1e8).toFixed(1)}亿`;
  if (n >= 1e4) return n >= 1e5 ? `${(n / 1e4).toFixed(1)}万` : `${(n / 1e4).toFixed(1)}万`;
  return String(Math.round(n));
}

function fmtCompact(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  if (n >= 1e4) return `${(n / 1e4).toFixed(n >= 1e5 ? 1 : 1).replace(/\.0$/, "")}万`;
  return String(Math.round(n));
}

function formatDuration(sec?: number | null): string {
  if (!sec || sec <= 0) return "";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function median(nums: number[]): number {
  if (!nums.length) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const LAST_COLLECT_SIG_KEY = "clip-pulse-last-collect-sig";

function buildCollectSignature(cfg: TopicDistillConfig): string {
  return JSON.stringify({
    k: (cfg.monid_api_key || "").trim(),
    kw: [...(cfg.track_keywords || [])].map((s) => s.trim()).filter(Boolean),
    yt: (cfg.youtube_channel || "").trim(),
    rd: [...(cfg.reddit_subreddits || [])].map((s) => s.trim()).filter(Boolean),
    xhs: [...(cfg.xhs_keywords || [])].map((s) => s.trim()).filter(Boolean),
    dy: [...(cfg.douyin_keywords || [])].map((s) => s.trim()).filter(Boolean),
    x: [...(cfg.benchmark_accounts || [])].map((s) => s.trim()).filter(Boolean),
    tr: cfg.tiktok_range || "month",
    dr: Boolean(cfg.deep_read),
  });
}

function resolveItemThumb(item: { thumb?: string; url?: string }): string {
  const t = (item.thumb || "").trim();
  if (t) return t;
  const u = (item.url || "").trim();
  const m = u.match(/(?:v=|youtu\.be\/|shorts\/)([A-Za-z0-9_-]{11})/);
  if (m) return `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg`;
  return "";
}

export function TopicDistillView({ onSendToStudio }: Props) {
  const [config, setConfig] = useState<TopicDistillConfig | null>(null);
  const [planEst, setPlanEst] = useState<TopicPlanEstimate>({
    free_calls: 12,
    paid_calls: 6,
    estimated_usd: 0.02,
  });
  const [snapshot, setSnapshot] = useState<TopicDistillSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [collecting, setCollecting] = useState(false);
  const [collectProgress, setCollectProgress] = useState<TopicCollectJobStatus | null>(null);
  const [distilling, setDistilling] = useState(false);
  const [savingCfg, setSavingCfg] = useState(false);
  const [checkingBal, setCheckingBal] = useState(false);
  const [balanceMsg, setBalanceMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [toast, setToast] = useState("");

  const [showConfigDrawer, setShowConfigDrawer] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [subTab, setSubTab] = useState<SubTab>("leaderboard");
  const [filter, setFilter] = useState<LeaderboardFilter>("all");
  const [selectedTopicId, setSelectedTopicId] = useState<string>("");
  const [rawPlatform, setRawPlatform] = useState<RawPlatformKey>("tt");

  // Inline tag editors
  const [newPosTag, setNewPosTag] = useState("");
  const [addingPos, setAddingPos] = useState(false);
  const [newBenchAcc, setNewBenchAcc] = useState("");
  const [addingBench, setAddingBench] = useState(false);

  // Config drawer text inputs
  const [kwText, setKwText] = useState("");
  const [rdText, setRdText] = useState("");
  const [xhsText, setXhsText] = useState("");
  const [dyText, setDyText] = useState("");

  // Quick draft modal
  const [draftLoading, setDraftLoading] = useState<string | null>(null);
  const [draftResult, setDraftResult] = useState<TopicDraftResult | null>(null);
  const [copiedDraft, setCopiedDraft] = useState(false);
  const [pullingUrl, setPullingUrl] = useState<string | null>(null);
  const [pulledUrls, setPulledUrls] = useState<Record<string, boolean>>({});
  const lastCollectedSigRef = useRef<string>(
    (() => {
      try {
        return localStorage.getItem(LAST_COLLECT_SIG_KEY) || "";
      } catch {
        return "";
      }
    })()
  );

  function rememberCollectedSig(sig: string) {
    lastCollectedSigRef.current = sig;
    try {
      localStorage.setItem(LAST_COLLECT_SIG_KEY, sig);
    } catch {
      // ignore
    }
  }

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? "" : cur)), 2600);
  }

  async function loadInitial() {
    setLoading(true);
    setErrorMsg("");
    try {
      const [cfgRes, snapRes] = await Promise.all([
        api.getTopicConfig(),
        api.getTopicSnapshot(),
      ]);
      setConfig(cfgRes.config);
      setPlanEst(cfgRes.plan_estimate);
      setKwText(cfgRes.config.track_keywords.join(", "));
      setRdText(cfgRes.config.reddit_subreddits.join(", "));
      setXhsText(cfgRes.config.xhs_keywords.join(", "));
      setDyText(cfgRes.config.douyin_keywords.join(", "));
      setSnapshot(snapRes);
      if (!snapRes.is_sample && !lastCollectedSigRef.current) {
        rememberCollectedSig(buildCollectSignature(cfgRes.config));
      }
      if (snapRes.topics.length > 0) {
        setSelectedTopicId(snapRes.topics[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "加载爆款选题模块失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadInitial();
  }, []);

  const filteredTopics = useMemo(() => {
    const list = snapshot?.topics ?? [];
    return list.filter((t) => {
      if (filter === "rising") return t.trend_status === "rising";
      if (filter === "video") return t.suitable_video;
      if (filter === "sponsor") return t.sponsor_friendly;
      if (filter === "undone") return !t.done;
      return true;
    });
  }, [snapshot, filter]);

  const selectedTopic: DistilledTopicItem | null = useMemo(() => {
    const list = filteredTopics.length ? filteredTopics : snapshot?.topics ?? [];
    if (!list.length) return null;
    return list.find((t) => t.id === selectedTopicId) ?? list[0];
  }, [filteredTopics, snapshot, selectedTopicId]);

  function splitTags(text: string): string[] {
    return text
      .split(/[,，、\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async function persistConfig(next: TopicDistillConfig, silent = false) {
    setConfig(next);
    setSavingCfg(true);
    try {
      const res = await api.saveTopicConfig(next);
      setConfig(res.config);
      setPlanEst(res.plan_estimate);
      if (!silent) showToast("采集与定位配置已保存");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "保存配置失败");
    } finally {
      setSavingCfg(false);
    }
  }

  async function handleSaveDrawerConfig() {
    if (!config) return;
    const updated: TopicDistillConfig = {
      ...config,
      track_keywords: splitTags(kwText),
      reddit_subreddits: splitTags(rdText),
      xhs_keywords: splitTags(xhsText),
      douyin_keywords: splitTags(dyText),
    };
    const nextSig = buildCollectSignature(updated);
    const shouldAutoCollect =
      Boolean(updated.monid_api_key.trim()) &&
      (Boolean(snapshot?.is_sample) || nextSig !== lastCollectedSigRef.current);

    await persistConfig(updated, true);

    if (shouldAutoCollect) {
      showToast("配置已保存，正在自动拉取最新数据...");
      await handleCollect(updated);
    } else if (updated.monid_api_key.trim()) {
      showToast("配置已保存（当前配置已拉取过，无需重复拉取）");
    } else {
      showToast("采集与定位配置已保存");
    }
  }

  async function handleCheckBalance() {
    if (!config) return;
    setCheckingBal(true);
    setBalanceMsg("");
    try {
      const res = await api.checkMonidBalance(config.monid_api_key);
      setBalanceMsg(res.message);
    } catch (err) {
      setBalanceMsg(err instanceof Error ? err.message : "查询失败");
    } finally {
      setCheckingBal(false);
    }
  }

  async function handleCollect(overrideCfg?: TopicDistillConfig) {
    const baseCfg = overrideCfg || config;
    if (!baseCfg || collecting) return;
    const updated: TopicDistillConfig = overrideCfg
      ? overrideCfg
      : {
          ...baseCfg,
          track_keywords: splitTags(kwText),
          reddit_subreddits: splitTags(rdText),
          xhs_keywords: splitTags(xhsText),
          douyin_keywords: splitTags(dyText),
        };
    if (!updated.monid_api_key.trim()) {
      setShowConfigDrawer(true);
      setErrorMsg("请先在下方配置面板中填写 Monid API Key，或点击「示例数据」体验完整工作台。");
      return;
    }
    setCollecting(true);
    setErrorMsg("");
    try {
      const started = await api.startCollectTopics(updated);
      setConfig(updated);
      setCollectProgress(started);

      const jobId = started.job_id;
      const deadline = Date.now() + 240_000;
      let latest = started;
      while (latest.status === "running" && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        latest = await api.getCollectStatus(jobId);
        setCollectProgress(latest);
      }

      if (latest.status === "completed" && latest.snapshot) {
        const snap = latest.snapshot;
        rememberCollectedSig(buildCollectSignature(updated));
        setPlanEst(snap.plan_estimate);
        setSnapshot(snap);
        if (snap.topics.length > 0) setSelectedTopicId(snap.topics[0].id);
        showToast(`采集完成：共获取 ${snap.stats.total_items} 条跨平台数据`);
        setShowConfigDrawer(false);
      } else if (latest.status === "failed") {
        setErrorMsg(latest.error || "多平台采集失败，请检查 Monid Key 或网络后重试");
      } else {
        setErrorMsg("采集任务仍在后台执行，请稍后刷新查看结果");
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `${err.message}（若刚更新代码，请确认 ClipPulse 后端已重启）`
          : "多平台采集失败"
      );
    } finally {
      setCollecting(false);
    }
  }

  async function handleDistill(useMonidGemini = false) {
    setDistilling(true);
    setErrorMsg("");
    try {
      const snap = await api.distillTopics({ use_monid_gemini: useMonidGemini });
      setSnapshot(snap);
      if (snap.topics.length > 0) setSelectedTopicId(snap.topics[0].id);
      showToast(
        snap.distill_mode === "llm"
          ? "已通过 AI 模型完成最新爆款选题蒸馏"
          : snap.distill_mode === "monid_gemini"
            ? "已通过 Monid Gemini 完成选题蒸馏"
            : "已按最新采集数据刷新热度榜与选题建议"
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "出选题失败");
    } finally {
      setDistilling(false);
    }
  }

  async function handleLoadSample() {
    setErrorMsg("");
    try {
      const snap = await api.loadTopicSample();
      setSnapshot(snap);
      if (snap.topics.length > 0) setSelectedTopicId(snap.topics[0].id);
      showToast("已载入今日爆款选题示例数据");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "加载示例失败");
    }
  }

  async function handleToggleDone(topic: DistilledTopicItem) {
    try {
      const snap = await api.markTopicDone(topic.id, !topic.done);
      setSnapshot(snap);
      showToast(!topic.done ? "已标记为做过" : "已恢复为未做");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "更新状态失败");
    }
  }

  async function handleGenerateDraft(
    topic: DistilledTopicItem,
    draftType: "short_post" | "long_article" | "video_script" | "sponsored"
  ) {
    setDraftLoading(draftType);
    setErrorMsg("");
    try {
      const res = await api.generateTopicDraft(topic.id, draftType);
      setDraftResult(res);
      setCopiedDraft(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "生成创作草稿失败");
    } finally {
      setDraftLoading(null);
    }
  }

  function handleCopyMarkdown() {
    if (!snapshot?.topics.length) return;
    const md =
      `# 今日爆款选题（${snapshot.version_label}）\n\n` +
      snapshot.topics
        .map(
          (t) =>
            `## #${t.rank} ${t.title}（热度 ${t.heat_score}）\n` +
            `- **为什么值得做**：${t.why_worth}\n` +
            `- **数据**：阅读 ${fmtCn(t.views)} · 收藏 ${fmtCn(t.collects)} · ${t.creators_count} 人在发\n` +
            `- **推荐角度**：${t.angles.map((a) => `[${a.type}] ${a.content}`).join(" / ")}\n` +
            (t.opening_example ? `- **开头示例**：${t.opening_example}\n` : "")
        )
        .join("\n");
    navigator.clipboard
      .writeText(md)
      .then(() => showToast("已复制全部选题为 Markdown"))
      .catch(() => showToast("复制失败，请手动选择"));
  }

  function handleDownloadJson() {
    if (!snapshot) return;
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `clippulse-topics-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function handlePullRawVideo(item: {
    url?: string;
    title?: string;
    ch?: string;
    u?: string;
    likes?: number;
    views?: number;
    collects?: number;
    comments?: number;
  }) {
    const targetUrl = (item.url || "").trim();
    if (!targetUrl || pullingUrl) return;
    setPullingUrl(targetUrl);
    setErrorMsg("");
    try {
      const saved = await api.pullVideoFromUrl({
        url: targetUrl,
        platform: rawPlatform,
        title: item.title || "",
        author: item.ch || item.u || "",
        likes: Number(item.likes || 0),
        views: Number(item.views || 0),
        collects: Number(item.collects || 0),
        comments: Number(item.comments || 0),
      });
      setPulledUrls((prev) => ({ ...prev, [targetUrl]: true }));
      showToast(`已拉取到本地素材库：「${saved.title}」，可前往素材库或剪辑工坊使用`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "拉取视频失败");
    } finally {
      setPullingUrl(null);
    }
  }

  function sendTopicToClipStudio(topic: DistilledTopicItem) {
    const trend: HotTrendItem = {
      id: topic.id,
      platform: topic.platforms.includes("xhs") ? "xiaohongshu" : "douyin",
      source_type: "topic_distill",
      keyword: topic.category,
      title: topic.title,
      description: `${topic.why_worth} ${topic.opening_example || ""}`.trim(),
      url: topic.representative_posts[0]?.url || "",
      cover_url: "",
      hot_value: topic.views,
      heat_score: Math.min(99, Math.max(70, Math.round(topic.heat_ratio))),
      video_count: topic.posts_count,
      tag_label: topic.signal_label,
      rank_pos: topic.rank,
      captured_at: snapshot?.updated_at || new Date().toISOString(),
    };
    onSendToStudio(trend);
  }

  if (loading || !config || !snapshot) {
    return (
      <div className="flex h-96 items-center justify-center text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-400" />
        正在加载今日爆款选题工作台...
      </div>
    );
  }

  const rawItems = snapshot.platforms_raw?.[rawPlatform] ?? [];
  const orderedPlatformCards = [...snapshot.platform_cards].sort(
    (a, b) => (a.badge_tone === "free" ? 0 : 1) - (b.badge_tone === "free" ? 0 : 1)
  );

  return (
    <div className="space-y-5">
      {/* Top Header & Platform Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 xl:flex-nowrap">
        <div className="flex min-w-0 items-center gap-2 overflow-x-auto">
          <h1 className="shrink-0 whitespace-nowrap text-xl font-extrabold tracking-tight text-white">今日爆款选题</h1>
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-indigo-300">
            <CalendarClock className="h-3 w-3 opacity-80" />
            {snapshot.version_label}
          </span>
          {snapshot.is_sample && (
            <span
              title="接入 Monid Key 即可拉取实时榜单"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-300"
            >
              <Sparkles className="h-3 w-3" />
              示例模式
            </span>
          )}
          <div className="hidden shrink-0 items-center gap-1 xl:flex">
            {orderedPlatformCards.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => {
                  if (p.connected) {
                    setRawPlatform(p.key);
                    setSubTab("wall");
                  } else {
                    setShowConfigDrawer(true);
                  }
                }}
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium transition hover:-translate-y-px ${
                  p.connected
                    ? p.badge_tone === "free"
                      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                      : "border-cyan-500/25 bg-cyan-500/10 text-cyan-300"
                    : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    p.connected
                      ? p.badge_tone === "free"
                        ? "td-dot-live bg-emerald-400"
                        : "bg-cyan-400"
                      : "bg-slate-500/60"
                  }`}
                />
                <span>{p.name}</span>
                <span className="opacity-75">
                  {p.connected ? (p.badge_tone === "free" ? "免费" : "已接") : "未接"}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowConfigDrawer((v) => !v)}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition active:scale-[0.98] ${
              showConfigDrawer
                ? "border-indigo-500/50 bg-indigo-500/15 text-indigo-300 shadow-sm shadow-indigo-500/10"
                : "border-slate-700/80 bg-slate-900/90 text-slate-300 hover:border-indigo-500/40 hover:bg-slate-800"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Monid 采集配置
            <ChevronDown
              className={`h-3 w-3 transition-transform duration-200 ${showConfigDrawer ? "rotate-180" : ""}`}
            />
          </button>
          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 active:scale-[0.98]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            示例数据
          </button>
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 active:scale-[0.98]"
          >
            <Copy className="h-3.5 w-3.5" />
            复制 Markdown
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 active:scale-[0.98]"
          >
            <Download className="h-3.5 w-3.5" />
            导出 JSON
          </button>
        </div>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-300 shadow-sm">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {toast}
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-300 shadow-sm">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg("")} className="rounded-lg p-1 hover:bg-rose-500/20">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Live Collection Progress Bar & Real-time Call Log */}
      {collectProgress && (collecting || collectProgress.status === "running") && (
        <div className="td-drawer space-y-2.5 rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-white">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
              <span>{collectProgress.current_label}</span>
            </div>
            <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-300">
              {collectProgress.done} / {Math.max(collectProgress.total, 1)}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-400 transition-all duration-300"
              style={{
                width: `${Math.max(
                  5,
                  Math.min(100, Math.round((collectProgress.done / Math.max(collectProgress.total, 1)) * 100))
                )}%`,
              }}
            />
          </div>
          {collectProgress.runs.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {collectProgress.runs.slice(-6).map((r, i) => (
                <span
                  key={i}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    r.ok
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-rose-500/15 text-rose-300"
                  }`}
                >
                  {r.ok ? "✓" : "✗"} {r.label}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Collapsible Monid & Multi-Platform Collection Drawer */}
      {showConfigDrawer && (
        <div className="td-drawer space-y-4 rounded-2xl p-5">
          {/* Header: Title + Get Key + Save */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white shadow-md shadow-indigo-500/20">
                <KeyRound className="h-4 w-4" />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-white">Monid 数据采集配置</h2>
                <span className="text-xs text-slate-400">Key 仅保存在本地 SQLite</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <a
                href="https://app.monid.ai/access/api-keys"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/20"
              >
                获取 Monid Key
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                onClick={handleSaveDrawerConfig}
                disabled={savingCfg}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:bg-indigo-500 active:scale-[0.98] disabled:opacity-60"
              >
                {savingCfg ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                保存配置
              </button>
            </div>
          </div>

          {/* Row 1: API Key + Common Options */}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-[280px] flex-1 space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold tracking-wide text-slate-300">
                  Monid API Key
                </label>
                {balanceMsg && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    <Wallet className="h-2.5 w-2.5" />
                    {balanceMsg}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <div className="td-field flex-1">
                  <KeyRound className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <input
                    type={showApiKey ? "text" : "password"}
                    value={config.monid_api_key}
                    onChange={(e) => setConfig({ ...config, monid_api_key: e.target.value })}
                    placeholder="monid_live_..."
                    className="td-input-bare font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    className="rounded-md p-1 text-slate-400 transition hover:text-indigo-400"
                    title={showApiKey ? "隐藏 Key" : "显示 Key"}
                  >
                    {showApiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleCheckBalance}
                  disabled={checkingBal}
                  className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-800/80 px-3 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/40 hover:bg-slate-700 active:scale-[0.98]"
                >
                  {checkingBal ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wallet className="h-3.5 w-3.5 text-indigo-400" />}
                  查余额
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <ModernSelect
                value={config.tiktok_range}
                options={TIKTOK_RANGE_OPTIONS}
                onChange={(val) => setConfig({ ...config, tiktok_range: val })}
                icon={<CalendarClock className="h-3.5 w-3.5" />}
              />
              <button
                type="button"
                role="switch"
                aria-checked={config.deep_read}
                onClick={() => setConfig({ ...config, deep_read: !config.deep_read })}
                className="inline-flex h-[38px] items-center gap-2 rounded-xl border border-slate-700/60 bg-slate-900/40 px-3 text-xs font-medium text-slate-300 transition hover:border-indigo-500/40"
              >
                <span
                  className="td-switch-track"
                  data-checked={config.deep_read ? "true" : "false"}
                >
                  <span className="td-switch-thumb" />
                </span>
                <span>读字幕与热评</span>
              </button>
            </div>
          </div>

          {/* Row 2: Free vs Paid 2-Column Split */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* FREE ZONE */}
            <div className="td-zone-free relative space-y-3 overflow-hidden rounded-2xl p-4">
              <div className="absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400" />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span className="text-xs font-bold text-white">免费采集源</span>
                  <span className="rounded-full border border-emerald-500/25 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                    $0 · 每小时 50 次
                  </span>
                </div>
                <span className="text-[11px] font-semibold tabular-nums text-emerald-400">
                  本次免费 {planEst.free_calls} 次
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold tracking-wide text-slate-300">
                    赛道关键词
                  </label>
                  <span className="rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">
                    YouTube + TikTok
                  </span>
                </div>
                <div className="td-field">
                  <Search className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <input
                    type="text"
                    value={kwText}
                    onChange={(e) => setKwText(e.target.value)}
                    placeholder="AI video, AI agent, 娱乐搞笑"
                    className="td-input-bare"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold tracking-wide text-slate-300">
                    YouTube 对标频道
                  </label>
                  <div className="td-field">
                    <Tv className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                    <input
                      type="text"
                      value={config.youtube_channel}
                      onChange={(e) => setConfig({ ...config, youtube_channel: e.target.value })}
                      placeholder="@TheoreticallyMedia"
                      className="td-input-bare"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-semibold tracking-wide text-slate-300">
                    Reddit 社区
                  </label>
                  <div className="td-field">
                    <MessageCircle className="h-3.5 w-3.5 shrink-0 text-orange-400" />
                    <input
                      type="text"
                      value={rdText}
                      onChange={(e) => setRdText(e.target.value)}
                      placeholder="aivideo, LocalLLaMA"
                      className="td-input-bare"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* PAID ZONE */}
            <div className="td-zone-paid relative space-y-3 overflow-hidden rounded-2xl p-4">
              <div className="absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500" />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-indigo-400" />
                  <span className="text-xs font-bold text-white">付费采集源</span>
                  <span className="rounded-full border border-indigo-500/25 bg-indigo-500/12 px-2 py-0.5 text-[10px] font-semibold text-indigo-400">
                    按次计费 · 留空不调用
                  </span>
                </div>
                <span className="text-[11px] font-semibold tabular-nums text-indigo-400">
                  付费 {planEst.paid_calls} 次 · 约 ${planEst.estimated_usd.toFixed(2)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-[11px] font-semibold tracking-wide text-slate-300">
                      小红书关键词
                    </label>
                    <span className="rounded-md bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-indigo-400">
                      约 $0.01/个
                    </span>
                  </div>
                  <div className="td-field">
                    <Hash className="h-3.5 w-3.5 shrink-0 text-pink-400" />
                    <input
                      type="text"
                      value={xhsText}
                      onChange={(e) => setXhsText(e.target.value)}
                      placeholder="AI视频教程"
                      className="td-input-bare"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-[11px] font-semibold tracking-wide text-slate-300">
                      抖音关键词
                    </label>
                    <span className="rounded-md bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-indigo-400">
                      $0.01/个
                    </span>
                  </div>
                  <div className="td-field">
                    <Zap className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                    <input
                      type="text"
                      value={dyText}
                      onChange={(e) => setDyText(e.target.value)}
                      placeholder="AI剪辑工作流"
                      className="td-input-bare"
                    />
                  </div>
                </div>
              </div>

              {/* X 对标账号 (Paid) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1 text-[11px] font-semibold tracking-wide text-slate-300">
                    <AtSign className="h-3 w-3 text-cyan-400" />
                    X 对标账号
                  </label>
                  <span className="rounded-md bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-indigo-400">
                    $0.00025/个
                  </span>
                </div>
                <div className="td-field !flex-wrap !py-1.5">
                  {config.benchmark_accounts.map((acc) => (
                    <span
                      key={acc}
                      className="td-chip-cyan inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold transition"
                    >
                      <span>{acc.startsWith("@") ? acc : `@${acc}`}</span>
                      <button
                        type="button"
                        onClick={() =>
                          persistConfig(
                            {
                              ...config,
                              benchmark_accounts: config.benchmark_accounts.filter((a) => a !== acc),
                            },
                            true
                          )
                        }
                        className="ml-0.5 rounded-full p-0.5 opacity-60 transition hover:bg-rose-500/20 hover:text-rose-400 hover:opacity-100"
                        title="移除账号"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  {addingBench ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const v = newBenchAcc.trim();
                        if (v) {
                          const norm = v.startsWith("@") ? v : `@${v}`;
                          if (!config.benchmark_accounts.includes(norm)) {
                            persistConfig({ ...config, benchmark_accounts: [...config.benchmark_accounts, norm] }, true);
                          }
                        }
                        setNewBenchAcc("");
                        setAddingBench(false);
                      }}
                      className="td-field !min-h-[26px] !rounded-full !px-2.5"
                    >
                      <AtSign className="h-3 w-3 shrink-0 text-cyan-400" />
                      <input
                        autoFocus
                        value={newBenchAcc}
                        onChange={(e) => setNewBenchAcc(e.target.value)}
                        onBlur={() => {
                          const v = newBenchAcc.trim();
                          if (v) {
                            const norm = v.startsWith("@") ? v : `@${v}`;
                            if (!config.benchmark_accounts.includes(norm)) {
                              persistConfig({ ...config, benchmark_accounts: [...config.benchmark_accounts, norm] }, true);
                            }
                          }
                          setNewBenchAcc("");
                          setAddingBench(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            setNewBenchAcc("");
                            setAddingBench(false);
                          }
                        }}
                        placeholder="handle"
                        className="td-input-bare !w-24 !text-xs"
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingBench(true)}
                      className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-700/80 px-2.5 py-0.5 text-[11px] font-medium text-slate-400 transition hover:border-cyan-400/70 hover:bg-cyan-500/10 hover:text-cyan-300"
                    >
                      <Plus className="h-3 w-3" /> 添加账号
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Positioning + Benchmark Accounts + Output Quota + Primary CTA Bar */}
      <div className="td-surface rounded-2xl p-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          {/* 我的定位 */}
          <div className="min-w-[190px] flex-1">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-slate-400">
              <Hash className="h-3 w-3 text-indigo-400" />
              我的定位
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {config.positioning_tags.map((tag) => (
                <span
                  key={tag}
                  className="td-chip-indigo group inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition"
                >
                  <span className="opacity-60">#</span>
                  <span>{tag}</span>
                  <button
                    type="button"
                    onClick={() =>
                      persistConfig(
                        {
                          ...config,
                          positioning_tags: config.positioning_tags.filter((t) => t !== tag),
                        },
                        true
                      )
                    }
                    className="ml-0.5 rounded-full p-0.5 opacity-60 transition hover:bg-rose-500/20 hover:text-rose-400 hover:opacity-100"
                    title="移除定位"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              {addingPos ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const v = newPosTag.trim();
                    if (v && !config.positioning_tags.includes(v)) {
                      persistConfig({ ...config, positioning_tags: [...config.positioning_tags, v] }, true);
                    }
                    setNewPosTag("");
                    setAddingPos(false);
                  }}
                  className="td-field !min-h-[28px] !rounded-full !px-2.5"
                >
                  <Hash className="h-3 w-3 shrink-0 text-indigo-400" />
                  <input
                    autoFocus
                    value={newPosTag}
                    onChange={(e) => setNewPosTag(e.target.value)}
                    onBlur={() => {
                      const v = newPosTag.trim();
                      if (v && !config.positioning_tags.includes(v)) {
                        persistConfig({ ...config, positioning_tags: [...config.positioning_tags, v] }, true);
                      }
                      setNewPosTag("");
                      setAddingPos(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setNewPosTag("");
                        setAddingPos(false);
                      }
                    }}
                    placeholder="输入后回车..."
                    className="td-input-bare !w-24 !text-xs"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingPos(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-700/80 px-2.5 py-1 text-[11px] font-medium text-slate-400 transition hover:border-indigo-400/70 hover:bg-indigo-500/10 hover:text-indigo-300"
                >
                  <Plus className="h-3 w-3" /> 添加定位
                </button>
              )}
            </div>
          </div>

          {/* 这次要出 (Modern Steppers) */}
          <div>
            <div className="mb-2 text-[11px] font-semibold tracking-wide text-slate-400">这次要出</div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <QuotaStepper
                label="小号"
                unit="帖"
                value={config.quota_short_posts}
                min={0}
                max={30}
                onChange={(val) => persistConfig({ ...config, quota_short_posts: val }, true)}
              />
              <QuotaStepper
                label="大号长文"
                value={config.quota_long_articles}
                min={0}
                max={10}
                onChange={(val) => persistConfig({ ...config, quota_long_articles: val }, true)}
              />
              <QuotaStepper
                label="视频"
                value={config.quota_videos}
                min={0}
                max={10}
                onChange={(val) => persistConfig({ ...config, quota_videos: val }, true)}
              />
            </div>
          </div>

          {/* Primary CTAs: 拉取最新数据 + 出选题 */}
          <div className="flex flex-col items-end">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] tabular-nums text-slate-400">
              <span>免费 {planEst.free_calls} 次</span>
              <span className="opacity-40">/</span>
              <span>付费 {planEst.paid_calls} 次</span>
              <span className="opacity-40">/</span>
              <span className="font-medium text-indigo-300">约 ${planEst.estimated_usd.toFixed(2)}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCollect()}
                disabled={collecting || distilling}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-xl border border-indigo-500/35 bg-indigo-500/10 px-4 text-xs font-semibold text-indigo-300 transition hover:border-indigo-400/60 hover:bg-indigo-500/20 active:scale-[0.98] disabled:opacity-60"
              >
                {collecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                {collecting ? "采集中..." : "拉取最新数据"}
              </button>
              <button
                type="button"
                onClick={() => handleDistill(false)}
                disabled={distilling || collecting}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 px-5 text-xs font-bold text-white shadow-lg shadow-indigo-500/25 transition hover:-translate-y-px hover:from-indigo-500 hover:via-violet-500 hover:to-cyan-500 active:scale-[0.98] disabled:opacity-60"
              >
                {distilling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {distilling ? "正在蒸馏选题..." : "出选题"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 6-Platform Metric Cards Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {orderedPlatformCards.map((card) => {
          const isDashed = !card.connected;
          const accent = PLATFORM_CARD_ACCENT[card.key] ?? {
            bar: "from-indigo-500 to-cyan-400",
            dot: "bg-indigo-400",
            badge: card.name.slice(0, 1),
          };
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => {
                if (card.connected) {
                  setRawPlatform(card.key);
                  setSubTab("wall");
                } else {
                  setShowConfigDrawer(true);
                }
              }}
              className={`group relative overflow-hidden rounded-2xl p-3.5 text-left transition duration-200 hover:-translate-y-0.5 ${
                isDashed
                  ? "border border-dashed border-slate-700/80 bg-slate-900/40 hover:border-indigo-500/50 hover:bg-slate-900/70"
                  : "td-surface hover:border-indigo-500/50"
              }`}
            >
              {!isDashed && (
                <div className={`absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r ${accent.bar} opacity-85`} />
              )}
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-200">
                  <span className={`h-2 w-2 rounded-full ${isDashed ? "bg-slate-500/50" : accent.dot}`} />
                  {card.name}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    card.badge_tone === "free"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : card.badge_tone === "connected"
                        ? "bg-cyan-500/15 text-cyan-300"
                        : "bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {card.badge}
                </span>
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-1">
                <span
                  className={`text-2xl font-extrabold tracking-tight tabular-nums ${
                    isDashed ? "text-slate-500" : "text-white"
                  }`}
                >
                  {card.metric}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 text-slate-500 opacity-0 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-indigo-400 group-hover:opacity-100" />
              </div>
              <div className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-400">
                {card.sub}
              </div>
            </button>
          );
        })}
      </div>

      {/* Sub-view Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="td-segmented flex-wrap">
          <button
            type="button"
            onClick={() => setSubTab("leaderboard")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === "leaderboard"
                ? "td-segment-active"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            话题热度榜
            <span className="rounded-full bg-indigo-500/15 px-1.5 py-0.2 text-[10px] font-bold tabular-nums text-indigo-300">
              {snapshot.topics.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab("wall")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === "wall"
                ? "td-segment-active"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            平台爆款素材墙 & 频道蒸馏
            <span className="rounded-full bg-slate-800/80 px-1.5 py-0.2 text-[10px] font-bold tabular-nums text-slate-300">
              {snapshot.stats.total_items}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab("runs")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === "runs"
                ? "td-segment-active"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            调用账单
            <span className="rounded-full bg-slate-800/80 px-1.5 py-0.2 font-mono text-[10px] font-semibold text-slate-300">
              ${snapshot.stats.total_cost_usd.toFixed(4)}
            </span>
          </button>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/70 px-3 py-1 text-[11px] text-slate-400">
          <Sparkles className="h-3 w-3 text-indigo-400" />
          <span>蒸馏模式：</span>
          <span className="font-semibold text-slate-200">
            {snapshot.distill_mode === "llm"
              ? "ClipPulse AI 深度蒸馏"
              : snapshot.distill_mode === "monid_gemini"
                ? "Monid Gemini"
                : snapshot.is_sample
                  ? "示例演示"
                  : "本地智能聚类"}
          </span>
        </div>
      </div>

      {/* TAB 1: 2-Column Topic Heat Leaderboard + Detail Panel */}
      {subTab === "leaderboard" && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Left: 话题热度榜 */}
          <div className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
                  <TrendingUp className="h-3.5 w-3.5" />
                </span>
                话题热度榜
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["all", "全部"],
                    ["rising", "还在涨"],
                    ["video", "适合视频"],
                    ["sponsor", "商单可借势"],
                    ["undone", "没做过的"],
                  ] as Array<[LeaderboardFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition active:scale-[0.97] ${
                      filter === key
                        ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/25"
                        : "border border-slate-800/90 bg-slate-900/70 text-slate-400 hover:border-indigo-500/35 hover:text-slate-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              {filteredTopics.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 p-10 text-center text-xs text-slate-400">
                  当前筛选条件下暂无话题，试试切换到「全部」或重新采集。
                </div>
              ) : (
                filteredTopics.map((topic) => {
                  const active = selectedTopic?.id === topic.id;
                  const rankBadgeClass =
                    topic.rank === 1
                      ? "bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-sm shadow-amber-500/30 td-solid-badge"
                      : topic.rank === 2
                        ? "bg-gradient-to-br from-slate-400 to-slate-500 text-white td-solid-badge"
                        : topic.rank === 3
                          ? "bg-gradient-to-br from-amber-600 to-amber-700 text-white td-solid-badge"
                          : "bg-slate-800/80 text-slate-300";
                  return (
                    <div
                      key={topic.id}
                      onClick={() => setSelectedTopicId(topic.id)}
                      className={`group relative cursor-pointer overflow-hidden rounded-2xl border p-3.5 transition duration-200 ${
                        active
                          ? "border-indigo-500/70 bg-indigo-500/10 shadow-md shadow-indigo-500/10"
                          : "td-surface hover:-translate-y-px hover:border-indigo-500/35"
                      } ${topic.done ? "opacity-65" : ""}`}
                    >
                      {active && (
                        <div className="absolute inset-y-2.5 left-0 w-1 rounded-r-full bg-gradient-to-b from-indigo-500 to-cyan-400" />
                      )}
                      <div className="flex items-center gap-3">
                        {/* Rank + Delta */}
                        <div className="flex w-8 shrink-0 flex-col items-center gap-1">
                          <div
                            className={`flex h-7 w-7 items-center justify-center rounded-xl text-xs font-extrabold tabular-nums ${rankBadgeClass}`}
                          >
                            {topic.rank}
                          </div>
                          <div
                            className={`text-[10px] font-bold ${
                              topic.rank_delta.startsWith("↑")
                                ? "text-emerald-400"
                                : topic.rank_delta.startsWith("↓")
                                  ? "text-rose-400"
                                  : topic.rank_delta === "新"
                                    ? "text-indigo-400"
                                    : "text-slate-500"
                            }`}
                          >
                            {topic.rank_delta}
                          </div>
                        </div>

                        {/* Title + Badges + Heat bar */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-bold text-white transition group-hover:text-indigo-300">
                              {topic.title}
                            </span>
                            {topic.done && (
                              <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                已做过
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                                topic.signal_tone === "hot"
                                  ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs td-solid-badge"
                                  : topic.signal_tone === "blue"
                                    ? "border border-cyan-500/25 bg-cyan-500/12 text-cyan-300"
                                    : "border border-amber-500/25 bg-amber-500/12 text-amber-300"
                              }`}
                            >
                              <Zap className="h-2.5 w-2.5" />
                              {topic.signal_label}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                topic.trend_status === "rising"
                                  ? "border border-emerald-500/25 bg-emerald-500/12 text-emerald-300"
                                  : "bg-slate-800/80 text-slate-400"
                              }`}
                            >
                              {topic.trend_label}
                            </span>
                            <span className="rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                              # {topic.category}
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/80">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-400 transition-all duration-300"
                              style={{ width: `${Math.max(8, topic.heat_ratio)}%` }}
                            />
                          </div>
                        </div>

                        {/* Metrics */}
                        <div className="hidden shrink-0 items-center gap-3.5 text-right tabular-nums sm:flex">
                          <div>
                            <div className="text-xs font-bold text-white">{fmtCompact(topic.views)}</div>
                            <div className="text-[10px] text-slate-400">阅读</div>
                          </div>
                          <div>
                            <div className="text-xs font-bold text-white">{fmtCompact(topic.collects)}</div>
                            <div className="text-[10px] text-slate-400">收藏</div>
                          </div>
                          <div className="w-10">
                            <div className="text-xs font-bold text-white">{topic.creators_count}</div>
                            <div className="text-[10px] text-slate-400">人在发</div>
                          </div>
                        </div>

                        {/* 6-Platform Matrix */}
                        <div className="hidden shrink-0 items-center gap-1 md:flex">
                          {PLATFORM_MATRIX.map((pm) => {
                            const has = topic.platforms.includes(pm.key);
                            return (
                              <span
                                key={pm.key}
                                title={pm.label}
                                className={`flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-bold transition ${
                                  has
                                    ? `${pm.activeClass} shadow-xs`
                                    : "bg-slate-800/60 text-slate-500/80"
                                }`}
                              >
                                {pm.short}
                              </span>
                            );
                          })}
                        </div>

                        {/* Heat Score */}
                        <div className="w-12 shrink-0 text-right">
                          <div className="text-base font-extrabold tabular-nums text-indigo-300">
                            {topic.heat_score}
                          </div>
                          <div className="text-[9px] font-medium text-slate-500">热度</div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: #N 详情面板 */}
          <div className="lg:col-span-5">
            {selectedTopic ? (
              <div className="td-surface sticky top-5 space-y-4 rounded-2xl p-5">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5 inline-flex shrink-0 items-center rounded-lg bg-indigo-500/15 px-2 py-0.5 text-xs font-extrabold tabular-nums text-indigo-300">
                      #{selectedTopic.rank}
                    </span>
                    <h2 className="text-base font-bold leading-snug text-white">
                      {selectedTopic.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleDone(selectedTopic)}
                    className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold transition active:scale-[0.97] ${
                      selectedTopic.done
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-700/80 bg-slate-800/80 text-slate-300 hover:border-indigo-500/40 hover:bg-slate-700"
                    }`}
                  >
                    {selectedTopic.done ? "✓ 已做过" : "标记已做"}
                  </button>
                </div>

                {/* 为什么值得做 */}
                <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3.5 text-xs leading-relaxed text-slate-200">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-indigo-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    为什么值得做
                  </div>
                  <div>{selectedTopic.why_worth}</div>
                </div>

                {/* 代表帖 */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-400">
                    <span>代表帖</span>
                    <span className="text-[10px] font-normal">
                      {selectedTopic.representative_posts.length} 条精选
                    </span>
                  </div>
                  {selectedTopic.representative_posts.length === 0 ? (
                    <div className="text-xs text-slate-500">暂无代表帖摘录</div>
                  ) : (
                    selectedTopic.representative_posts.map((post, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-3 text-xs transition hover:border-indigo-500/35"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-white">{post.author}</span>
                            <span className="text-[11px] tabular-nums text-slate-400">
                              {fmtCompact(post.views)} 阅 · {fmtCompact(post.collects)} 藏
                              {post.hourly_rate ? ` · 每小时 +${fmtCompact(post.hourly_rate)}` : ""}
                            </span>
                            {post.badge && (
                              <span className="rounded-full border border-indigo-500/25 bg-indigo-500/12 px-2 py-0.5 text-[10px] font-semibold text-indigo-300">
                                {post.badge}
                              </span>
                            )}
                          </div>
                          {post.url && (
                            <a
                              href={post.url}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-lg p-1 text-slate-400 transition hover:bg-indigo-500/15 hover:text-indigo-300"
                              title="查看原帖"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                        <p className="mt-1.5 line-clamp-3 leading-relaxed text-slate-300">
                          {post.excerpt}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                {/* 可以从这几个角度写 */}
                <div className="td-box-angles rounded-xl p-3.5">
                  <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-indigo-300">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
                    可以从这几个角度写
                  </div>
                  <div className="space-y-2">
                    {selectedTopic.angles.map((a, idx) => (
                      <div key={idx} className="flex items-start gap-2 text-xs">
                        <span className="shrink-0 rounded-full border border-indigo-500/25 bg-indigo-500/12 px-2 py-0.5 text-[10px] font-bold text-indigo-300">
                          {a.type}
                        </span>
                        <span className="leading-relaxed text-slate-200">{a.content}</span>
                      </div>
                    ))}
                  </div>
                  {selectedTopic.opening_example && (
                    <div className="mt-3 rounded-xl border border-cyan-500/20 bg-slate-900/80 px-3 py-2.5 text-xs leading-relaxed text-slate-200">
                      <span className="font-semibold text-cyan-400">开头示例：</span>
                      {selectedTopic.opening_example}
                    </div>
                  )}
                </div>

                {/* 评论区在追问 */}
                {selectedTopic.audience_questions.length > 0 && (
                  <div className="td-box-questions rounded-xl p-3.5">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
                      <MessageSquare className="h-3.5 w-3.5 text-cyan-400" />
                      评论区在追问
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      {selectedTopic.audience_questions.map((q, idx) => (
                        <li key={idx} className="flex items-center justify-between gap-2">
                          <span>• {q.question}</span>
                          <span className="shrink-0 rounded-full bg-slate-800/80 px-2 py-0.5 text-[10px] tabular-nums text-slate-400">
                            {q.count} 人问
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* 4 Quick Action Buttons + Send to ClipPulse Studio */}
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        ["short_post", "做成小号帖", true],
                        ["long_article", "写大号长文", false],
                        ["video_script", "做视频", false],
                        ["sponsored", "给商单", false],
                      ] as const
                    ).map(([dtype, label, primary]) => (
                      <button
                        key={dtype}
                        type="button"
                        disabled={draftLoading !== null}
                        onClick={() => handleGenerateDraft(selectedTopic, dtype)}
                        className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                          primary
                            ? "bg-indigo-600 text-white shadow-sm shadow-indigo-500/20 hover:bg-indigo-500"
                            : "border border-slate-700/80 bg-slate-800/80 text-slate-200 hover:border-indigo-500/40 hover:bg-slate-700"
                        }`}
                      >
                        {draftLoading === dtype && <Loader2 className="h-3 w-3 animate-spin" />}
                        {label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => sendTopicToClipStudio(selectedTopic)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-indigo-500/20 transition hover:from-indigo-500 hover:via-violet-500 hover:to-cyan-500 active:scale-[0.99]"
                  >
                    <Scissors className="h-3.5 w-3.5" />
                    一键带入 ClipPulse 剪辑工坊制作短视频
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-800 p-10 text-center text-xs text-slate-400">
                点击左侧任意话题查看详情与创作角度
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: 平台爆款素材墙 & 频道蒸馏 (from topic.aigce.com) */}
      {subTab === "wall" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(RAW_PLATFORM_META) as RawPlatformKey[]).map((key) => {
              const items = snapshot.platforms_raw?.[key] ?? [];
              const meta = RAW_PLATFORM_META[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setRawPlatform(key)}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-[0.97] ${
                    rawPlatform === key
                      ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-300 shadow-xs"
                      : "border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${meta.color}`} />
                  {meta.name}
                  <span className="rounded-full bg-slate-800/80 px-1.5 py-0.2 text-[10px] tabular-nums text-slate-300">
                    {items.length}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Channel short-vs-long median comparison (viral-topic-distill Step 2) */}
          {rawPlatform === "ch" && rawItems.length > 0 && (() => {
            const shorts = rawItems.filter((v) => v.dur && v.dur < 400);
            const longs = rawItems.filter((v) => v.dur && v.dur >= 400);
            if (!shorts.length || !longs.length) return null;
            return (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4">
                  <div className="text-2xl font-bold text-white">
                    {fmtCn(median(shorts.map((v) => Number(v.views || 0))))}
                  </div>
                  <div className="mt-1 text-xs text-indigo-200">
                    7 分钟以内短视频（{shorts.length} 条）· 播放中位数
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
                  <div className="text-2xl font-bold text-white">
                    {fmtCn(median(longs.map((v) => Number(v.views || 0))))}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    更长教程/资讯（{longs.length} 条）· 播放中位数
                  </div>
                </div>
              </div>
            );
          })()}

          {rawItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 p-12 text-center text-xs text-slate-400">
              当前平台暂无采集素材。点击右上角「Monid 采集配置」填写对应关键词或账号后即可拉取。
            </div>
          ) : rawPlatform === "rd" || rawPlatform === "x" || rawPlatform === "cm" ? (
            <div className="space-y-2.5">
              {rawItems.map((item, idx) => {
                const thumb = resolveItemThumb(item);
                const isPulling = Boolean(item.url && pullingUrl === item.url);
                const isPulled = Boolean(item.url && pulledUrls[item.url]);
                return (
                  <div
                    key={idx}
                    className="td-surface flex items-center justify-between gap-4 rounded-2xl p-3.5 transition hover:border-indigo-500/40"
                  >
                    {thumb && (
                      <a
                        href={item.url || "#"}
                        target="_blank"
                        rel="noreferrer"
                        className="group relative h-16 w-28 shrink-0 overflow-hidden rounded-xl bg-slate-900"
                      >
                        <img
                          src={thumb}
                          alt={item.title || ""}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition group-hover:opacity-100">
                          <Play className="h-5 w-5 fill-white text-white drop-shadow" />
                        </div>
                      </a>
                    )}
                    <div className="min-w-0 flex-1">
                      <a
                        href={item.url || "#"}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-2 hover:text-indigo-400"
                      >
                        <span className="shrink-0 text-xs font-bold text-indigo-400">#{idx + 1}</span>
                        <span className="truncate text-sm font-semibold text-white">{item.title}</span>
                      </a>
                      <div className="mt-1 text-[11px] text-slate-400">
                        {rawPlatform === "rd"
                          ? `r/${item.sub} · ${item.comments || 0} 评论`
                          : rawPlatform === "x"
                            ? `@${item.u} · ${item.date || ""} · ♥ ${fmtCn(item.likes)}`
                            : `来自：${item.from || ""}`}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5">
                      <div className="text-right">
                        <div className="text-sm font-bold tabular-nums text-white">
                          {fmtCn(rawPlatform === "x" ? item.views : item.likes)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {RAW_PLATFORM_META[rawPlatform].metricLabel}
                        </div>
                      </div>
                      {rawPlatform === "x" && item.url && (
                        <button
                          type="button"
                          disabled={pullingUrl !== null}
                          onClick={() => handlePullRawVideo(item)}
                          title="拉取视频到本地素材库"
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                            isPulled
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                              : "border-slate-700/80 text-slate-300 hover:border-indigo-500/50 hover:text-indigo-300"
                          }`}
                        >
                          {isPulling ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : isPulled ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <Download className="h-3 w-3" />
                          )}
                          {isPulled ? "已拉取" : "拉取"}
                        </button>
                      )}
                      {item.url && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          title="跳转原平台查看"
                          className="rounded-lg border border-slate-700/80 p-1.5 text-slate-400 transition hover:border-indigo-500/50 hover:text-indigo-300"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {rawItems.map((item, idx) => {
                const thumb = resolveItemThumb(item);
                const isPulling = Boolean(item.url && pullingUrl === item.url);
                const isPulled = Boolean(item.url && pulledUrls[item.url]);
                return (
                  <div
                    key={idx}
                    className="td-surface group flex flex-col overflow-hidden rounded-2xl transition duration-200 hover:-translate-y-0.5 hover:border-indigo-500/45"
                  >
                    {/* Clickable Video Cover -> Jump to Original Platform */}
                    <a
                      href={item.url || "#"}
                      target="_blank"
                      rel="noreferrer"
                      className="relative block aspect-video w-full overflow-hidden bg-slate-900"
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={item.title || ""}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-indigo-950/90 via-slate-900 to-slate-950 text-slate-400">
                          <Film className="h-7 w-7 opacity-50" />
                          <span className="mt-1.5 text-[11px] opacity-65">点击前往原平台播放</span>
                        </div>
                      )}
                      {/* Top-left rank badge */}
                      <span className="absolute left-2 top-2 inline-flex h-6 min-w-[24px] items-center justify-center rounded-md bg-black/75 px-1.5 text-xs font-bold tabular-nums text-white backdrop-blur-sm">
                        {idx + 1}
                      </span>
                      {/* Bottom-right duration pill */}
                      {item.dur ? (
                        <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white backdrop-blur-sm">
                          {formatDuration(item.dur)}
                        </span>
                      ) : null}
                      {/* Hover Play Overlay */}
                      <div className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition group-hover:opacity-100">
                        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/65 text-white shadow-lg backdrop-blur-sm">
                          <Play className="ml-0.5 h-5 w-5 fill-white" />
                        </span>
                      </div>
                    </a>

                    {/* Card Body */}
                    <div className="flex flex-1 flex-col justify-between p-3.5">
                      <div>
                        <a
                          href={item.url || "#"}
                          target="_blank"
                          rel="noreferrer"
                          className="line-clamp-2 text-[13px] font-bold leading-snug text-white transition hover:text-indigo-400"
                        >
                          {item.title || "(无标题)"}
                        </a>
                        {item.open && (
                          <div className="mt-2 line-clamp-2 rounded-lg border border-cyan-500/20 bg-cyan-500/10 px-2 py-1.5 text-[11px] leading-relaxed text-cyan-200">
                            <span className="font-semibold">开头：</span>
                            {item.open}
                          </div>
                        )}
                        {(rawPlatform === "xhs" || rawPlatform === "dy") && (
                          <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
                            <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-slate-300">
                              赞 {fmtCn(item.likes)}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 ${
                                Number(item.collects || 0) > Number(item.likes || 0)
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : "bg-slate-800/80 text-slate-300"
                              }`}
                            >
                              藏 {fmtCn(item.collects)}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 ${
                                Number(item.comments || 0) > Number(item.likes || 0)
                                  ? "bg-orange-500/20 text-orange-300"
                                  : "bg-slate-800/80 text-slate-300"
                              }`}
                            >
                              评 {fmtCn(item.comments)}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800/70 pt-2.5 text-xs">
                        <div className="min-w-0 truncate">
                          <span className="font-bold tabular-nums text-white">
                            {fmtCn(rawPlatform === "xhs" || rawPlatform === "dy" ? item.likes : item.views)}
                          </span>{" "}
                          <span className="text-[11px] text-slate-400">
                            {RAW_PLATFORM_META[rawPlatform].metricLabel}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="max-w-[82px] truncate text-[11px] tabular-nums text-slate-400">
                            {item.date || item.ch || ""}
                          </span>
                          {item.url && (
                            <button
                              type="button"
                              disabled={pullingUrl !== null}
                              onClick={() => handlePullRawVideo(item)}
                              title="下载视频到本地素材库（支持剪辑/拆解）"
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium transition ${
                                isPulled
                                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                  : "border-slate-700/80 text-slate-300 hover:border-indigo-500/50 hover:text-indigo-300"
                              }`}
                            >
                              {isPulling ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : isPulled ? (
                                <Check className="h-3 w-3" />
                              ) : (
                                <Download className="h-3 w-3" />
                              )}
                              {isPulled ? "已拉" : "拉取"}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: 调用账单 */}
      {subTab === "runs" && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-semibold text-white">Monid 接口调用记录与账单</div>
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span>总调用 {snapshot.stats.total_calls} 次</span>
              <span>失败 {snapshot.stats.failed_calls} 次</span>
              <span className="font-semibold text-emerald-300">
                合计花费 ${snapshot.stats.total_cost_usd.toFixed(5)}
              </span>
            </div>
          </div>
          {snapshot.runs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-400">
              当前为示例数据，未发起真实外部接口调用。填写 Monid Key 并点击「开始多平台搜集」后，每次调用与明细费用将实时记录在这里。
            </div>
          ) : (
            <div className="space-y-1.5">
              {snapshot.runs.map((r, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className={r.ok ? "text-emerald-400" : "text-rose-400"}>
                      {r.ok ? "✓" : "✗"}
                    </span>
                    <span className="font-medium text-slate-200">{r.label}</span>
                    <span className="text-[11px] text-slate-500">
                      {r.provider} {r.endpoint}
                    </span>
                  </div>
                  <div className="text-right">
                    {r.ok ? (
                      <span className="font-mono text-emerald-300">${r.cost.toFixed(5)}</span>
                    ) : (
                      <span className="text-rose-300">{r.error}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Quick Draft Result Modal */}
      {draftResult && (
        <div
          onClick={() => setDraftResult(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-orange-500/20 px-2 py-0.5 text-[11px] font-semibold text-orange-300">
                    {draftResult.draft_label}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {draftResult.mode === "llm" ? "AI 生成" : "本地模板引擎生成"}
                  </span>
                </div>
                <div className="mt-1 text-sm font-bold text-white">{draftResult.title}</div>
              </div>
              <button
                type="button"
                onClick={() => setDraftResult(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto whitespace-pre-wrap p-5 text-xs leading-relaxed text-slate-200">
              {draftResult.content}
            </div>
            <div className="flex items-center justify-between border-t border-slate-800 px-5 py-3">
              {selectedTopic && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftResult(null);
                    sendTopicToClipStudio(selectedTopic);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <Scissors className="h-3.5 w-3.5" />
                  发送到剪辑工坊
                </button>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(draftResult.content);
                    setCopiedDraft(true);
                    setTimeout(() => setCopiedDraft(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  {copiedDraft ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedDraft ? "已复制" : "复制全文"}
                </button>
                <button
                  type="button"
                  onClick={() => setDraftResult(null)}
                  className="rounded-xl border border-slate-700 px-3.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                >
                  关闭
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
