import { useEffect, useState } from "react";
import {
  Flame,
  Search,
  RefreshCw,
  Plus,
  X,
  ExternalLink,
  Download,
  Sparkles,
  Loader2,
  Radar,
  Clock,
  CheckCircle2,
  Scissors,
  Play,
} from "lucide-react";
import { api } from "../api";
import type { HotTrendItem, PlatformType, RadarConfig, VideoItem, WatchKeywordItem } from "../types";

interface RadarViewProps {
  onImportedToLibrary: (video: VideoItem, goAnalyze?: boolean) => void;
  onUseTrendForEdit: (item: HotTrendItem) => void;
}

function formatHotValue(v: number): string {
  if (v >= 10000) return `${(v / 10000).toFixed(1)}万`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return String(v);
}

const XHS_COVER_PALETTES = [
  "from-rose-500 to-pink-500",
  "from-orange-400 to-rose-500",
  "from-fuchsia-500 to-purple-600",
  "from-amber-400 to-orange-500",
  "from-emerald-400 to-teal-500",
  "from-indigo-500 to-violet-500",
];

function sourceLabel(src: string): string {
  if (src === "douyin_billboard" || src === "douyin_billboard_match") return "抖音实时热榜";
  if (src === "douyin_public_index") return "抖音公开索引";
  if (src === "xhs_live_billboard") return "小红书实时热榜";
  if (src === "xhs_niche_hot") return "小红书高频选题";
  if (src === "xhs_public_index") return "小红书公开索引";
  return "热点雷达";
}

export function RadarView({ onImportedToLibrary, onUseTrendForEdit }: RadarViewProps) {
  const [config, setConfig] = useState<RadarConfig>({
    auto_capture_enabled: true,
    interval_minutes: 30,
    last_sync_at: "",
  });
  const [douyinHot, setDouyinHot] = useState<HotTrendItem[]>([]);
  const [xhsHot, setXhsHot] = useState<HotTrendItem[]>([]);
  const [watchlist, setWatchlist] = useState<WatchKeywordItem[]>([]);

  const [keyword, setKeyword] = useState("");
  const [searchPlatform, setSearchPlatform] = useState<"all" | PlatformType>("all");
  const [minHeat, setMinHeat] = useState<number>(70);
  const [searchResults, setSearchResults] = useState<HotTrendItem[]>([]);
  const [lastSearchedKw, setLastSearchedKw] = useState("");

  const [loadingHot, setLoadingHot] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [batchRefreshing, setBatchRefreshing] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [importedIds, setImportedIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");

  async function loadInitial() {
    setLoadingHot(true);
    setError("");
    try {
      const [hotData, kwList] = await Promise.all([api.getRadarHot(), api.listWatchKeywords()]);
      setConfig(hotData.config);
      setDouyinHot(hotData.douyin);
      setXhsHot(hotData.xiaohongshu);
      setWatchlist(kwList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载热点数据失败");
    } finally {
      setLoadingHot(false);
    }
  }

  useEffect(() => {
    loadInitial();
  }, []);

  async function handleSyncHot() {
    setSyncing(true);
    setError("");
    try {
      await api.syncRadarHot();
      const hotData = await api.getRadarHot();
      setConfig(hotData.config);
      setDouyinHot(hotData.douyin);
      setXhsHot(hotData.xiaohongshu);
    } catch (err) {
      setError(err instanceof Error ? err.message : "同步双平台热门失败");
    } finally {
      setSyncing(false);
    }
  }

  async function runKeywordSearch(kwOverride?: string, platOverride?: "all" | PlatformType) {
    const targetKw = (kwOverride ?? keyword).trim();
    const targetPlat = platOverride ?? searchPlatform;
    if (!targetKw) return;
    setKeyword(targetKw);
    setSearching(true);
    setError("");
    try {
      const res = await api.searchRadarKeyword({
        keyword: targetKw,
        platform: targetPlat,
        min_heat: minHeat,
        limit: 16,
      });
      setSearchResults(res.items);
      setLastSearchedKw(res.keyword);
    } catch (err) {
      setError(err instanceof Error ? err.message : "关键词抓取失败");
    } finally {
      setSearching(false);
    }
  }

  async function handleAddWatchKeyword() {
    const kw = keyword.trim();
    if (!kw) return;
    try {
      const added = await api.addWatchKeyword(kw, searchPlatform);
      setWatchlist((prev) => (prev.some((x) => x.id === added.id) ? prev : [added, ...prev]));
    } catch {
      // ignore
    }
  }

  async function handleDeleteWatchKeyword(id: string) {
    await api.deleteWatchKeyword(id);
    setWatchlist((prev) => prev.filter((x) => x.id !== id));
  }

  async function handleToggleAutoCapture() {
    const updated = await api.updateRadarConfig({
      ...config,
      auto_capture_enabled: !config.auto_capture_enabled,
    });
    setConfig(updated);
  }

  async function handleChangeInterval(minutes: number) {
    const updated = await api.updateRadarConfig({
      ...config,
      interval_minutes: minutes,
    });
    setConfig(updated);
  }

  async function handleBatchRefreshWatchlist() {
    setBatchRefreshing(true);
    setError("");
    try {
      const res = await api.refreshAllWatchlist();
      setSearchResults(res.items);
      setLastSearchedKw(`全部监控词 (${res.keywords_refreshed} 个)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "批量刷新监控词失败");
    } finally {
      setBatchRefreshing(false);
    }
  }

  async function handleImport(item: HotTrendItem, goAnalyze = false) {
    setImportingId(item.id);
    try {
      const created = await api.importRadarItem(item);
      setImportedIds((prev) => ({ ...prev, [item.id]: true }));
      onImportedToLibrary(created, goAnalyze);
    } catch (err) {
      setError(err instanceof Error ? err.message : "入库失败");
    } finally {
      setImportingId(null);
    }
  }

  function openTrendVideo(item: HotTrendItem) {
    if (!item.url) return;
    if (window.clipPulseDesktop?.openVideoWindow) {
      window.clipPulseDesktop.openVideoWindow(item.url, item.title);
    } else {
      window.open(item.url, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <div className="space-y-6">
      {/* Keyword Hot Video Search Engine */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Radar className="h-4 w-4 text-cyan-400" />
            关键词实时抓取高热度视频（抖音 + 小红书）
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={config.auto_capture_enabled}
                onChange={handleToggleAutoCapture}
                className="accent-indigo-500"
              />
              后台自动捕获
            </label>
            <select
              value={config.interval_minutes}
              onChange={(e) => handleChangeInterval(Number(e.target.value))}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
            >
              <option value={15}>每 15 分钟</option>
              <option value={30}>每 30 分钟</option>
              <option value={60}>每 60 分钟</option>
            </select>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runKeywordSearch();
          }}
          className="flex flex-wrap items-center gap-2.5"
        >
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="输入任意赛道或关键词，如：减脂餐、AI工具、桌面改造、租房改造..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-9 pr-3 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <select
            value={searchPlatform}
            onChange={(e) => setSearchPlatform(e.target.value as "all" | PlatformType)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-slate-200"
          >
            <option value="all">双平台（抖音 + 小红书）</option>
            <option value="douyin">仅抖音 Douyin</option>
            <option value="xiaohongshu">仅小红书 XHS</option>
          </select>

          <select
            value={minHeat}
            onChange={(e) => setMinHeat(Number(e.target.value))}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-xs text-slate-200"
          >
            <option value={0}>全部热度</option>
            <option value={75}>热度 75+（优质）</option>
            <option value={85}>热度 85+（高热爆款）</option>
          </select>

          <button
            type="submit"
            disabled={searching || !keyword.trim()}
            className="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 hover:bg-indigo-500 disabled:opacity-60"
          >
            {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            抓取热门视频
          </button>

          <button
            type="button"
            onClick={handleAddWatchKeyword}
            disabled={!keyword.trim()}
            className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:border-indigo-500/50 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            加入监控词
          </button>
        </form>

        {/* Watchlist chips */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-500">快捷监控词：</span>
            {watchlist.map((w) => (
              <div
                key={w.id}
                className="flex items-center gap-1 rounded-full border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-300"
              >
                <button
                  type="button"
                  onClick={() => runKeywordSearch(w.keyword, w.platform)}
                  className="hover:text-indigo-300"
                >
                  #{w.keyword}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteWatchKeyword(w.id)}
                  className="ml-0.5 text-slate-600 hover:text-rose-400"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
          {watchlist.length > 0 && (
            <button
              type="button"
              disabled={batchRefreshing}
              onClick={handleBatchRefreshWatchlist}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-cyan-300 hover:border-cyan-500/50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${batchRefreshing ? "animate-spin" : ""}`} />
              {batchRefreshing ? "正在批量抓取..." : "一键抓取全部监控词"}
            </button>
          )}
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* Keyword search results */}
        {lastSearchedKw && (
          <div className="mt-5 border-t border-slate-800 pt-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-xs font-semibold text-white">
                关键词「<span className="text-cyan-300">{lastSearchedKw}</span>」实时捕获结果（共{" "}
                {searchResults.length} 条高热视频/笔记）
              </div>
              <button
                type="button"
                onClick={() => {
                  setLastSearchedKw("");
                  setSearchResults([]);
                }}
                className="text-xs text-slate-500 hover:text-slate-300"
              >
                收起结果
              </button>
            </div>

            {searchResults.length === 0 ? (
              <div className="rounded-xl bg-slate-950/70 py-8 text-center text-xs text-slate-500">
                当前热度门槛下未抓取到结果，可尝试调低最低热度或更换更通用的关键词。
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {searchResults.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 transition hover:border-indigo-500/40"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              item.platform === "douyin"
                                ? "bg-cyan-500/20 text-cyan-300"
                                : "bg-rose-500/20 text-rose-300"
                            }`}
                          >
                            {item.platform === "douyin" ? "抖音" : "小红书"}
                          </span>
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                            {sourceLabel(item.source_type)}
                          </span>
                          {item.tag_label && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                              {item.tag_label}
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-bold text-amber-400">
                          热度 {item.heat_score}
                        </span>
                      </div>

                      <h4 className="mt-2 line-clamp-2 text-sm font-medium text-white">
                        {item.title}
                      </h4>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-400">{item.description}</p>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5">
                      <button
                        type="button"
                        onClick={() => openTrendVideo(item)}
                        className="flex items-center gap-1 text-xs font-medium text-cyan-400 hover:underline"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        {window.clipPulseDesktop?.isDesktop ? "窗口播放" : "播放原视频"}
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onUseTrendForEdit(item)}
                          className="flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-600 hover:text-white"
                        >
                          <Scissors className="h-3.5 w-3.5" />
                          套用开剪
                        </button>
                        <button
                          type="button"
                          disabled={importingId === item.id}
                          onClick={() => handleImport(item, false)}
                          className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:border-indigo-500"
                        >
                          {importedIds[item.id] ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          {importedIds[item.id] ? "已入库" : "入库"}
                        </button>
                        <button
                          type="button"
                          disabled={importingId === item.id}
                          onClick={() => handleImport(item, true)}
                          className="flex items-center gap-1 rounded-lg bg-indigo-600/20 px-2.5 py-1 text-xs font-medium text-indigo-300 hover:bg-indigo-600 hover:text-white"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          拆解
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Dual-Platform Live Hot Billboards */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Flame className="h-4 w-4 text-amber-400" />
          双平台实时热门捕获榜
          {config.last_sync_at && (
            <span className="flex items-center gap-1 text-xs font-normal text-slate-500">
              <Clock className="h-3.5 w-3.5" />
              最近同步：{new Date(config.last_sync_at).toLocaleTimeString()}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleSyncHot}
          disabled={syncing || loadingHot}
          className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-indigo-500/60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin text-indigo-400" : ""}`} />
          {syncing ? "正在实时同步..." : "立即同步双平台热门"}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Douyin Live Hot List */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm font-semibold text-cyan-300">
              抖音实时热榜 Top {douyinHot.length}
            </span>
            <span className="text-[11px] text-slate-500">来源：抖音公开热搜榜</span>
          </div>

          {loadingHot ? (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> 正在捕获抖音热榜...
            </div>
          ) : (
            <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
              {douyinHot.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/70 px-3 py-2.5 transition hover:border-cyan-500/40"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                        item.rank_pos <= 3
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {item.rank_pos}
                    </span>

                    {/* Real Douyin Hot Cover Thumbnail (Click to Play) */}
                    <button
                      type="button"
                      onClick={() => openTrendVideo(item)}
                      title="点击播放热搜视频"
                      className="group relative h-11 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-800 bg-slate-900"
                    >
                      {item.cover_url ? (
                        <img
                          src={item.cover_url}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-slate-600">
                          <Play className="h-4 w-4" />
                        </div>
                      )}
                      <div className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-85 transition group-hover:bg-black/50 group-hover:opacity-100">
                        <Play className="h-3.5 w-3.5 fill-white text-white" />
                      </div>
                    </button>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openTrendVideo(item)}
                          className="truncate text-left text-xs font-medium text-white hover:text-cyan-300"
                        >
                          {item.title}
                        </button>
                        {item.tag_label && (
                          <span className="shrink-0 whitespace-nowrap rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                            {item.tag_label}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        热度 {formatHotValue(item.hot_value)} · 关联视频 {item.video_count} 条
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openTrendVideo(item)}
                      className="flex items-center gap-1 rounded-lg bg-cyan-500/15 px-2 py-1 text-[11px] font-medium text-cyan-300 hover:bg-cyan-600 hover:text-white"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      播放
                    </button>
                    <button
                      type="button"
                      onClick={() => onUseTrendForEdit(item)}
                      className="rounded-lg bg-emerald-500/20 px-2 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-600 hover:text-white"
                    >
                      套用开剪
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Xiaohongshu Live Hot List */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm font-semibold text-rose-300">
              小红书热门爆款捕获 ({xhsHot.length})
            </span>
            <span className="text-[11px] text-slate-500">来源：小红书公开热点索引</span>
          </div>

          {loadingHot ? (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> 正在捕获小红书热门...
            </div>
          ) : (
            <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
              {xhsHot.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/70 px-3 py-2.5 transition hover:border-rose-500/40"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold ${
                        item.rank_pos <= 3
                          ? "bg-rose-500/20 text-rose-300"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {item.rank_pos || idx + 1}
                    </span>

                    {/* Styled visual cover thumbnail (auto-uses real cover_url if available) */}
                    <button
                      type="button"
                      onClick={() => openTrendVideo(item)}
                      title="点击播放查看小红书热门笔记"
                      className={`group relative flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-800 bg-gradient-to-br ${
                        XHS_COVER_PALETTES[idx % XHS_COVER_PALETTES.length]
                      }`}
                    >
                      {item.cover_url ? (
                        <img
                          src={item.cover_url}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                      ) : (
                        <span className="select-none text-base font-black text-white/35">
                          {item.title.slice(0, 1)}
                        </span>
                      )}
                      <div className="absolute inset-0 flex items-center justify-center bg-black/20 transition group-hover:bg-black/40">
                        <Play className="h-3.5 w-3.5 fill-white text-white drop-shadow" />
                      </div>
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openTrendVideo(item)}
                          className="truncate text-left text-xs font-medium text-white hover:text-rose-300"
                        >
                          {item.title}
                        </button>
                        {item.tag_label && (
                          <span className="shrink-0 whitespace-nowrap rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                            {item.tag_label}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        热度 {item.heat_score} · {item.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openTrendVideo(item)}
                      className="flex items-center gap-1 rounded-lg bg-rose-500/15 px-2 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-600 hover:text-white"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      播放
                    </button>
                    <button
                      type="button"
                      onClick={() => onUseTrendForEdit(item)}
                      className="rounded-lg bg-emerald-500/20 px-2 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-600 hover:text-white"
                    >
                      套用开剪
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
