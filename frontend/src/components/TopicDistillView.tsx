import { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Flame,
  KeyRound,
  Layers,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { api } from "../api";
import type {
  DistilledTopicItem,
  HotTrendItem,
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

const PLATFORM_MATRIX: Array<{ key: string; short: string; label: string }> = [
  { key: "x", short: "X", label: "X (Twitter)" },
  { key: "yt", short: "Y", label: "YouTube" },
  { key: "tt", short: "T", label: "TikTok" },
  { key: "rd", short: "R", label: "Reddit" },
  { key: "xhs", short: "小", label: "小红书" },
  { key: "dy", short: "抖", label: "抖音" },
];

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
  const [distilling, setDistilling] = useState(false);
  const [savingCfg, setSavingCfg] = useState(false);
  const [checkingBal, setCheckingBal] = useState(false);
  const [balanceMsg, setBalanceMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [toast, setToast] = useState("");

  const [showConfigDrawer, setShowConfigDrawer] = useState(false);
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
    await persistConfig(updated);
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

  async function handleCollect() {
    if (!config) return;
    const updated: TopicDistillConfig = {
      ...config,
      track_keywords: splitTags(kwText),
      reddit_subreddits: splitTags(rdText),
      xhs_keywords: splitTags(xhsText),
      douyin_keywords: splitTags(dyText),
    };
    if (!updated.monid_api_key.trim()) {
      setShowConfigDrawer(true);
      setErrorMsg("请先在下方配置面板中填写 Monid API Key，或点击「加载示例」体验完整工作台。");
      return;
    }
    setCollecting(true);
    setErrorMsg("");
    try {
      const snap = await api.collectTopics(updated);
      setConfig(updated);
      setPlanEst(snap.plan_estimate);
      setSnapshot(snap);
      if (snap.topics.length > 0) setSelectedTopicId(snap.topics[0].id);
      showToast(`采集完成：共获取 ${snap.stats.total_items} 条跨平台数据`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "多平台采集失败");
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
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-amber-400" />
        正在加载今日爆款选题工作台...
      </div>
    );
  }

  const rawItems = snapshot.platforms_raw?.[rawPlatform] ?? [];

  return (
    <div className="space-y-5">
      {/* Top Header & Platform Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-bold tracking-tight text-white">今日爆款选题</h1>
          <span className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200">
            {snapshot.version_label}
          </span>
          {snapshot.is_sample && (
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
              示例数据 · 接入 Monid Key 即可拉取实时榜单
            </span>
          )}
          <div className="hidden flex-wrap items-center gap-1.5 xl:flex">
            {snapshot.platform_cards.map((p) => (
              <span
                key={p.key}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/80 px-2.5 py-0.5 text-[11px] text-slate-300"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    p.connected
                      ? p.badge_tone === "free"
                        ? "bg-emerald-400"
                        : "bg-amber-400"
                      : "bg-slate-500"
                  }`}
                />
                {p.name} {p.connected ? (p.badge_tone === "free" ? "免费" : "已接") : "未接"}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowConfigDrawer((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
              showConfigDrawer
                ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Monid 采集配置
          </button>
          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            示例数据
          </button>
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
          >
            <Copy className="h-3.5 w-3.5" />
            复制 Markdown
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            导出 JSON
          </button>
        </div>
      </div>

      {toast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {toast}
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg("")} className="rounded p-0.5 hover:bg-rose-500/20">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Collapsible Monid & Multi-Platform Collection Drawer */}
      {showConfigDrawer && (
        <div className="rounded-2xl border border-amber-500/30 bg-slate-900/90 p-5 shadow-lg">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <KeyRound className="h-4 w-4 text-amber-400" />
                Monid 多平台数据采集配置（参照 viral-topic-distill）
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                YouTube / TikTok / Reddit 走 Monid 免费接口（每小时 50 次）；X / 小红书 / 抖音按次付费，留空则不调用。Key 仅保存在本地 SQLite。
              </p>
            </div>
            <a
              href="https://app.monid.ai/access/api-keys"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-amber-400 hover:underline"
            >
              获取 Monid Key <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Monid API Key</label>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={config.monid_api_key}
                  onChange={(e) => setConfig({ ...config, monid_api_key: e.target.value })}
                  placeholder="monid_live_..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCheckBalance}
                  disabled={checkingBal}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-slate-200 hover:bg-slate-700"
                >
                  {checkingBal ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wallet className="h-3.5 w-3.5" />}
                  查余额
                </button>
              </div>
              {balanceMsg && <div className="text-[11px] text-amber-300">{balanceMsg}</div>}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">
                赛道关键词（免费 · YouTube + TikTok）
              </label>
              <input
                type="text"
                value={kwText}
                onChange={(e) => setKwText(e.target.value)}
                placeholder="AI video, AI agent, Qwen4"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">YouTube 对标频道</label>
                <input
                  type="text"
                  value={config.youtube_channel}
                  onChange={(e) => setConfig({ ...config, youtube_channel: e.target.value })}
                  placeholder="@TheoreticallyMedia"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-300">Reddit 社区</label>
                <input
                  type="text"
                  value={rdText}
                  onChange={(e) => setRdText(e.target.value)}
                  placeholder="aivideo, LocalLLaMA"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">
                小红书关键词 <span className="text-amber-400">（约 $0.01/个 · 可留空）</span>
              </label>
              <input
                type="text"
                value={xhsText}
                onChange={(e) => setXhsText(e.target.value)}
                placeholder="AI视频教程"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">
                抖音关键词 <span className="text-amber-400">（$0.01/个 · 可留空）</span>
              </label>
              <input
                type="text"
                value={dyText}
                onChange={(e) => setDyText(e.target.value)}
                placeholder="AI剪辑工作流"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="flex items-end justify-between gap-2">
              <div className="flex items-center gap-3">
                <select
                  value={config.tiktok_range}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      tiktok_range: e.target.value as "this-week" | "this-month" | "",
                    })
                  }
                  className="rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                >
                  <option value="this-week">TikTok 近一周</option>
                  <option value="this-month">TikTok 近一月</option>
                  <option value="">TikTok 不限</option>
                </select>
                <label className="flex items-center gap-1.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={config.deep_read}
                    onChange={(e) => setConfig({ ...config, deep_read: e.target.checked })}
                    className="rounded accent-amber-500"
                  />
                  读字幕与热评
                </label>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleSaveDrawerConfig}
                  disabled={savingCfg}
                  className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  保存
                </button>
                <button
                  type="button"
                  onClick={handleCollect}
                  disabled={collecting}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-3.5 py-2 text-xs font-semibold text-white shadow-md hover:from-amber-400 hover:to-orange-500 disabled:opacity-60"
                >
                  {collecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  {collecting ? "采集中..." : "开始多平台搜集"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Positioning + Benchmark Accounts + Output Quota + Primary CTA Bar (Matches Screenshot) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* 我的定位 */}
          <div className="min-w-[200px] flex-1">
            <div className="mb-1.5 text-[11px] font-medium text-slate-400">我的定位</div>
            <div className="flex flex-wrap items-center gap-1.5">
              {config.positioning_tags.map((tag) => (
                <span
                  key={tag}
                  className="group inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200"
                >
                  {tag}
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
                    className="opacity-50 hover:text-rose-400 hover:opacity-100"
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
                  className="inline-flex items-center gap-1"
                >
                  <input
                    autoFocus
                    value={newPosTag}
                    onChange={(e) => setNewPosTag(e.target.value)}
                    onBlur={() => setAddingPos(false)}
                    placeholder="输入定位..."
                    className="w-24 rounded-lg border border-amber-500/50 bg-slate-950 px-2 py-0.5 text-xs text-white focus:outline-none"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingPos(true)}
                  className="inline-flex items-center gap-0.5 rounded-lg border border-dashed border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:border-amber-500/50 hover:text-amber-300"
                >
                  <Plus className="h-3 w-3" /> 添加
                </button>
              )}
            </div>
          </div>

          {/* 对标账号 */}
          <div className="min-w-[200px] flex-1">
            <div className="mb-1.5 text-[11px] font-medium text-slate-400">对标账号（X）</div>
            <div className="flex flex-wrap items-center gap-1.5">
              {config.benchmark_accounts.map((acc) => (
                <span
                  key={acc}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200"
                >
                  {acc.startsWith("@") ? acc : `@${acc}`}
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
                    className="opacity-50 hover:text-rose-400 hover:opacity-100"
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
                >
                  <input
                    autoFocus
                    value={newBenchAcc}
                    onChange={(e) => setNewBenchAcc(e.target.value)}
                    onBlur={() => setAddingBench(false)}
                    placeholder="@handle"
                    className="w-24 rounded-lg border border-amber-500/50 bg-slate-950 px-2 py-0.5 text-xs text-white focus:outline-none"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingBench(true)}
                  className="inline-flex items-center gap-0.5 rounded-lg border border-dashed border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:border-amber-500/50 hover:text-amber-300"
                >
                  <Plus className="h-3 w-3" /> 添加
                </button>
              )}
            </div>
          </div>

          {/* 这次要出 */}
          <div>
            <div className="mb-1.5 text-[11px] font-medium text-slate-400">这次要出</div>
            <div className="flex items-center gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2.5 py-1 text-slate-200">
                小号
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={config.quota_short_posts}
                  onChange={(e) =>
                    persistConfig({ ...config, quota_short_posts: Number(e.target.value) || 0 }, true)
                  }
                  className="w-8 bg-transparent text-center font-semibold text-amber-300 focus:outline-none"
                />
                帖
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2.5 py-1 text-slate-200">
                大号长文
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={config.quota_long_articles}
                  onChange={(e) =>
                    persistConfig({ ...config, quota_long_articles: Number(e.target.value) || 0 }, true)
                  }
                  className="w-7 bg-transparent text-center font-semibold text-amber-300 focus:outline-none"
                />
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2.5 py-1 text-slate-200">
                视频
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={config.quota_videos}
                  onChange={(e) =>
                    persistConfig({ ...config, quota_videos: Number(e.target.value) || 0 }, true)
                  }
                  className="w-7 bg-transparent text-center font-semibold text-amber-300 focus:outline-none"
                />
              </span>
            </div>
          </div>

          {/* Primary CTA: 出选题 */}
          <div className="flex flex-col items-end">
            <button
              type="button"
              onClick={() => handleDistill(false)}
              disabled={distilling}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-orange-500/25 transition hover:from-orange-400 hover:to-amber-400 disabled:opacity-60"
            >
              {distilling ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {distilling ? "正在蒸馏选题..." : "出选题"}
            </button>
            <div className="mt-1 text-[11px] text-slate-400">
              免费 {planEst.free_calls} 次 · 付费 {planEst.paid_calls} 次 · 约 ${planEst.estimated_usd.toFixed(2)}
            </div>
          </div>
        </div>
      </div>

      {/* 6-Platform Metric Cards Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {snapshot.platform_cards.map((card) => {
          const isDashed = !card.connected;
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
              className={`group rounded-2xl p-3.5 text-left transition ${
                isDashed
                  ? "border border-dashed border-slate-700/80 bg-slate-900/40 hover:border-amber-500/50"
                  : "border border-slate-800 bg-slate-900/85 hover:border-amber-500/50 hover:bg-slate-900"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-slate-200">{card.name}</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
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
              <div className="mt-2 text-2xl font-bold tracking-tight text-white">{card.metric}</div>
              <div className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-400">
                {card.sub}
              </div>
            </button>
          );
        })}
      </div>

      {/* Sub-view Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab("leaderboard")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === "leaderboard"
                ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
                : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            话题热度榜 ({snapshot.topics.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("wall")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === "wall"
                ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
                : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            平台爆款素材墙 & 频道蒸馏 ({snapshot.stats.total_items})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("runs")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === "runs"
                ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
                : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            调用账单 (${snapshot.stats.total_cost_usd.toFixed(4)})
          </button>
        </div>

        <div className="text-[11px] text-slate-400">
          蒸馏模式：
          <span className="font-medium text-slate-200">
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
                <TrendingUp className="h-4 w-4 text-orange-400" />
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
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      filter === key
                        ? "bg-slate-100 text-slate-900 shadow-sm"
                        : "border border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              {filteredTopics.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-800 p-10 text-center text-xs text-slate-400">
                  当前筛选条件下暂无话题，试试切换到「全部」或重新采集。
                </div>
              ) : (
                filteredTopics.map((topic) => {
                  const active = selectedTopic?.id === topic.id;
                  return (
                    <div
                      key={topic.id}
                      onClick={() => setSelectedTopicId(topic.id)}
                      className={`cursor-pointer rounded-2xl border p-3.5 transition ${
                        active
                          ? "border-orange-500/70 bg-orange-500/10 shadow-md shadow-orange-500/10"
                          : "border-slate-800/90 bg-slate-900/70 hover:border-slate-700 hover:bg-slate-900"
                      } ${topic.done ? "opacity-65" : ""}`}
                    >
                      <div className="flex items-center gap-3">
                        {/* Rank + Delta */}
                        <div className="w-7 shrink-0 text-center">
                          <div className="text-base font-bold text-white">{topic.rank}</div>
                          <div
                            className={`text-[10px] font-semibold ${
                              topic.rank_delta.startsWith("↑")
                                ? "text-emerald-400"
                                : topic.rank_delta.startsWith("↓")
                                  ? "text-rose-400"
                                  : topic.rank_delta === "新"
                                    ? "text-orange-400"
                                    : "text-slate-500"
                            }`}
                          >
                            {topic.rank_delta}
                          </div>
                        </div>

                        {/* Title + Badges + Heat bar */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-bold text-white">
                              {topic.title}
                            </span>
                            {topic.done && (
                              <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                                已做过
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                                topic.signal_tone === "hot"
                                  ? "bg-orange-500 text-white"
                                  : topic.signal_tone === "blue"
                                    ? "bg-sky-500/20 text-sky-300"
                                    : "bg-amber-500/20 text-amber-300"
                              }`}
                            >
                              {topic.signal_label}
                            </span>
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                                topic.trend_status === "rising"
                                  ? "bg-emerald-500/15 text-emerald-300"
                                  : "bg-slate-800 text-slate-400"
                              }`}
                            >
                              {topic.trend_label}
                            </span>
                            <span className="text-[11px] text-slate-400">{topic.category}</span>
                          </div>
                          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-orange-500 to-amber-400"
                              style={{ width: `${Math.max(8, topic.heat_ratio)}%` }}
                            />
                          </div>
                        </div>

                        {/* Metrics */}
                        <div className="hidden shrink-0 items-center gap-4 text-right sm:flex">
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
                        <div className="hidden shrink-0 items-center gap-0.5 md:flex">
                          {PLATFORM_MATRIX.map((pm) => {
                            const has = topic.platforms.includes(pm.key);
                            return (
                              <span
                                key={pm.key}
                                title={pm.label}
                                className={`flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold ${
                                  has
                                    ? "bg-slate-100 text-slate-900"
                                    : "bg-slate-800/70 text-slate-600"
                                }`}
                              >
                                {pm.short}
                              </span>
                            );
                          })}
                        </div>

                        {/* Heat Score */}
                        <div className="w-12 shrink-0 text-right text-base font-extrabold text-orange-400">
                          {topic.heat_score}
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
              <div className="sticky top-5 space-y-4 rounded-2xl border border-slate-800 bg-slate-900/85 p-5 shadow-xl">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base font-bold text-white">
                    #{selectedTopic.rank} 详情：{selectedTopic.title}
                  </h2>
                  <button
                    type="button"
                    onClick={() => handleToggleDone(selectedTopic)}
                    className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                      selectedTopic.done
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700"
                    }`}
                  >
                    {selectedTopic.done ? "✓ 已做过" : "标记已做"}
                  </button>
                </div>

                {/* 为什么值得做 */}
                <div className="rounded-xl border-l-4 border-orange-500 bg-orange-500/10 p-3.5 text-xs leading-relaxed text-slate-200">
                  <span className="font-bold text-orange-300">为什么值得做：</span>
                  {selectedTopic.why_worth}
                </div>

                {/* 代表帖 */}
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-slate-400">代表帖</div>
                  {selectedTopic.representative_posts.length === 0 ? (
                    <div className="text-xs text-slate-500">暂无代表帖摘录</div>
                  ) : (
                    selectedTopic.representative_posts.map((post, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-white">{post.author}</span>
                            <span className="text-[11px] text-slate-400">
                              {fmtCompact(post.views)} 阅 · {fmtCompact(post.collects)} 藏
                              {post.hourly_rate ? ` · 每小时 +${fmtCompact(post.hourly_rate)}` : ""}
                            </span>
                            {post.badge && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                                {post.badge}
                              </span>
                            )}
                          </div>
                          {post.url && (
                            <a
                              href={post.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-slate-400 hover:text-amber-300"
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
                <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-950/40 p-3.5">
                  <div className="mb-2.5 text-xs font-semibold text-slate-300">
                    可以从这几个角度写
                  </div>
                  <div className="space-y-2">
                    {selectedTopic.angles.map((a, idx) => (
                      <div key={idx} className="flex items-start gap-2 text-xs">
                        <span className="shrink-0 rounded bg-orange-500/20 px-1.5 py-0.5 text-[10px] font-bold text-orange-300">
                          {a.type}
                        </span>
                        <span className="text-slate-200">{a.content}</span>
                      </div>
                    ))}
                  </div>
                  {selectedTopic.opening_example && (
                    <div className="mt-3 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs text-slate-200">
                      <span className="font-semibold text-amber-300">开头示例：</span>
                      {selectedTopic.opening_example}
                    </div>
                  )}
                </div>

                {/* 评论区在追问 */}
                {selectedTopic.audience_questions.length > 0 && (
                  <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-950/40 p-3.5">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                      <MessageSquare className="h-3.5 w-3.5 text-cyan-400" />
                      评论区在追问
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      {selectedTopic.audience_questions.map((q, idx) => (
                        <li key={idx} className="flex items-center justify-between gap-2">
                          <span>• {q.question}</span>
                          <span className="shrink-0 text-[11px] text-slate-400">
                            （{q.count} 人问）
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
                        className={`inline-flex items-center justify-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                          primary
                            ? "bg-slate-100 text-slate-900 hover:bg-white"
                            : "border border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700"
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
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-4 py-2 text-xs font-semibold text-white shadow-md hover:from-indigo-500 hover:to-cyan-500"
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
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                    rawPlatform === key
                      ? "border-amber-500/60 bg-amber-500/15 text-amber-300"
                      : "border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${meta.color}`} />
                  {meta.name}
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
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
            <div className="space-y-2">
              {rawItems.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/75 p-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-amber-400">#{idx + 1}</span>
                      <span className="truncate text-sm font-medium text-white">{item.title}</span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      {rawPlatform === "rd"
                        ? `r/${item.sub} · ${item.comments || 0} 评论`
                        : rawPlatform === "x"
                          ? `@${item.u} · ${item.date || ""} · ♥ ${fmtCn(item.likes)}`
                          : `来自：${item.from || ""}`}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <div className="text-right">
                      <div className="text-sm font-bold text-white">
                        {fmtCn(rawPlatform === "x" ? item.views : item.likes)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {RAW_PLATFORM_META[rawPlatform].metricLabel}
                      </div>
                    </div>
                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:text-white"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {rawItems.map((item, idx) => (
                <div
                  key={idx}
                  className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-4 transition hover:border-slate-700"
                >
                  <div>
                    <div className="mb-2 flex items-center justify-between text-[11px]">
                      <span className="rounded bg-slate-800 px-2 py-0.5 font-bold text-amber-300">
                        #{idx + 1}
                      </span>
                      <div className="flex items-center gap-2 text-slate-400">
                        {item.dur ? (
                          <span className="inline-flex items-center gap-1">
                            <Film className="h-3 w-3" />
                            {formatDuration(item.dur)}
                          </span>
                        ) : null}
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            className="hover:text-amber-300"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                    <div className="line-clamp-2 text-sm font-semibold text-white">
                      {item.title || "(无标题)"}
                    </div>
                    {item.open && (
                      <div className="mt-2 rounded-lg border border-cyan-500/20 bg-cyan-500/10 p-2 text-[11px] leading-relaxed text-cyan-200">
                        <span className="font-semibold">开头字幕：</span>
                        {item.open}
                      </div>
                    )}
                    {(rawPlatform === "xhs" || rawPlatform === "dy") && (
                      <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
                          赞 {fmtCn(item.likes)}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 ${
                            Number(item.collects || 0) > Number(item.likes || 0)
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          藏 {fmtCn(item.collects)}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 ${
                            Number(item.comments || 0) > Number(item.likes || 0)
                              ? "bg-orange-500/20 text-orange-300"
                              : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          评 {fmtCn(item.comments)}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5 text-xs">
                    <span className="font-bold text-amber-300">
                      {fmtCn(rawPlatform === "xhs" || rawPlatform === "dy" ? item.likes : item.views)}{" "}
                      <span className="font-normal text-slate-400">
                        {RAW_PLATFORM_META[rawPlatform].metricLabel}
                      </span>
                    </span>
                    <span className="truncate text-[11px] text-slate-400">
                      {item.ch || item.date || ""}
                    </span>
                  </div>
                </div>
              ))}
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
