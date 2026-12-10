import { useEffect, useState } from "react";
import {
  Flame,
  LayoutGrid,
  Sparkles,
  Scissors,
  BookMarked,
  Settings,
  Upload,
  Link2,
  Search,
  Heart,
  Bookmark,
  Share2,
  Trash2,
  Film,
  TrendingUp,
  Monitor,
  Globe,
  FolderOpen,
  Radar,
  Play,
  X,
  Sun,
  Moon,
  Pencil,
  RotateCcw,
  Wand2,
} from "lucide-react";
import { api } from "./api";
import type {
  DashboardData,
  EditJobItem,
  HotTrendItem,
  RecipeItem,
  VideoAnalysisResult,
  VideoItem,
} from "./types";
import { ImportModal } from "./components/ImportModal";
import { AnalyzerView } from "./components/AnalyzerView";
import { StudioView } from "./components/StudioView";
import { RecipesView } from "./components/RecipesView";
import { SettingsView } from "./components/SettingsView";
import { RadarView } from "./components/RadarView";
import { AIDirectorView } from "./components/AIDirectorView";

type NavKey = "hub" | "radar" | "ai_edit" | "analyzer" | "studio" | "recipes" | "settings";

function formatNumber(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}w`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

export default function App() {
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      return localStorage.getItem("clip-pulse-theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  const [nav, setNav] = useState<NavKey>("radar");

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "light") {
      root.classList.remove("dark");
      root.classList.add("light");
    } else {
      root.classList.remove("light");
      root.classList.add("dark");
    }
    try {
      localStorage.setItem("clip-pulse-theme", theme);
    } catch {
      // ignore
    }
  }, [theme]);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [recipes, setRecipes] = useState<RecipeItem[]>([]);
  const [jobs, setJobs] = useState<EditJobItem[]>([]);
  const [platformFilter, setPlatformFilter] = useState<"all" | "douyin" | "xiaohongshu">("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("viral_score");
  const [importModal, setImportModal] = useState<"upload" | "link" | null>(null);

  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);
  const [studioVideoId, setStudioVideoId] = useState<string | null>(null);
  const [studioAnalysis, setStudioAnalysis] = useState<VideoAnalysisResult | null>(null);
  const [studioRecipe, setStudioRecipe] = useState<RecipeItem | null>(null);
  const [studioTrend, setStudioTrend] = useState<HotTrendItem | null>(null);
  const [previewVideo, setPreviewVideo] = useState<VideoItem | null>(null);
  const [editingVideo, setEditingVideo] = useState<VideoItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editAuthor, setEditAuthor] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editTags, setEditTags] = useState("");
  const [restoringSamples, setRestoringSamples] = useState(false);
  const [backendError, setBackendError] = useState("");

  async function refreshAll() {
    try {
      setBackendError("");
      const [dash, vids, recs, jobList] = await Promise.all([
        api.getDashboard(),
        api.listVideos({
          platform: platformFilter,
          search: search.trim() || undefined,
          sort_by: sortBy,
        }),
        api.listRecipes(),
        api.listEditJobs(),
      ]);
      setDashboard(dash);
      setVideos(vids);
      setRecipes(recs);
      setJobs(jobList);
      if (!selectedVideoId && vids.length > 0) {
        setSelectedVideoId(vids[0].id);
      }
    } catch (err) {
      setBackendError(
        err instanceof Error
          ? `${err.message}（请确认后端服务已运行在 127.0.0.1:8095）`
          : "无法连接后端服务"
      );
    }
  }

  useEffect(() => {
    refreshAll();
  }, [platformFilter, sortBy]);

  useEffect(() => {
    const timer = setTimeout(() => {
      api
        .listVideos({
          platform: platformFilter,
          search: search.trim() || undefined,
          sort_by: sortBy,
        })
        .then(setVideos)
        .catch(() => {});
    }, 240);
    return () => clearTimeout(timer);
  }, [search]);

  function openAnalyzer(video: VideoItem) {
    setSelectedVideoId(video.id);
    setNav("analyzer");
  }

  function openStudio(video: VideoItem, analysis: VideoAnalysisResult | null = null) {
    setStudioVideoId(video.id);
    setStudioAnalysis(analysis);
    setNav("studio");
  }

  async function handleDeleteVideo(videoId: string) {
    await api.deleteVideo(videoId);
    refreshAll();
  }

  async function handleRestoreSamples() {
    setRestoringSamples(true);
    try {
      await api.restoreSamples();
      await refreshAll();
    } finally {
      setRestoringSamples(false);
    }
  }

  function openEditVideo(v: VideoItem) {
    setEditingVideo(v);
    setEditTitle(v.title);
    setEditAuthor(v.author);
    setEditCategory(v.category);
    setEditTags(v.tags.join(", "));
  }

  async function saveEditVideo(e: React.FormEvent) {
    e.preventDefault();
    if (!editingVideo) return;
    await api.updateVideo(editingVideo.id, {
      title: editTitle.trim(),
      author: editAuthor.trim(),
      category: editCategory.trim(),
      tags: editTags
        .replace("，", ",")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    });
    setEditingVideo(null);
    refreshAll();
  }

  const navItems: Array<{ key: NavKey; label: string; icon: React.ReactNode }> = [
    { key: "radar", label: "实时热门与搜热", icon: <Radar className="h-4 w-4" /> },
    { key: "ai_edit", label: "AI 智能剪辑", icon: <Wand2 className="h-4 w-4" /> },
    { key: "studio", label: "自动剪辑工坊", icon: <Scissors className="h-4 w-4" /> },
    { key: "hub", label: "聚合素材库", icon: <LayoutGrid className="h-4 w-4" /> },
    { key: "analyzer", label: "AI 爆款拆解", icon: <Sparkles className="h-4 w-4" /> },
    { key: "recipes", label: "剪辑配方库", icon: <BookMarked className="h-4 w-4" /> },
    { key: "settings", label: "AI 引擎设置", icon: <Settings className="h-4 w-4" /> },
  ];

  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-100">
      {/* Sidebar */}
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-slate-800/80 bg-slate-950/90 px-4 py-5">
        <div className="mb-7 flex items-center gap-2.5 px-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 shadow-lg shadow-indigo-500/25">
            <Flame className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-white">ClipPulse</div>
            <div className="text-[11px] text-slate-400">抖音 · 小红书分析剪辑台</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1">
          {navItems.map((item) => (
            <button
              key={item.key}
              onClick={() => setNav(item.key)}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                nav === item.key
                  ? "bg-indigo-600/20 text-indigo-300 shadow-inner ring-1 ring-indigo-500/30"
                  : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-200">工作台状态</span>
            <span
              className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                window.clipPulseDesktop?.isDesktop
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-cyan-500/15 text-cyan-300"
              }`}
            >
              {window.clipPulseDesktop?.isDesktop ? (
                <>
                  <Monitor className="h-3 w-3" /> 桌面端
                </>
              ) : (
                <>
                  <Globe className="h-3 w-3" /> PC 网页端
                </>
              )}
            </span>
          </div>
          <div className="mt-2 space-y-1 text-slate-400">
            <div className="flex justify-between">
              <span>素材总数</span>
              <span className="font-semibold text-white">{dashboard?.stats.total_videos ?? 0}</span>
            </div>
            <div className="flex justify-between">
              <span>已拆解分析</span>
              <span className="font-semibold text-indigo-300">{dashboard?.stats.analyzed_count ?? 0}</span>
            </div>
            <div className="flex justify-between">
              <span>自动成片</span>
              <span className="font-semibold text-emerald-400">{dashboard?.stats.exports_count ?? 0}</span>
            </div>
          </div>

          {window.clipPulseDesktop?.isDesktop && (
            <div className="mt-3 grid grid-cols-2 gap-1.5 border-t border-slate-800 pt-2.5">
              <button
                type="button"
                onClick={() => window.clipPulseDesktop?.openExportsFolder()}
                className="flex items-center justify-center gap-1 rounded-lg bg-slate-800 py-1.5 text-[11px] text-slate-200 hover:bg-slate-700"
              >
                <FolderOpen className="h-3 w-3 text-amber-400" />
                导出目录
              </button>
              <button
                type="button"
                onClick={() => window.clipPulseDesktop?.openInBrowser()}
                className="flex items-center justify-center gap-1 rounded-lg bg-slate-800 py-1.5 text-[11px] text-slate-200 hover:bg-slate-700"
              >
                <Globe className="h-3 w-3 text-cyan-400" />
                浏览器版
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-6 py-6 lg:px-8">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {nav === "hub" && "抖音 & 小红书爆款聚合素材库"}
              {nav === "radar" && "双平台热门自动捕获 & 关键词搜热"}
              {nav === "ai_edit" && "AI 智能剪辑 · 一句话导演成片"}
              {nav === "analyzer" && "AI 视频爆款结构拆解"}
              {nav === "studio" && "自动剪辑工坊 · 可视化三栏工作台"}
              {nav === "recipes" && "可复用爆款剪辑配方库"}
              {nav === "settings" && "AI 大模型引擎设置"}
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {nav === "hub" && "统一管理双平台爆款素材与本地视频，一键拆解结构并进入自动剪辑"}
              {nav === "radar" && "自动同步抖音实时热榜与小红书热门爆款，输入任意关键词实时抓取高热相关视频并一键入库"}
              {nav === "ai_edit" && "丢入原始素材并输入一句话需求，AI 自动挑高光、排镜、配乐并输出完整剪辑决策单与 MP4 成片"}
              {nav === "analyzer" && "结合 FFmpeg 镜头/静音探测与 AI 拆解，精准提取黄金前 3 秒与二创脚本"}
              {nav === "studio" && "可视化挑选 8 种转场、6 种中文花字与 6 套音乐，中间大画布实时所见即所得预览"}
              {nav === "recipes" && "将跑通的爆款剪辑节奏沉淀为团队模板，随时套用到新素材"}
              {nav === "settings" && "支持 OpenAI / Gemini / DeepSeek 兼容协议，未配置时自动使用本地引擎兜底"}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              title={theme === "dark" ? "切换到浅色主题" : "切换到暗色主题"}
              className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-indigo-500/60 hover:bg-slate-800"
            >
              {theme === "dark" ? (
                <>
                  <Sun className="h-4 w-4 text-amber-400" />
                  浅色模式
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-indigo-500" />
                  暗色模式
                </>
              )}
            </button>
            <button
              onClick={() => setImportModal("link")}
              className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-indigo-500/60 hover:bg-slate-800"
            >
              <Link2 className="h-4 w-4 text-cyan-400" />
              粘贴分享链接
            </button>
            <button
              onClick={() => setImportModal("upload")}
              className="flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:bg-indigo-500"
            >
              <Upload className="h-4 w-4" />
              上传本地视频
            </button>
          </div>
        </header>

        {backendError && (
          <div className="mb-6 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
            {backendError}
          </div>
        )}

        {nav === "hub" && (
          <div className="space-y-6">
            {/* KPI strip */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="text-xs text-slate-400">聚合视频总数</div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-white">
                    {dashboard?.stats.total_videos ?? videos.length}
                  </span>
                  <span className="text-xs text-slate-400">
                    抖音 {dashboard?.stats.douyin_count ?? 0} · 小红书 {dashboard?.stats.xiaohongshu_count ?? 0}
                  </span>
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="text-xs text-slate-400">平均爆款评分</div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-indigo-400">
                    {dashboard?.stats.avg_viral_score ?? 0}
                  </span>
                  <span className="flex items-center gap-0.5 text-xs text-emerald-400">
                    <TrendingUp className="h-3.5 w-3.5" /> 优质样本
                  </span>
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="text-xs text-slate-400">平均综合互动率</div>
                <div className="mt-1.5 text-2xl font-bold text-cyan-400">
                  {dashboard?.stats.avg_engagement_rate ?? 0}%
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="text-xs text-slate-400">自动剪辑成片数</div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-emerald-400">
                    {dashboard?.stats.exports_count ?? jobs.length}
                  </span>
                  <span className="text-xs text-slate-400">
                    可用配方 {dashboard?.stats.recipes_count ?? recipes.length} 个
                  </span>
                </div>
              </div>
            </div>

            {/* Filter bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5">
              <div className="flex items-center gap-1.5">
                {[
                  { id: "all", label: "全部平台" },
                  { id: "douyin", label: "抖音 Douyin" },
                  { id: "xiaohongshu", label: "小红书 XHS" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setPlatformFilter(tab.id as "all" | "douyin" | "xiaohongshu")}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                      platformFilter === tab.id
                        ? "bg-indigo-600 text-white"
                        : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜索标题、作者或话题标签..."
                    className="w-56 rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200"
                >
                  <option value="viral_score">按爆款评分排序</option>
                  <option value="engagement">按互动率排序</option>
                  <option value="likes">按点赞量排序</option>
                  <option value="created_at">按入库时间排序</option>
                </select>
                <button
                  type="button"
                  disabled={restoringSamples}
                  onClick={handleRestoreSamples}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300 hover:border-indigo-500/60"
                >
                  <RotateCcw className={`h-3.5 w-3.5 ${restoringSamples ? "animate-spin" : ""}`} />
                  恢复示例素材
                </button>
              </div>
            </div>

            {videos.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 px-6 py-16 text-center">
                <Film className="mx-auto mb-3 h-10 w-10 text-slate-600" />
                <div className="text-sm font-semibold text-white">当前素材库为空</div>
                <p className="mt-1 text-xs text-slate-400">
                  你可以上传本地视频、粘贴分享链接，或一键恢复内置双平台演示素材体验全流程。
                </p>
                <button
                  type="button"
                  disabled={restoringSamples}
                  onClick={handleRestoreSamples}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  一键恢复 4 条演示素材
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {videos.map((v) => (
                <div
                  key={v.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/70 transition hover:border-indigo-500/50"
                >
                  <div
                    onClick={() => v.video_url && setPreviewVideo(v)}
                    className={`relative aspect-video w-full overflow-hidden bg-slate-950 ${
                      v.video_url ? "cursor-pointer" : ""
                    }`}
                  >
                    {v.thumbnail_url ? (
                      <img
                        src={v.thumbnail_url}
                        alt={v.title}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-slate-700">
                        <Film className="h-10 w-10" />
                      </div>
                    )}
                    {v.video_url && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/20 transition group-hover:bg-black/40">
                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-600/90 text-white shadow-xl backdrop-blur-sm transition group-hover:scale-110">
                          <Play className="ml-0.5 h-5 w-5 fill-current" />
                        </div>
                      </div>
                    )}
                    <div className="absolute left-3 top-3 flex items-center gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-md ${
                          v.platform === "douyin"
                            ? "bg-cyan-500/85 text-slate-950"
                            : "bg-rose-500/90 text-white"
                        }`}
                      >
                        {v.platform === "douyin" ? "抖音" : "小红书"}
                      </span>
                      {v.has_analysis && (
                        <span className="rounded-full bg-indigo-600/90 px-2 py-0.5 text-[10px] font-medium text-white">
                          已拆解
                        </span>
                      )}
                    </div>
                    <div className="absolute right-3 top-3 rounded-lg bg-black/70 px-2 py-0.5 text-xs font-bold text-amber-400 backdrop-blur-md">
                      爆款 {v.viral_score}
                    </div>
                    <div className="absolute bottom-2.5 right-3 rounded bg-black/70 px-1.5 py-0.5 text-[11px] text-slate-200">
                      {v.duration.toFixed(1)}s · {v.width}×{v.height}
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>@{v.author}</span>
                        <span>{v.category}</span>
                      </div>
                      <h3 className="mt-1.5 line-clamp-2 text-sm font-semibold leading-snug text-white">
                        {v.title}
                      </h3>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {v.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-md bg-slate-800/90 px-2 py-0.5 text-[11px] text-slate-300"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 space-y-3">
                      <div className="flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs text-slate-400">
                        <span className="flex items-center gap-1">
                          <Heart className="h-3.5 w-3.5 text-rose-400" />
                          {formatNumber(v.metrics.likes)}
                        </span>
                        <span className="flex items-center gap-1">
                          <Bookmark className="h-3.5 w-3.5 text-amber-400" />
                          {formatNumber(v.metrics.collects)}
                        </span>
                        <span className="flex items-center gap-1">
                          <Share2 className="h-3.5 w-3.5 text-cyan-400" />
                          {formatNumber(v.metrics.shares)}
                        </span>
                        <span className="font-medium text-emerald-400">{v.engagement_rate}%</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => openAnalyzer(v)}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600/20 py-2 text-xs font-medium text-indigo-300 transition hover:bg-indigo-600 hover:text-white"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          智能拆解
                        </button>
                        {v.video_url ? (
                          <button
                            onClick={() => openStudio(v, null)}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 py-2 text-xs font-medium text-emerald-300 transition hover:bg-emerald-600 hover:text-white"
                          >
                            <Scissors className="h-3.5 w-3.5" />
                            自动剪辑
                          </button>
                        ) : (
                          <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 py-2 text-xs font-medium text-amber-300 transition hover:bg-amber-500/20">
                            <Upload className="h-3.5 w-3.5" />
                            关联视频
                            <input
                              type="file"
                              accept="video/*"
                              className="hidden"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                await api.attachMedia(v.id, f);
                                refreshAll();
                              }}
                            />
                          </label>
                        )}
                        <button
                          onClick={() => openEditVideo(v)}
                          title="编辑素材信息"
                          className="rounded-xl border border-slate-800 p-2 text-slate-400 transition hover:border-indigo-500/40 hover:text-indigo-300"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteVideo(v.id)}
                          title="删除素材"
                          className="rounded-xl border border-slate-800 p-2 text-slate-500 transition hover:border-rose-500/40 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            )}
          </div>
        )}

        {nav === "radar" && (
          <RadarView
            onImportedToLibrary={(video, goAnalyze) => {
              refreshAll();
              if (goAnalyze) {
                setSelectedVideoId(video.id);
                setNav("analyzer");
              }
            }}
            onUseTrendForEdit={(trend) => {
              setStudioTrend(trend);
              setStudioVideoId(null);
              setStudioAnalysis(null);
              setStudioRecipe(null);
              setNav("studio");
            }}
          />
        )}

        {nav === "ai_edit" && (
          <AIDirectorView
            jobs={jobs}
            onJobCreated={(job) => {
              setJobs((prev) => [job, ...prev]);
              refreshAll();
            }}
          />
        )}

        {nav === "analyzer" && (
          <AnalyzerView
            videos={videos}
            selectedVideoId={selectedVideoId}
            onSelectVideo={setSelectedVideoId}
            onVideoUpdated={(updated) => {
              setVideos((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
              refreshAll();
            }}
            onSendToStudio={(video, analysis) => openStudio(video, analysis)}
            onOpenSettings={() => setNav("settings")}
          />
        )}

        {nav === "studio" && (
          <StudioView
            videos={videos}
            recipes={recipes}
            jobs={jobs}
            initialVideoId={studioVideoId}
            initialAnalysis={studioAnalysis}
            initialRecipe={studioRecipe}
            initialTrend={studioTrend}
            onClearTrend={() => setStudioTrend(null)}
            onJobsCreated={(newJobs) => {
              setJobs((prev) => [...newJobs, ...prev]);
              refreshAll();
            }}
            onJobDeleted={(jobId) => {
              setJobs((prev) => prev.filter((j) => j.id !== jobId));
              refreshAll();
            }}
            onFailedJobsCleared={() => {
              setJobs((prev) => prev.filter((j) => j.status !== "failed"));
              refreshAll();
            }}
          />
        )}

        {nav === "recipes" && (
          <RecipesView
            recipes={recipes}
            onRecipeCreated={(r) => {
              setRecipes((prev) => [r, ...prev]);
              refreshAll();
            }}
            onRecipeUpdated={(updated) => {
              setRecipes((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
              refreshAll();
            }}
            onRecipeDeleted={(id) => {
              setRecipes((prev) => prev.filter((r) => r.id !== id));
              refreshAll();
            }}
            onUseRecipe={(r) => {
              setStudioRecipe(r);
              setStudioTrend(null);
              setNav("studio");
            }}
          />
        )}

        {nav === "settings" && <SettingsView />}
      </main>

      {importModal && (
        <ImportModal
          initialTab={importModal}
          onClose={() => setImportModal(null)}
          onSuccess={(created) => {
            setImportModal(null);
            setSelectedVideoId(created.id);
            refreshAll();
          }}
        />
      )}

      {editingVideo && (
        <div
          onClick={() => setEditingVideo(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={saveEditVideo}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">编辑素材信息</h3>
              <button
                type="button"
                onClick={() => setEditingVideo(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">视频标题</label>
              <input
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">作者</label>
                <input
                  value={editAuthor}
                  onChange={(e) => setEditAuthor(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">赛道分类</label>
                <input
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">话题标签（逗号分隔）</label>
              <input
                value={editTags}
                onChange={(e) => setEditTags(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingVideo(null)}
                className="rounded-lg border border-slate-700 px-4 py-1.5 text-xs text-slate-300"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                保存修改
              </button>
            </div>
          </form>
        </div>
      )}

      {previewVideo && (
        <div
          onClick={() => setPreviewVideo(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
              <div className="min-w-0 pr-4">
                <div className="truncate text-sm font-semibold text-white">{previewVideo.title}</div>
                <div className="text-xs text-slate-400">
                  @{previewVideo.author} · {previewVideo.duration.toFixed(1)}s · {previewVideo.width}×{previewVideo.height}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewVideo(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="bg-black">
              <video
                key={previewVideo.id}
                src={previewVideo.video_url}
                controls
                autoPlay
                playsInline
                className="max-h-[70vh] w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
