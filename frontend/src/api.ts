import type {
  AIDirectorPlan,
  AISettings,
  AspectRatioType,
  BgmPresetType,
  DashboardData,
  EditClipSegment,
  EditJobItem,
  HotTrendItem,
  OverlayStyleType,
  PlatformType,
  RadarConfig,
  RecipeItem,
  SmartPlansResponse,
  SystemStatus,
  TopicCollectJobStatus,
  TopicDistillConfig,
  TopicDistillSnapshot,
  TopicDraftResult,
  TopicPlanEstimate,
  TransitionType,
  VideoAnalysisResult,
  VideoItem,
  WatchKeywordItem,
} from "./types";

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  if (!res.ok) {
    let msg = `请求失败 (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) msg = String(data.detail);
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getDashboard: () => request<DashboardData>("/api/dashboard"),

  listVideos: (params?: { platform?: string; search?: string; sort_by?: string }) => {
    const sp = new URLSearchParams();
    if (params?.platform && params.platform !== "all") sp.set("platform", params.platform);
    if (params?.search) sp.set("search", params.search);
    if (params?.sort_by) sp.set("sort_by", params.sort_by);
    const qs = sp.toString();
    return request<VideoItem[]>(`/api/videos${qs ? `?${qs}` : ""}`);
  },

  uploadVideo: (formData: FormData) =>
    request<VideoItem>("/api/videos/upload", {
      method: "POST",
      body: formData,
    }),

  importLink: (payload: {
    share_text: string;
    platform?: PlatformType;
    title?: string;
    author?: string;
    category?: string;
    likes?: number;
    comments?: number;
    shares?: number;
    collects?: number;
    views?: number;
    download_video?: boolean;
  }) =>
    request<VideoItem>("/api/videos/import-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  pullVideoFromUrl: (payload: {
    url: string;
    direct_video_url?: string;
    platform?: string;
    title?: string;
    author?: string;
    category?: string;
    description?: string;
    tags?: string[];
    likes?: number;
    comments?: number;
    shares?: number;
    collects?: number;
    views?: number;
  }) =>
    request<VideoItem>("/api/videos/pull-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  attachMedia: (videoId: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<VideoItem>(`/api/videos/${videoId}/attach-media`, {
      method: "POST",
      body: fd,
    });
  },

  deleteVideo: (videoId: string) =>
    request<{ deleted: boolean }>(`/api/videos/${videoId}`, { method: "DELETE" }),

  restoreSamples: () =>
    request<{ restored: number }>("/api/videos/restore-samples", { method: "POST" }),

  updateVideo: (
    videoId: string,
    payload: {
      title?: string;
      author?: string;
      category?: string;
      tags?: string[];
      likes?: number;
      collects?: number;
      shares?: number;
    }
  ) =>
    request<VideoItem>(`/api/videos/${videoId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  analyzeVideo: (videoId: string, useLlm = true, focus = "综合爆款拆解") =>
    request<VideoAnalysisResult>(`/api/videos/${videoId}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ use_llm: useLlm, focus }),
    }),

  getAnalysis: (videoId: string) =>
    request<VideoAnalysisResult>(`/api/videos/${videoId}/analysis`),

  listRecipes: () => request<RecipeItem[]>("/api/recipes"),

  createRecipe: (payload: {
    name: string;
    platform: PlatformType;
    description: string;
    aspect_ratio: AspectRatioType;
    speed: number;
    remove_silence: boolean;
    hook_seconds: number;
    max_duration: number;
    transition?: TransitionType;
    bgm_preset?: BgmPresetType;
    overlay_style?: OverlayStyleType;
    tags: string[];
  }) =>
    request<RecipeItem>("/api/recipes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  updateRecipe: (
    recipeId: string,
    payload: {
      name: string;
      platform: PlatformType;
      description: string;
      aspect_ratio: AspectRatioType;
      speed: number;
      remove_silence: boolean;
      hook_seconds: number;
      max_duration: number;
      transition?: TransitionType;
      bgm_preset?: BgmPresetType;
      overlay_style?: OverlayStyleType;
      tags: string[];
    }
  ) =>
    request<RecipeItem>(`/api/recipes/${recipeId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deleteRecipe: (recipeId: string) =>
    request<{ deleted: boolean }>(`/api/recipes/${recipeId}`, { method: "DELETE" }),

  getSmartEditPlans: (videoId: string) =>
    request<SmartPlansResponse>(`/api/edit/smart-plans/${videoId}`),

  runAutoEdit: (payload: {
    video_id: string;
    recipe_id?: string | null;
    title: string;
    target_platform: PlatformType;
    aspect_ratio: AspectRatioType;
    speed: number;
    remove_silence: boolean;
    anti_jump_cut: boolean;
    overlay_style: OverlayStyleType;
    headline: string;
    caption: string;
    segments: EditClipSegment[];
  }) =>
    request<EditJobItem>("/api/edit/auto", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  runDualExport: (payload: {
    video_id: string;
    title: string;
    speed: number;
    remove_silence: boolean;
    anti_jump_cut: boolean;
    headline: string;
    caption: string;
    segments: EditClipSegment[];
  }) =>
    request<EditJobItem[]>("/api/edit/dual-export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  runMultiClipEdit: (formData: FormData) =>
    request<EditJobItem>("/api/edit/multi-clip", {
      method: "POST",
      body: formData,
    }),

  runAIDirectorEdit: (formData: FormData) =>
    request<{ job: EditJobItem; plan: AIDirectorPlan }>("/api/edit/ai-director", {
      method: "POST",
      body: formData,
    }),

  listEditJobs: () => request<EditJobItem[]>("/api/edit/jobs"),

  deleteEditJob: (jobId: string) =>
    request<{ deleted: boolean }>(`/api/edit/jobs/${jobId}`, { method: "DELETE" }),

  clearFailedJobs: () =>
    request<{ deleted: number }>("/api/edit/jobs/failed", { method: "DELETE" }),

  getAISettings: () => request<AISettings>("/api/settings/ai"),

  saveAISettings: (payload: AISettings) =>
    request<AISettings>("/api/settings/ai", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  testAISettings: (payload: AISettings) =>
    request<{ ok: boolean; latency_ms: number; message: string }>("/api/settings/ai/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  getSystemStatus: () => request<SystemStatus>("/api/system/status"),

  cleanupExports: () =>
    request<{ failed_jobs_deleted: number; orphan_files_deleted: number }>(
      "/api/system/cleanup-exports",
      { method: "POST" }
    ),

  getRadarHot: () =>
    request<{
      config: RadarConfig;
      douyin: HotTrendItem[];
      xiaohongshu: HotTrendItem[];
    }>("/api/radar/hot"),

  syncRadarHot: () =>
    request<{ douyin_count: number; xiaohongshu_count: number; total: number; synced_at: string }>(
      "/api/radar/sync",
      { method: "POST" }
    ),

  searchRadarKeyword: (payload: {
    keyword: string;
    platform: "all" | PlatformType;
    min_heat: number;
    limit?: number;
  }) =>
    request<{ keyword: string; platform: string; count: number; items: HotTrendItem[] }>(
      "/api/radar/search",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    ),

  listWatchKeywords: () => request<WatchKeywordItem[]>("/api/radar/watchlist"),

  addWatchKeyword: (keyword: string, platform: "all" | PlatformType = "all") =>
    request<WatchKeywordItem>("/api/radar/watchlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keyword, platform }),
    }),

  deleteWatchKeyword: (kwId: string) =>
    request<{ deleted: boolean }>(`/api/radar/watchlist/${kwId}`, { method: "DELETE" }),

  refreshAllWatchlist: () =>
    request<{ keywords_refreshed: number; total_items: number; items: HotTrendItem[] }>(
      "/api/radar/watchlist/refresh-all",
      { method: "POST" }
    ),

  updateRadarConfig: (cfg: RadarConfig) =>
    request<RadarConfig>("/api/radar/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cfg),
    }),

  importRadarItem: (item: HotTrendItem) =>
    request<VideoItem>("/api/radar/import-to-library", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        platform: item.platform,
        title: item.title,
        description: item.description,
        url: item.url,
        keyword: item.keyword,
        hot_value: item.hot_value,
        heat_score: item.heat_score,
        tag_label: item.tag_label,
      }),
    }),

  previewCustomBgm: async (file: File): Promise<Blob> => {
    const fd = new FormData();
    fd.append("bgm_file", file);
    const res = await fetch("/api/edit/bgm/preview", {
      method: "POST",
      body: fd,
    });
    if (!res.ok) {
      let msg = `音乐试听转码失败 (${res.status})`;
      try {
        const data = await res.json();
        if (data?.detail) msg = String(data.detail);
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return res.blob();
  },

  // Viral Topic Distill (爆款选题蒸馏)
  getTopicConfig: () =>
    request<{ config: TopicDistillConfig; plan_estimate: TopicPlanEstimate }>("/api/topics/config"),

  saveTopicConfig: (config: TopicDistillConfig) =>
    request<{ config: TopicDistillConfig; plan_estimate: TopicPlanEstimate }>("/api/topics/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    }),

  checkMonidBalance: (apiKey?: string) =>
    request<{ ok: boolean; balance: number | null; message: string }>("/api/topics/monid/balance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: apiKey }),
    }),

  getTopicSnapshot: () => request<TopicDistillSnapshot>("/api/topics/snapshot"),

  loadTopicSample: () =>
    request<TopicDistillSnapshot>("/api/topics/load-sample", {
      method: "POST",
    }),

  collectTopics: (config?: TopicDistillConfig) =>
    request<TopicDistillSnapshot>("/api/topics/collect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config }),
    }),

  startCollectTopics: (config?: TopicDistillConfig) =>
    request<TopicCollectJobStatus>("/api/topics/collect/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config }),
    }),

  getCollectStatus: (jobId: string) =>
    request<TopicCollectJobStatus>(`/api/topics/collect/status/${encodeURIComponent(jobId)}`),

  distillTopics: (payload?: { use_monid_gemini?: boolean; focus_note?: string }) =>
    request<TopicDistillSnapshot>("/api/topics/distill", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {}),
    }),

  generateTopicDraft: (
    topic_id: string,
    draft_type: "short_post" | "long_article" | "video_script" | "sponsored"
  ) =>
    request<TopicDraftResult>("/api/topics/draft", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic_id, draft_type }),
    }),

  markTopicDone: (topic_id: string, done: boolean) =>
    request<TopicDistillSnapshot>("/api/topics/mark-done", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic_id, done }),
    }),
};
