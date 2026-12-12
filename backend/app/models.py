from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field


PlatformType = Literal["douyin", "xiaohongshu"]
AspectRatioType = Literal["original", "9:16", "3:4", "16:9"]
OverlayStyleType = Literal[
    "none",
    "douyin_neon",
    "xhs_editorial",
    "minimal_gold",
    "cyber_glitch",
    "variety_pop",
    "cinema_sub",
]
TransitionType = Literal[
    "none",
    "fade",
    "fadewhite",
    "fadeblack",
    "wipeleft",
    "slideup",
    "circleopen",
    "dissolve",
    "zoomin",
]
BgmPresetType = Literal[
    "none",
    "upbeat_pop",
    "chill_lofi",
    "tech_pulse",
    "cinematic_epic",
    "funky_groove",
    "warm_acoustic",
]
CameraMotionType = Literal[
    "static",
    "auto_cinematic",
    "push_in",
    "pull_out",
    "pan_right",
    "pan_left",
    "tilt_up",
    "tilt_down",
    "handheld",
    "focus_pull",
    "crash_zoom",
]


class VideoMetrics(BaseModel):
    likes: int = 0
    comments: int = 0
    shares: int = 0
    collects: int = 0
    views: int = 0


class VideoImportLinkRequest(BaseModel):
    share_text: str = Field(..., min_length=1, description="抖音/小红书/YouTube/TikTok/X 分享链接或口令")
    platform: Optional[PlatformType] = None
    title: Optional[str] = None
    author: Optional[str] = None
    category: Optional[str] = "干货种草"
    likes: int = 0
    comments: int = 0
    shares: int = 0
    collects: int = 0
    views: int = 0
    download_video: bool = False


class VideoPullUrlRequest(BaseModel):
    url: str = Field(..., min_length=4, description="视频页面链接或直链（YouTube / TikTok / X / Reddit / 抖音 / 小红书等）")
    direct_video_url: str = ""
    platform: Optional[str] = "douyin"
    title: Optional[str] = ""
    author: Optional[str] = ""
    category: Optional[str] = "跨平台拉取"
    description: Optional[str] = ""
    tags: list[str] = Field(default_factory=list)
    likes: int = 0
    comments: int = 0
    shares: int = 0
    collects: int = 0
    views: int = 0
    proxy_url: str = ""


class VideoItem(BaseModel):
    id: str
    platform: PlatformType
    title: str
    author: str
    category: str
    tags: list[str] = Field(default_factory=list)
    share_url: str = ""
    description: str = ""
    metrics: VideoMetrics
    engagement_rate: float = 0.0
    viral_score: int = 0
    duration: float = 0.0
    width: int = 0
    height: int = 0
    fps: float = 0.0
    video_url: str = ""
    thumbnail_url: str = ""
    is_sample: bool = False
    has_analysis: bool = False
    created_at: str


class StorySegment(BaseModel):
    id: str
    stage: str
    label: str
    start: float
    end: float
    pacing_score: int
    hook_strength: int
    visual_note: str
    script_suggestion: str
    keep_recommended: bool = True


class VideoAnalysisResult(BaseModel):
    video_id: str
    mode: Literal["llm", "heuristic"]
    summary: str
    viral_score: int
    hook_score: int
    pacing_score: int
    retention_score: int
    platform_fit_note: str
    detected_silences: list[dict[str, float]] = Field(default_factory=list)
    scene_cuts: list[float] = Field(default_factory=list)
    segments: list[StorySegment] = Field(default_factory=list)
    rewrite_script: str = ""
    editing_suggestions: list[str] = Field(default_factory=list)
    created_at: str


class AnalyzeRequest(BaseModel):
    use_llm: bool = True
    focus: str = "综合爆款拆解"


class EditClipSegment(BaseModel):
    start: float = Field(..., ge=0.0)
    end: float = Field(..., gt=0.0)
    label: str = ""
    enabled: bool = True


class AutoEditRequest(BaseModel):
    video_id: str
    recipe_id: Optional[str] = None
    title: str = "自动剪辑成片"
    target_platform: PlatformType = "douyin"
    aspect_ratio: AspectRatioType = "9:16"
    speed: float = Field(default=1.0, ge=0.5, le=2.0)
    remove_silence: bool = False
    anti_jump_cut: bool = True
    overlay_style: OverlayStyleType = "none"
    segments: list[EditClipSegment] = Field(default_factory=list)
    headline: str = ""
    caption: str = ""


class DualPlatformExportRequest(BaseModel):
    video_id: str
    title: str = "双平台自动剪辑"
    speed: float = Field(default=1.1, ge=0.5, le=2.0)
    remove_silence: bool = True
    anti_jump_cut: bool = True
    segments: list[EditClipSegment] = Field(default_factory=list)
    headline: str = ""
    caption: str = ""


class EditJobItem(BaseModel):
    id: str
    video_id: str
    video_title: str
    recipe_id: Optional[str] = None
    title: str
    target_platform: PlatformType
    aspect_ratio: AspectRatioType
    speed: float
    status: Literal["queued", "processing", "completed", "failed"]
    output_url: str = ""
    output_duration: float = 0.0
    segments_count: int = 0
    error_message: str = ""
    created_at: str


class VideoUpdateRequest(BaseModel):
    title: Optional[str] = None
    author: Optional[str] = None
    category: Optional[str] = None
    tags: Optional[list[str]] = None
    likes: Optional[int] = None
    comments: Optional[int] = None
    shares: Optional[int] = None
    collects: Optional[int] = None
    views: Optional[int] = None


class RecipeCreateRequest(BaseModel):
    name: str
    platform: PlatformType
    description: str
    aspect_ratio: AspectRatioType = "9:16"
    speed: float = Field(default=1.1, ge=0.5, le=2.0)
    remove_silence: bool = True
    hook_seconds: float = 3.0
    max_duration: float = 20.0
    transition: TransitionType = "fade"
    bgm_preset: BgmPresetType = "upbeat_pop"
    overlay_style: OverlayStyleType = "douyin_neon"
    tags: list[str] = Field(default_factory=list)


class RecipeItem(BaseModel):
    id: str
    name: str
    platform: PlatformType
    description: str
    aspect_ratio: AspectRatioType
    speed: float
    remove_silence: bool
    hook_seconds: float
    max_duration: float
    transition: str = "fade"
    bgm_preset: str = "upbeat_pop"
    overlay_style: OverlayStyleType = "douyin_neon"
    tags: list[str] = Field(default_factory=list)
    is_builtin: bool = False
    created_at: str


class AISettingsModel(BaseModel):
    provider_name: str = "OpenAI Compatible"
    base_url: str = "https://api.openai.com/v1"
    api_key: str = ""
    model: str = "gpt-4o-mini"
    enabled: bool = False


class RadarConfigModel(BaseModel):
    auto_capture_enabled: bool = True
    interval_minutes: int = Field(default=30, ge=5, le=1440)
    last_sync_at: str = ""


class KeywordSearchRequest(BaseModel):
    keyword: str = Field(..., min_length=1, max_length=60)
    platform: Literal["all", "douyin", "xiaohongshu"] = "all"
    min_heat: int = Field(default=0, ge=0, le=100)
    limit: int = Field(default=12, ge=1, le=30)


class WatchKeywordCreateRequest(BaseModel):
    keyword: str = Field(..., min_length=1, max_length=40)
    platform: Literal["all", "douyin", "xiaohongshu"] = "all"


class RadarImportRequest(BaseModel):
    platform: PlatformType
    title: str
    description: str = ""
    url: str = ""
    keyword: str = ""
    hot_value: int = 0
    heat_score: int = 85
    tag_label: str = ""


class TopicDistillConfigModel(BaseModel):
    monid_api_key: str = ""
    positioning_tags: list[str] = Field(
        default_factory=lambda: ["AI 工具实测", "Agent 搭建", "出海", "开源"]
    )
    benchmark_accounts: list[str] = Field(
        default_factory=lambda: ["@Lonely__MH", "@Khazix0918", "@MinLiBuilds"]
    )
    track_keywords: list[str] = Field(
        default_factory=lambda: ["AI video", "AI agent", "Qwen4"]
    )
    youtube_channel: str = "@TheoreticallyMedia"
    reddit_subreddits: list[str] = Field(default_factory=lambda: ["aivideo", "LocalLLaMA"])
    tiktok_range: Literal["this-week", "this-month", ""] = "this-month"
    deep_read: bool = True
    xhs_keywords: list[str] = Field(default_factory=list)
    douyin_keywords: list[str] = Field(default_factory=list)
    quota_short_posts: int = Field(default=6, ge=0, le=30)
    quota_long_articles: int = Field(default=1, ge=0, le=10)
    quota_videos: int = Field(default=1, ge=0, le=10)


class MonidBalanceRequest(BaseModel):
    api_key: Optional[str] = None


class TopicDistillCollectRequest(BaseModel):
    config: Optional[TopicDistillConfigModel] = None


class TopicDistillGenerateRequest(BaseModel):
    use_monid_gemini: bool = False
    focus_note: str = ""


class TopicDraftRequest(BaseModel):
    topic_id: str
    draft_type: Literal["short_post", "long_article", "video_script", "sponsored"]


class TopicMarkDoneRequest(BaseModel):
    topic_id: str
    done: bool = True
