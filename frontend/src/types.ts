export type PlatformType = "douyin" | "xiaohongshu";
export type AspectRatioType = "original" | "9:16" | "3:4" | "16:9";
export type OverlayStyleType =
  | "none"
  | "douyin_neon"
  | "xhs_editorial"
  | "minimal_gold"
  | "cyber_glitch"
  | "variety_pop"
  | "cinema_sub";
export type TransitionType =
  | "none"
  | "fade"
  | "fadewhite"
  | "fadeblack"
  | "wipeleft"
  | "slideup"
  | "circleopen"
  | "dissolve"
  | "zoomin";
export type BgmPresetType =
  | "none"
  | "upbeat_pop"
  | "chill_lofi"
  | "tech_pulse"
  | "cinematic_epic"
  | "funky_groove"
  | "warm_acoustic";
export type CameraMotionType =
  | "static"
  | "auto_cinematic"
  | "push_in"
  | "pull_out"
  | "pan_right"
  | "pan_left"
  | "tilt_up"
  | "tilt_down"
  | "handheld"
  | "focus_pull"
  | "crash_zoom";

export interface VideoMetrics {
  likes: number;
  comments: number;
  shares: number;
  collects: number;
  views: number;
}

export interface VideoItem {
  id: string;
  platform: PlatformType;
  title: string;
  author: string;
  category: string;
  tags: string[];
  share_url: string;
  description: string;
  metrics: VideoMetrics;
  engagement_rate: number;
  viral_score: number;
  duration: number;
  width: number;
  height: number;
  fps: number;
  video_url: string;
  thumbnail_url: string;
  is_sample: boolean;
  has_analysis: boolean;
  created_at: string;
}

export interface StorySegment {
  id: string;
  stage: string;
  label: string;
  start: number;
  end: number;
  pacing_score: number;
  hook_strength: number;
  visual_note: string;
  script_suggestion: string;
  keep_recommended: boolean;
}

export interface VideoAnalysisResult {
  video_id: string;
  mode: "llm" | "heuristic";
  summary: string;
  viral_score: number;
  hook_score: number;
  pacing_score: number;
  retention_score: number;
  platform_fit_note: string;
  detected_silences: Array<{ start: number; end: number }>;
  scene_cuts: number[];
  segments: StorySegment[];
  rewrite_script: string;
  editing_suggestions: string[];
  created_at: string;
}

export interface RecipeItem {
  id: string;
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
  is_builtin: boolean;
  created_at: string;
}

export interface SystemStatus {
  ffmpeg_bin: string;
  db_size_mb: number;
  uploads_count: number;
  uploads_mb: number;
  exports_count: number;
  exports_mb: number;
  bgm_count: number;
  bgm_mb: number;
}

export interface AIDirectorClipStep {
  clip_index: number;
  filename: string;
  start: number;
  end: number;
  role: string;
  reason: string;
  energy_score: number;
  camera_motion?: CameraMotionType;
  camera_motion_label?: string;
}

export interface AIDirectorPlan {
  mode: "llm" | "local_smart";
  prompt: string;
  target_platform: PlatformType;
  aspect_ratio: AspectRatioType;
  speed: number;
  transition: string;
  bgm_preset: string;
  bgm_mode: string;
  overlay_style: OverlayStyleType;
  camera_motion?: CameraMotionType;
  title: string;
  headline: string;
  caption: string;
  director_note: string;
  clip_plan: AIDirectorClipStep[];
}

export interface EditClipSegment {
  start: number;
  end: number;
  label: string;
  enabled?: boolean;
}

export interface SmartEditPlan {
  id: string;
  name: string;
  tagline: string;
  platform: PlatformType;
  aspect_ratio: AspectRatioType;
  speed: number;
  remove_silence: boolean;
  anti_jump_cut: boolean;
  overlay_style: OverlayStyleType;
  headline: string;
  caption: string;
  predicted_score: number;
  reason: string;
  segments: EditClipSegment[];
}

export interface SmartPlansResponse {
  video_id: string;
  duration: number;
  scene_cuts: number[];
  silences: Array<{ start: number; end: number }>;
  plans: SmartEditPlan[];
}

export interface EditJobItem {
  id: string;
  video_id: string;
  video_title: string;
  recipe_id?: string | null;
  title: string;
  target_platform: PlatformType;
  aspect_ratio: AspectRatioType;
  speed: number;
  status: "queued" | "processing" | "completed" | "failed";
  output_url: string;
  output_duration: number;
  segments_count: number;
  error_message: string;
  created_at: string;
}

export interface DashboardData {
  stats: {
    total_videos: number;
    douyin_count: number;
    xiaohongshu_count: number;
    analyzed_count: number;
    exports_count: number;
    recipes_count: number;
    avg_engagement_rate: number;
    avg_viral_score: number;
  };
  top_videos: VideoItem[];
  recent_jobs: EditJobItem[];
}

export interface AISettings {
  provider_name: string;
  base_url: string;
  api_key: string;
  model: string;
  enabled: boolean;
}

export interface HotTrendItem {
  id: string;
  platform: PlatformType;
  source_type: string;
  keyword: string;
  title: string;
  description: string;
  url: string;
  cover_url: string;
  hot_value: number;
  heat_score: number;
  video_count: number;
  tag_label: string;
  rank_pos: number;
  captured_at: string;
}

export interface RadarConfig {
  auto_capture_enabled: boolean;
  interval_minutes: number;
  last_sync_at: string;
}

export interface WatchKeywordItem {
  id: string;
  keyword: string;
  platform: "all" | PlatformType;
  auto_enabled: boolean;
  last_captured_at: string;
  created_at: string;
}

export interface TopicDistillConfig {
  monid_api_key: string;
  positioning_tags: string[];
  benchmark_accounts: string[];
  track_keywords: string[];
  youtube_channel: string;
  reddit_subreddits: string[];
  tiktok_range: "this-week" | "this-month" | "";
  deep_read: boolean;
  xhs_keywords: string[];
  douyin_keywords: string[];
  quota_short_posts: number;
  quota_long_articles: number;
  quota_videos: number;
}

export interface TopicPlanEstimate {
  free_calls: number;
  paid_calls: number;
  estimated_usd: number;
}

export interface TopicPlatformCard {
  key: "x" | "yt" | "tt" | "rd" | "xhs" | "dy";
  name: string;
  badge: string;
  badge_tone: "connected" | "free" | "paid";
  metric: string;
  sub: string;
  connected: boolean;
}

export interface TopicRepresentativePost {
  author: string;
  platform: string;
  views: number;
  collects: number;
  hourly_rate: number;
  badge: string;
  excerpt: string;
  url: string;
}

export interface TopicAngleItem {
  type: string;
  content: string;
}

export interface TopicAudienceQuestion {
  question: string;
  count: number;
}

export interface DistilledTopicItem {
  id: string;
  rank: number;
  rank_delta: string;
  title: string;
  signal_label: string;
  signal_tone: "hot" | "blue" | "amber";
  trend_status: "rising" | "steady";
  trend_label: string;
  category: string;
  views: number;
  collects: number;
  creators_count: number;
  posts_count: number;
  heat_score: number;
  heat_ratio: number;
  platforms: string[];
  suitable_video: boolean;
  sponsor_friendly: boolean;
  done: boolean;
  why_worth: string;
  representative_posts: TopicRepresentativePost[];
  angles: TopicAngleItem[];
  opening_example: string;
  audience_questions: TopicAudienceQuestion[];
}

export interface TopicRunLog {
  label: string;
  provider: string;
  endpoint: string;
  paid: boolean;
  ok: boolean;
  cost: number;
  error: string;
}

export interface TopicDistillSnapshot {
  snapshot_id?: string;
  mode?: string;
  updated_at?: string;
  version_label: string;
  is_sample: boolean;
  platform_cards: TopicPlatformCard[];
  topics: DistilledTopicItem[];
  platforms_raw: {
    yt: Array<Record<string, any>>;
    tt: Array<Record<string, any>>;
    ch: Array<Record<string, any>>;
    rd: Array<Record<string, any>>;
    x: Array<Record<string, any>>;
    xhs: Array<Record<string, any>>;
    dy: Array<Record<string, any>>;
    cm: Array<Record<string, any>>;
  };
  runs: TopicRunLog[];
  stats: {
    total_calls: number;
    failed_calls: number;
    total_items: number;
    total_cost_usd: number;
  };
  distill_mode: string;
  plan_estimate: TopicPlanEstimate;
}

export interface TopicDraftResult {
  mode: "llm" | "heuristic";
  draft_type: "short_post" | "long_article" | "video_script" | "sponsored";
  draft_label: string;
  title: string;
  content: string;
  created_at: string;
}

export interface TopicCollectJobStatus {
  job_id: string;
  status: "running" | "completed" | "failed";
  done: number;
  total: number;
  current_label: string;
  runs: TopicRunLog[];
  error: string;
  snapshot: TopicDistillSnapshot | null;
  started_at: string;
}

export interface ClipPulseDesktopBridge {
  isDesktop: boolean;
  platform: string;
  openExportsFolder: () => Promise<{ ok: boolean; path?: string }>;
  revealExportFile: (filename: string) => Promise<{ ok: boolean; path?: string }>;
  openInBrowser: () => Promise<{ ok: boolean }>;
  openVideoWindow?: (url: string, title?: string) => Promise<{ ok: boolean }>;
}

declare global {
  interface Window {
    clipPulseDesktop?: ClipPulseDesktopBridge;
  }
}
