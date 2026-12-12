from __future__ import annotations

import asyncio
import json
import shutil
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import httpx
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles

from app.database import (
    BGM_DIR,
    DB_PATH,
    EXPORTS_DIR,
    STORAGE_DIR,
    THUMBNAILS_DIR,
    UPLOADS_DIR,
    compute_engagement_and_viral,
    ensure_dirs,
    get_ai_settings,
    get_conn,
    get_latest_topic_snapshot,
    get_radar_settings,
    get_topic_distill_config,
    get_video_row,
    init_db,
    row_to_video_dict,
    save_ai_settings,
    save_radar_settings,
    save_topic_distill_config,
    save_topic_snapshot,
    utc_now_iso,
)
from app.models import (
    AISettingsModel,
    AnalyzeRequest,
    AutoEditRequest,
    DualPlatformExportRequest,
    KeywordSearchRequest,
    MonidBalanceRequest,
    RadarConfigModel,
    RadarImportRequest,
    RecipeCreateRequest,
    TopicDistillCollectRequest,
    TopicDistillConfigModel,
    TopicDistillGenerateRequest,
    TopicDraftRequest,
    TopicMarkDoneRequest,
    VideoImportLinkRequest,
    VideoPullUrlRequest,
    VideoUpdateRequest,
    WatchKeywordCreateRequest,
)
from app.services.ai_director_service import plan_ai_director_edit
from app.services.analyzer_service import analyze_video
from app.services.ffmpeg_service import (
    SUPPORTED_AUDIO_EXTENSIONS,
    VALID_BGM_PRESETS,
    VALID_CAMERA_MOTIONS,
    VALID_TRANSITIONS,
    detect_scene_cuts,
    detect_silences,
    ensure_builtin_bgm,
    generate_demo_video,
    generate_thumbnail,
    get_ffmpeg_bin,
    normalize_audio_to_m4a,
    probe_video,
    render_auto_edit,
    render_multi_clip_edit,
)
from app.services.parser_service import parse_share_text
from app.services.video_pull_service import pull_video_to_local
from app.services.radar_service import (
    purge_dirty_xhs_trends,
    search_keyword_hot_videos,
    sync_hot_billboards,
)
from app.services.topic_distill_service import (
    build_sample_snapshot,
    check_monid_balance,
    collect_from_monid,
    distill_topics_from_snapshot,
    estimate_plan_cost,
    generate_topic_draft,
)


def _seed_sample_videos(force_restore: bool = False) -> int:
    conn = get_conn()
    try:
        count = conn.execute("SELECT COUNT(*) AS c FROM videos").fetchone()["c"]
        if count > 0 and not force_restore:
            return 0

        samples = [
            {
                "id": "sample-dy-01",
                "platform": "douyin",
                "title": "3秒抓住注意力！桌面改造前后反差对比，效率直接翻倍",
                "author": "阿泽极简数码",
                "category": "数码好物",
                "tags": ["桌面改造", "效率神器", "反差对比", "抖音爆款"],
                "share_url": "https://v.douyin.com/demo-desk-setup/",
                "description": "开场 3 秒直接甩出改造前后对比，配合快节奏卡点切镜展示 3 件高性价比好物。",
                "likes": 128400,
                "comments": 4320,
                "shares": 19600,
                "collects": 54200,
                "views": 1860000,
                "width": 720,
                "height": 1280,
                "colors": ["0x1E1B4B", "0x312E81", "0x0F172A", "0x4338CA", "0x064E3B"],
                "durs": [2.8, 1.0, 3.2, 3.5, 2.5],
                "freqs": [440, 0, 523, 659, 587],
            },
            {
                "id": "sample-xhs-01",
                "platform": "xiaohongshu",
                "title": "打工人 10 分钟快手减脂便当｜一周不重样保姆级备菜清单",
                "author": "林小鹿轻食记",
                "category": "美食轻食",
                "tags": ["减脂餐", "打工人便当", "干货合集", "小红书种草"],
                "share_url": "https://www.xiaohongshu.com/explore/demo-bento-plan",
                "description": "经典 3:4 精致画幅，分步骤展示备菜流程与热量清单，高收藏低跳出。",
                "likes": 64200,
                "comments": 2180,
                "shares": 8900,
                "collects": 91300,
                "views": 940000,
                "width": 720,
                "height": 960,
                "colors": ["0x7C2D12", "0x9A3412", "0x14532D", "0x78350F"],
                "durs": [2.6, 3.0, 3.4, 2.8],
                "freqs": [392, 494, 0, 587],
            },
            {
                "id": "sample-dy-02",
                "platform": "douyin",
                "title": "AI 剪辑工作流实测：1 小时素材 5 分钟出 3 条爆款切片",
                "author": "效率实验室Max",
                "category": "AI工具",
                "tags": ["AI剪辑", "自媒体运营", "提效工具", "干货拆解"],
                "share_url": "https://v.douyin.com/demo-ai-workflow/",
                "description": "强痛点开场 + 录屏快切演示 + 成果数据对比，高完播率知识口播范本。",
                "likes": 89500,
                "comments": 5640,
                "shares": 24100,
                "collects": 61200,
                "views": 1320000,
                "width": 720,
                "height": 1280,
                "colors": ["0x0F172A", "0x155E75", "0x1E293B", "0x0E7490", "0x164E63"],
                "durs": [3.0, 2.6, 0.9, 3.3, 2.4],
                "freqs": [523, 659, 0, 784, 659],
            },
            {
                "id": "sample-xhs-02",
                "platform": "xiaohongshu",
                "title": "小户型客厅显大秘籍！3 个灯光布局让出租屋秒变氛围感影院",
                "author": "栖居美学笔记",
                "category": "家居美学",
                "tags": ["租房改造", "氛围感灯光", "家居灵感", "小户型"],
                "share_url": "https://www.xiaohongshu.com/explore/demo-lighting-room",
                "description": "开场展示开灯瞬间氛围对比，中段拆解色温与点位，评论区互动极高。",
                "likes": 47800,
                "comments": 1950,
                "shares": 6700,
                "collects": 73500,
                "views": 780000,
                "width": 720,
                "height": 960,
                "colors": ["0x3B0764", "0x581C87", "0x1E1B4B", "0x701A75"],
                "durs": [2.8, 3.2, 3.2, 2.6],
                "freqs": [330, 440, 523, 440],
            },
        ]

        now = utc_now_iso()
        inserted = 0
        for item in samples:
            existing = conn.execute("SELECT 1 FROM videos WHERE id = ?", (item["id"],)).fetchone()
            if existing:
                continue
            vid_file = UPLOADS_DIR / f"{item['id']}.mp4"
            thumb_file = THUMBNAILS_DIR / f"{item['id']}.jpg"
            if not vid_file.exists():
                generate_demo_video(
                    output_path=vid_file,
                    width=item["width"],
                    height=item["height"],
                    colors=item["colors"],
                    segment_durations=item["durs"],
                    freqs=item["freqs"],
                    platform=item["platform"],
                    title=item["title"],
                    author=item["author"],
                )
            if not thumb_file.exists():
                generate_thumbnail(vid_file, thumb_file, seek_seconds=0.6)

            meta = probe_video(vid_file)
            eng, viral = compute_engagement_and_viral(
                item["likes"], item["comments"], item["shares"], item["collects"], item["views"]
            )
            conn.execute(
                """
                INSERT INTO videos (
                    id, platform, title, author, category, tags_json, share_url, description,
                    likes, comments, shares, collects, views, engagement_rate, viral_score,
                    duration, width, height, fps, file_path, thumbnail_path, is_sample, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    item["id"],
                    item["platform"],
                    item["title"],
                    item["author"],
                    item["category"],
                    json.dumps(item["tags"], ensure_ascii=False),
                    item["share_url"],
                    item["description"],
                    item["likes"],
                    item["comments"],
                    item["shares"],
                    item["collects"],
                    item["views"],
                    eng,
                    viral,
                    meta["duration"],
                    meta["width"],
                    meta["height"],
                    meta["fps"],
                    str(vid_file),
                    str(thumb_file),
                    1,
                    now,
                ),
            )
            inserted += 1
        conn.commit()
        return inserted
    finally:
        conn.close()


async def _auto_capture_loop() -> None:
    while True:
        try:
            cfg = get_radar_settings()
            if cfg.get("auto_capture_enabled", True):
                interval_sec = max(300, int(cfg.get("interval_minutes", 30)) * 60)
                last_sync = cfg.get("last_sync_at") or ""
                should_sync = True
                if last_sync:
                    try:
                        prev = datetime.fromisoformat(last_sync)
                        elapsed = (datetime.now(timezone.utc) - prev).total_seconds()
                        should_sync = elapsed >= interval_sec
                    except Exception:
                        should_sync = True
                if should_sync:
                    await sync_hot_billboards()
        except Exception:
            pass
        await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_dirs()
    init_db()
    _seed_sample_videos()
    bg_task = asyncio.create_task(_auto_capture_loop())
    try:
        yield
    finally:
        bg_task.cancel()


app = FastAPI(title="ClipPulse API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

ensure_dirs()
app.mount("/media", StaticFiles(directory=str(STORAGE_DIR)), name="media")


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "clip-pulse-backend"}


@app.get("/api/dashboard")
def get_dashboard() -> dict[str, Any]:
    conn = get_conn()
    try:
        videos = conn.execute("SELECT * FROM videos ORDER BY created_at DESC").fetchall()
        analyzed_ids = {r["video_id"] for r in conn.execute("SELECT video_id FROM analyses").fetchall()}
        jobs = conn.execute("SELECT * FROM edit_jobs ORDER BY created_at DESC LIMIT 8").fetchall()
        recipes_count = conn.execute("SELECT COUNT(*) AS c FROM recipes").fetchone()["c"]

        dy_videos = [v for v in videos if v["platform"] == "douyin"]
        xhs_videos = [v for v in videos if v["platform"] == "xiaohongshu"]

        avg_engagement = round(
            sum(v["engagement_rate"] for v in videos) / max(len(videos), 1), 2
        )
        avg_viral = round(sum(v["viral_score"] for v in videos) / max(len(videos), 1), 1)

        top_videos = sorted(videos, key=lambda r: r["viral_score"], reverse=True)[:4]
        return {
            "stats": {
                "total_videos": len(videos),
                "douyin_count": len(dy_videos),
                "xiaohongshu_count": len(xhs_videos),
                "analyzed_count": len(analyzed_ids),
                "exports_count": conn.execute(
                    "SELECT COUNT(*) AS c FROM edit_jobs WHERE status = 'completed'"
                ).fetchone()["c"],
                "recipes_count": recipes_count,
                "avg_engagement_rate": avg_engagement,
                "avg_viral_score": avg_viral,
            },
            "top_videos": [row_to_video_dict(v, v["id"] in analyzed_ids) for v in top_videos],
            "recent_jobs": [
                {
                    "id": j["id"],
                    "video_id": j["video_id"],
                    "video_title": j["video_title"],
                    "recipe_id": j["recipe_id"],
                    "title": j["title"],
                    "target_platform": j["target_platform"],
                    "aspect_ratio": j["aspect_ratio"],
                    "speed": j["speed"],
                    "status": j["status"],
                    "output_url": f"/media/exports/{Path(j['output_path']).name}" if j["output_path"] else "",
                    "output_duration": j["output_duration"],
                    "segments_count": j["segments_count"],
                    "error_message": j["error_message"],
                    "created_at": j["created_at"],
                }
                for j in jobs
            ],
        }
    finally:
        conn.close()


@app.get("/api/videos")
def list_videos(
    platform: Optional[str] = None,
    search: Optional[str] = None,
    sort_by: str = "created_at",
) -> list[dict[str, Any]]:
    conn = get_conn()
    try:
        query = "SELECT * FROM videos WHERE 1=1"
        params: list[Any] = []
        if platform in ("douyin", "xiaohongshu"):
            query += " AND platform = ?"
            params.append(platform)
        if search and search.strip():
            kw = f"%{search.strip()}%"
            query += " AND (title LIKE ? OR author LIKE ? OR category LIKE ? OR tags_json LIKE ?)"
            params.extend([kw, kw, kw, kw])

        order_map = {
            "viral_score": "viral_score DESC, created_at DESC",
            "engagement": "engagement_rate DESC, created_at DESC",
            "likes": "likes DESC, created_at DESC",
            "created_at": "created_at DESC",
        }
        query += f" ORDER BY {order_map.get(sort_by, 'created_at DESC')}"
        rows = conn.execute(query, params).fetchall()
        analyzed_ids = {r["video_id"] for r in conn.execute("SELECT video_id FROM analyses").fetchall()}
        return [row_to_video_dict(r, r["id"] in analyzed_ids) for r in rows]
    finally:
        conn.close()


@app.get("/api/videos/{video_id}")
def get_video(video_id: str) -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="视频不存在")
        has_analysis = (
            conn.execute("SELECT 1 FROM analyses WHERE video_id = ?", (video_id,)).fetchone()
            is not None
        )
        return row_to_video_dict(row, has_analysis)
    finally:
        conn.close()


@app.post("/api/videos/upload")
async def upload_video(
    file: UploadFile = File(...),
    platform: str = Form("douyin"),
    title: str = Form(""),
    author: str = Form("本地创作者"),
    category: str = Form("原创素材"),
    tags: str = Form(""),
    likes: int = Form(0),
    comments: int = Form(0),
    shares: int = Form(0),
    collects: int = Form(0),
    views: int = Form(0),
) -> dict[str, Any]:
    if platform not in ("douyin", "xiaohongshu"):
        platform = "douyin"

    ext = Path(file.filename or "video.mp4").suffix.lower() or ".mp4"
    if ext not in (".mp4", ".mov", ".webm", ".mkv", ".avi"):
        raise HTTPException(status_code=400, detail="仅支持 mp4 / mov / webm / mkv / avi 视频格式")

    video_id = f"vid-{uuid.uuid4().hex[:10]}"
    dest_path = UPLOADS_DIR / f"{video_id}{ext}"
    with dest_path.open("wb") as f:
        shutil.copyfileobj(file.file, f)

    thumb_path = THUMBNAILS_DIR / f"{video_id}.jpg"
    meta = probe_video(dest_path)
    generate_thumbnail(dest_path, thumb_path, seek_seconds=min(0.8, max(0.0, meta["duration"] / 3)))

    tag_list = [t.strip().lstrip("#") for t in tags.replace("，", ",").split(",") if t.strip()]
    if not tag_list:
        tag_list = ["本地上传", "待拆解"]

    final_title = title.strip() or Path(file.filename or "未命名视频").stem
    eng, viral = compute_engagement_and_viral(likes, comments, shares, collects, views)
    now = utc_now_iso()

    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO videos (
                id, platform, title, author, category, tags_json, share_url, description,
                likes, comments, shares, collects, views, engagement_rate, viral_score,
                duration, width, height, fps, file_path, thumbnail_path, is_sample, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                video_id,
                platform,
                final_title,
                author.strip() or "本地创作者",
                category.strip() or "原创素材",
                json.dumps(tag_list, ensure_ascii=False),
                "",
                "本地上传视频素材，已自动完成音视频元信息探测。",
                likes,
                comments,
                shares,
                collects,
                views,
                eng,
                viral,
                meta["duration"],
                meta["width"],
                meta["height"],
                meta["fps"],
                str(dest_path),
                str(thumb_path) if thumb_path.exists() else "",
                0,
                now,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
        return row_to_video_dict(row, False)
    finally:
        conn.close()


@app.post("/api/videos/import-link")
def import_video_link(req: VideoImportLinkRequest) -> dict[str, Any]:
    parsed = parse_share_text(
        req.share_text,
        override_platform=req.platform,
        override_title=req.title,
        override_author=req.author,
    )
    video_id = f"link-{uuid.uuid4().hex[:10]}"
    file_path_str = ""
    thumb_path_str = ""
    duration = 15.0
    width = 720
    height = 1280 if parsed["platform"] == "douyin" else 960
    fps = 30.0
    likes = req.likes
    comments = req.comments
    views = req.views
    title = parsed["title"]
    author = parsed["author"]
    description = parsed["description"]
    tags = list(parsed["tags"])

    if req.download_video and parsed["share_url"]:
        dest_mp4 = UPLOADS_DIR / f"{video_id}.mp4"
        dest_thumb = THUMBNAILS_DIR / f"{video_id}.jpg"
        try:
            pulled = pull_video_to_local(
                url=parsed["share_url"],
                output_mp4_path=dest_mp4,
                thumb_path=dest_thumb,
            )
            vm = pulled["video_meta"]
            ex = pulled["extracted"]
            file_path_str = str(dest_mp4)
            thumb_path_str = str(dest_thumb) if dest_thumb.exists() else ""
            duration = float(vm.get("duration") or 15.0)
            width = int(vm.get("width") or width)
            height = int(vm.get("height") or height)
            fps = float(vm.get("fps") or 30.0)
            if not req.title and ex.get("title"):
                title = ex["title"][:80]
            if not req.author and ex.get("author"):
                author = ex["author"][:48]
            if ex.get("description"):
                description = ex["description"]
            if ex.get("tags"):
                tags = list(dict.fromkeys([*tags, *ex["tags"]]))[:8]
            if likes == 0 and ex.get("likes"):
                likes = int(ex["likes"])
            if comments == 0 and ex.get("comments"):
                comments = int(ex["comments"])
            if views == 0 and ex.get("views"):
                views = int(ex["views"])
        except Exception as exc:
            dest_mp4.unlink(missing_ok=True)
            dest_thumb.unlink(missing_ok=True)
            raise HTTPException(status_code=400, detail=str(exc))

    eng, viral = compute_engagement_and_viral(
        likes, comments, req.shares, req.collects, views
    )
    now = utc_now_iso()

    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO videos (
                id, platform, title, author, category, tags_json, share_url, description,
                likes, comments, shares, collects, views, engagement_rate, viral_score,
                duration, width, height, fps, file_path, thumbnail_path, is_sample, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                video_id,
                parsed["platform"],
                title,
                author,
                req.category or "干货种草",
                json.dumps(tags, ensure_ascii=False),
                parsed["share_url"],
                description,
                likes,
                comments,
                req.shares,
                req.collects,
                views,
                eng,
                viral,
                duration,
                width,
                height,
                fps,
                file_path_str,
                thumb_path_str,
                0,
                now,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
        return row_to_video_dict(row, False)
    finally:
        conn.close()


@app.post("/api/videos/pull-url")
def pull_video_url(req: VideoPullUrlRequest) -> dict[str, Any]:
    """Pull a real video from YouTube / TikTok / X / Reddit / Douyin / XHS into local library."""
    url = (req.url or "").strip()
    if not url and not (req.direct_video_url or "").strip():
        raise HTTPException(status_code=400, detail="请提供视频链接")

    video_id = f"pull-{uuid.uuid4().hex[:10]}"
    dest_mp4 = UPLOADS_DIR / f"{video_id}.mp4"
    dest_thumb = THUMBNAILS_DIR / f"{video_id}.jpg"
    try:
        pulled = pull_video_to_local(
            url=url,
            output_mp4_path=dest_mp4,
            thumb_path=dest_thumb,
            direct_video_url=(req.direct_video_url or "").strip(),
            proxy_url=(req.proxy_url or "").strip(),
        )
    except Exception as exc:
        dest_mp4.unlink(missing_ok=True)
        dest_thumb.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=str(exc))

    vm = pulled["video_meta"]
    ex = pulled["extracted"]

    raw_plat = (req.platform or "").lower()
    db_platform = "xiaohongshu" if raw_plat in ("xhs", "xiaohongshu") else "douyin"
    title = (req.title or "").strip() or ex.get("title") or "跨平台拉取视频"
    author = (req.author or "").strip() or ex.get("author") or (raw_plat.upper() if raw_plat else "海外创作者")
    description = (req.description or "").strip() or ex.get("description") or f"来源链接: {url}"
    tags = list(dict.fromkeys([*(req.tags or []), *(ex.get("tags") or [])]))[:8] or ["爆款选题", "拉取素材"]
    likes = req.likes or int(ex.get("likes") or 0)
    comments = req.comments or int(ex.get("comments") or 0)
    views = req.views or int(ex.get("views") or 0)

    eng, viral = compute_engagement_and_viral(
        likes, comments, req.shares, req.collects, views
    )
    now = utc_now_iso()

    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO videos (
                id, platform, title, author, category, tags_json, share_url, description,
                likes, comments, shares, collects, views, engagement_rate, viral_score,
                duration, width, height, fps, file_path, thumbnail_path, is_sample, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                video_id,
                db_platform,
                title[:100],
                author[:60],
                (req.category or "爆款选题").strip() or "爆款选题",
                json.dumps(tags, ensure_ascii=False),
                url,
                description[:360],
                likes,
                comments,
                req.shares,
                req.collects,
                views,
                eng,
                viral,
                float(vm.get("duration") or 0.0),
                int(vm.get("width") or 720),
                int(vm.get("height") or 1280),
                float(vm.get("fps") or 30.0),
                str(dest_mp4),
                str(dest_thumb) if dest_thumb.exists() else "",
                0,
                now,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
        return row_to_video_dict(row, False)
    finally:
        conn.close()


@app.post("/api/videos/{video_id}/attach-media")
async def attach_video_media(video_id: str, file: UploadFile = File(...)) -> dict[str, Any]:
    row = get_video_row(video_id)
    if not row:
        raise HTTPException(status_code=404, detail="视频记录不存在")

    ext = Path(file.filename or "video.mp4").suffix.lower() or ".mp4"
    dest_path = UPLOADS_DIR / f"{video_id}{ext}"
    with dest_path.open("wb") as f:
        shutil.copyfileobj(file.file, f)

    thumb_path = THUMBNAILS_DIR / f"{video_id}.jpg"
    meta = probe_video(dest_path)
    generate_thumbnail(dest_path, thumb_path, seek_seconds=min(0.8, max(0.0, meta["duration"] / 3)))

    conn = get_conn()
    try:
        conn.execute(
            """
            UPDATE videos
            SET file_path = ?, thumbnail_path = ?, duration = ?, width = ?, height = ?, fps = ?
            WHERE id = ?
            """,
            (
                str(dest_path),
                str(thumb_path) if thumb_path.exists() else "",
                meta["duration"],
                meta["width"],
                meta["height"],
                meta["fps"],
                video_id,
            ),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
        has_analysis = (
            conn.execute("SELECT 1 FROM analyses WHERE video_id = ?", (video_id,)).fetchone()
            is not None
        )
        return row_to_video_dict(updated, has_analysis)
    finally:
        conn.close()


@app.post("/api/videos/restore-samples")
def restore_sample_videos() -> dict[str, int]:
    restored = _seed_sample_videos(force_restore=True)
    return {"restored": restored}


@app.put("/api/videos/{video_id}")
def update_video(video_id: str, req: VideoUpdateRequest) -> dict[str, Any]:
    row = get_video_row(video_id)
    if not row:
        raise HTTPException(status_code=404, detail="视频不存在")

    title = (req.title if req.title is not None else row["title"]).strip() or row["title"]
    author = (req.author if req.author is not None else row["author"]).strip() or row["author"]
    category = (req.category if req.category is not None else row["category"]).strip() or row["category"]
    tags_json = (
        json.dumps([t.strip().lstrip("#") for t in req.tags if t.strip()], ensure_ascii=False)
        if req.tags is not None
        else row["tags_json"]
    )
    likes = req.likes if req.likes is not None else row["likes"]
    comments = req.comments if req.comments is not None else row["comments"]
    shares = req.shares if req.shares is not None else row["shares"]
    collects = req.collects if req.collects is not None else row["collects"]
    views = req.views if req.views is not None else row["views"]
    eng, viral = compute_engagement_and_viral(likes, comments, shares, collects, views)

    conn = get_conn()
    try:
        conn.execute(
            """
            UPDATE videos
            SET title = ?, author = ?, category = ?, tags_json = ?,
                likes = ?, comments = ?, shares = ?, collects = ?, views = ?,
                engagement_rate = ?, viral_score = ?
            WHERE id = ?
            """,
            (title, author, category, tags_json, likes, comments, shares, collects, views, eng, viral, video_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
        has_an = (
            conn.execute("SELECT 1 FROM analyses WHERE video_id = ?", (video_id,)).fetchone()
            is not None
        )
        return row_to_video_dict(updated, has_an)
    finally:
        conn.close()


@app.delete("/api/videos/{video_id}")
def delete_video(video_id: str) -> dict[str, bool]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="视频不存在")
        conn.execute("DELETE FROM analyses WHERE video_id = ?", (video_id,))
        conn.execute("DELETE FROM videos WHERE id = ?", (video_id,))
        conn.commit()
        for p_str in (row["file_path"], row["thumbnail_path"]):
            if p_str:
                p = Path(p_str)
                if p.exists():
                    p.unlink(missing_ok=True)
        return {"deleted": True}
    finally:
        conn.close()


@app.post("/api/videos/{video_id}/analyze")
async def run_video_analysis(video_id: str, req: AnalyzeRequest) -> dict[str, Any]:
    row = get_video_row(video_id)
    if not row:
        raise HTTPException(status_code=404, detail="视频不存在")

    video_dict = row_to_video_dict(row, False)
    file_path = Path(row["file_path"]) if row["file_path"] else None
    result = await analyze_video(
        video_row=video_dict,
        file_path=file_path,
        use_llm=req.use_llm,
        focus=req.focus,
    )

    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO analyses (video_id, mode, payload_json, created_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(video_id) DO UPDATE SET
                mode = excluded.mode,
                payload_json = excluded.payload_json,
                created_at = excluded.created_at
            """,
            (video_id, result["mode"], json.dumps(result, ensure_ascii=False), result["created_at"]),
        )
        conn.commit()
    finally:
        conn.close()

    return result


@app.get("/api/videos/{video_id}/analysis")
def get_video_analysis(video_id: str) -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT payload_json FROM analyses WHERE video_id = ?", (video_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="尚未分析该视频")
        return json.loads(row["payload_json"])
    finally:
        conn.close()


@app.get("/api/recipes")
def list_recipes() -> list[dict[str, Any]]:
    conn = get_conn()
    try:
        rows = conn.execute("SELECT * FROM recipes ORDER BY is_builtin DESC, created_at DESC").fetchall()
        return [
            {
                "id": r["id"],
                "name": r["name"],
                "platform": r["platform"],
                "description": r["description"],
                "aspect_ratio": r["aspect_ratio"],
                "speed": r["speed"],
                "remove_silence": bool(r["remove_silence"]),
                "hook_seconds": r["hook_seconds"],
                "max_duration": r["max_duration"],
                "transition": r["transition"] if "transition" in r.keys() else "fade",
                "bgm_preset": r["bgm_preset"] if "bgm_preset" in r.keys() else "upbeat_pop",
                "overlay_style": r["overlay_style"] if "overlay_style" in r.keys() else "douyin_neon",
                "tags": json.loads(r["tags_json"] or "[]"),
                "is_builtin": bool(r["is_builtin"]),
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    finally:
        conn.close()


@app.post("/api/recipes")
def create_recipe(req: RecipeCreateRequest) -> dict[str, Any]:
    recipe_id = f"recipe-{uuid.uuid4().hex[:8]}"
    now = utc_now_iso()
    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO recipes (
                id, name, platform, description, aspect_ratio, speed,
                remove_silence, hook_seconds, max_duration, transition,
                bgm_preset, overlay_style, tags_json, is_builtin, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (
                recipe_id,
                req.name.strip(),
                req.platform,
                req.description.strip(),
                req.aspect_ratio,
                req.speed,
                1 if req.remove_silence else 0,
                req.hook_seconds,
                req.max_duration,
                req.transition,
                req.bgm_preset,
                req.overlay_style,
                json.dumps(req.tags, ensure_ascii=False),
                now,
            ),
        )
        conn.commit()
        return {
            "id": recipe_id,
            **req.model_dump(),
            "is_builtin": False,
            "created_at": now,
        }
    finally:
        conn.close()


@app.put("/api/recipes/{recipe_id}")
def update_recipe(recipe_id: str, req: RecipeCreateRequest) -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM recipes WHERE id = ?", (recipe_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="配方不存在")
        conn.execute(
            """
            UPDATE recipes
            SET name = ?, platform = ?, description = ?, aspect_ratio = ?, speed = ?,
                remove_silence = ?, hook_seconds = ?, max_duration = ?,
                transition = ?, bgm_preset = ?, overlay_style = ?, tags_json = ?
            WHERE id = ?
            """,
            (
                req.name.strip(),
                req.platform,
                req.description.strip(),
                req.aspect_ratio,
                req.speed,
                1 if req.remove_silence else 0,
                req.hook_seconds,
                req.max_duration,
                req.transition,
                req.bgm_preset,
                req.overlay_style,
                json.dumps(req.tags, ensure_ascii=False),
                recipe_id,
            ),
        )
        conn.commit()
        return {
            "id": recipe_id,
            **req.model_dump(),
            "is_builtin": bool(row["is_builtin"]),
            "created_at": row["created_at"],
        }
    finally:
        conn.close()


@app.delete("/api/recipes/{recipe_id}")
def delete_recipe(recipe_id: str) -> dict[str, bool]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT is_builtin FROM recipes WHERE id = ?", (recipe_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="配方不存在")
        if row["is_builtin"]:
            raise HTTPException(status_code=400, detail="内置配方不可删除")
        conn.execute("DELETE FROM recipes WHERE id = ?", (recipe_id,))
        conn.commit()
        return {"deleted": True}
    finally:
        conn.close()


def _subtract_silences(
    segments: list[tuple[float, float]], silences: list[dict[str, float]]
) -> list[tuple[float, float]]:
    if not silences:
        return segments
    result: list[tuple[float, float]] = []
    for seg_start, seg_end in segments:
        cursor = seg_start
        for sil in sorted(silences, key=lambda x: x["start"]):
            s_start, s_end = sil["start"], sil["end"]
            if s_end <= cursor or s_start >= seg_end:
                continue
            if s_start > cursor + 0.25:
                result.append((round(cursor, 2), round(s_start, 2)))
            cursor = max(cursor, s_end)
        if seg_end > cursor + 0.25:
            result.append((round(cursor, 2), round(seg_end, 2)))
    return result or segments


@app.get("/api/edit/smart-plans/{video_id}")
def get_smart_edit_plans(video_id: str) -> dict[str, Any]:
    row = get_video_row(video_id)
    if not row:
        raise HTTPException(status_code=404, detail="视频不存在")

    file_path = Path(row["file_path"]) if row["file_path"] else None
    if not file_path or not file_path.exists():
        raise HTTPException(status_code=400, detail="该素材暂无本地视频文件，无法生成智能剪辑方案")

    meta = probe_video(file_path)
    duration = float(meta["duration"] or row["duration"] or 12.0)
    silences = detect_silences(file_path)
    scene_cuts = detect_scene_cuts(file_path)

    # Build active non-silent base timeline blocks
    base_blocks = _subtract_silences([(0.0, round(duration, 2))], silences)
    if len(base_blocks) == 1 and duration >= 6.0:
        # Split cleanly using scene cuts or logical 3-part rhythm
        split_pts = [c for c in scene_cuts if 1.5 <= c <= duration - 1.5][:3]
        if not split_pts:
            split_pts = [round(min(3.0, duration * 0.28), 2), round(duration * 0.68, 2)]
        pts = [0.0, *split_pts, round(duration, 2)]
        base_blocks = [(pts[i], pts[i + 1]) for i in range(len(pts) - 1) if pts[i + 1] - pts[i] >= 0.4]

    short_title = row["title"][:16]
    stage_names = ["黄金开场 Hook", "核心干货段", "高能演示段", "收尾引导 CTA"]

    def make_segs(blocks: list[tuple[float, float]]) -> list[dict[str, Any]]:
        out = []
        for idx, (s, e) in enumerate(blocks):
            out.append(
                {
                    "start": round(s, 2),
                    "end": round(e, 2),
                    "label": stage_names[idx % len(stage_names)],
                    "enabled": True,
                }
            )
        return out

    dy_segments = make_segs(base_blocks)
    xhs_segments = [
        {"start": 0.0, "end": round(min(3.0, duration * 0.28), 2), "label": "封面吸睛开场", "enabled": True},
        {
            "start": round(min(3.0, duration * 0.28), 2),
            "end": round(min(duration, duration * 0.85), 2),
            "label": "干货步骤主段",
            "enabled": True,
        },
        {
            "start": round(min(duration * 0.85, max(0.5, duration - 1.5)), 2),
            "end": round(duration, 2),
            "label": "收藏清单收尾",
            "enabled": True,
        },
    ]
    xhs_segments = [s for s in xhs_segments if s["end"] - s["start"] >= 0.4]

    compact_end = round(min(duration, max(6.0, duration * 0.65)), 2)
    compact_blocks = _subtract_silences([(0.0, compact_end)], silences)
    compact_segments = make_segs(compact_blocks)

    plans = [
        {
            "id": "plan-dy-viral",
            "name": "抖音 9:16 爆款快切版",
            "tagline": "去气口 + 防跳切推镜 + 霓虹大字",
            "platform": "douyin",
            "aspect_ratio": "9:16",
            "speed": 1.15,
            "remove_silence": True,
            "anti_jump_cut": True,
            "overlay_style": "douyin_neon",
            "headline": f"3秒看懂！{short_title}",
            "caption": "建议点赞收藏 · 完整思路直接抄作业",
            "predicted_score": min(98, int(row["viral_score"] or 84) + 5),
            "reason": f"自动剔除 {len(silences)} 处停顿气口，开启 1.06x 交替推镜消除跳切鬼畜感，强化抖音前 3 秒留存。",
            "segments": dy_segments,
        },
        {
            "id": "plan-xhs-editorial",
            "name": "小红书 3:4 精致干货版",
            "tagline": "3:4 画幅 + 杂志风卡片 + 柔和节奏",
            "platform": "xiaohongshu",
            "aspect_ratio": "3:4",
            "speed": 1.05,
            "remove_silence": False,
            "anti_jump_cut": False,
            "overlay_style": "xhs_editorial",
            "headline": f"{short_title}｜保姆级拆解",
            "caption": "先码住慢慢看 · 评论区交流同款方案",
            "predicted_score": min(96, int(row["viral_score"] or 82) + 3),
            "reason": "适配小红书经典 3:4 比例与杂志风顶部标题条，去 AI 流水线感，提升收藏与长尾搜索转化。",
            "segments": xhs_segments,
        },
        {
            "id": "plan-highlight-teaser",
            "name": "高能浓缩引流切片",
            "tagline": "1.2x 强节奏 + 精华压缩 + 黑金包装",
            "platform": "douyin",
            "aspect_ratio": "9:16",
            "speed": 1.2,
            "remove_silence": True,
            "anti_jump_cut": True,
            "overlay_style": "minimal_gold",
            "headline": f"浓缩精华：{short_title}",
            "caption": "高能片段直出 · 主页看更多拆解",
            "predicted_score": min(97, int(row["viral_score"] or 83) + 4),
            "reason": "聚焦前段核心钩子与高密度信息段，快速产出短平快引流切片。",
            "segments": compact_segments,
        },
    ]

    return {
        "video_id": video_id,
        "duration": duration,
        "scene_cuts": scene_cuts,
        "silences": silences,
        "plans": plans,
    }


def _execute_and_save_edit_job(
    row: Any,
    file_path: Path,
    title: str,
    target_platform: str,
    aspect_ratio: str,
    speed: float,
    remove_silence: bool,
    anti_jump_cut: bool,
    overlay_style: str,
    headline: str,
    caption: str,
    segments_in: list[Any],
    recipe_id: str | None = None,
) -> dict[str, Any]:
    duration = float(row["duration"] or probe_video(file_path)["duration"] or 10.0)
    raw_segments: list[tuple[float, float]] = [
        (s.start, s.end)
        for s in segments_in
        if getattr(s, "enabled", True) and s.end > s.start
    ]
    if not raw_segments:
        raw_segments = [(0.0, duration)]

    if remove_silence:
        silences = detect_silences(file_path)
        raw_segments = _subtract_silences(raw_segments, silences)

    job_id = f"job-{uuid.uuid4().hex[:10]}"
    out_path = EXPORTS_DIR / f"{job_id}.mp4"
    now = utc_now_iso()

    try:
        render_info = render_auto_edit(
            input_path=file_path,
            output_path=out_path,
            segments=raw_segments,
            aspect_ratio=aspect_ratio,
            speed=speed,
            anti_jump_cut=anti_jump_cut,
            overlay_style=overlay_style,
            headline=headline,
            caption=caption,
        )
        status = "completed"
        err_msg = ""
        out_dur = render_info["duration"]
        seg_count = render_info["segments_count"]
    except Exception as exc:
        status = "failed"
        err_msg = str(exc)
        out_dur = 0.0
        seg_count = len(raw_segments)

    final_title = title.strip() or f"{row['title'][:20]} - 自动剪辑"
    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO edit_jobs (
                id, video_id, video_title, recipe_id, title, target_platform,
                aspect_ratio, speed, status, output_path, output_duration,
                segments_count, error_message, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                job_id,
                row["id"],
                row["title"],
                recipe_id,
                final_title,
                target_platform,
                aspect_ratio,
                speed,
                status,
                str(out_path) if status == "completed" else "",
                out_dur,
                seg_count,
                err_msg,
                now,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    if status == "failed":
        raise HTTPException(status_code=500, detail=f"自动剪辑渲染失败: {err_msg}")

    return {
        "id": job_id,
        "video_id": row["id"],
        "video_title": row["title"],
        "recipe_id": recipe_id,
        "title": final_title,
        "target_platform": target_platform,
        "aspect_ratio": aspect_ratio,
        "speed": speed,
        "status": status,
        "output_url": f"/media/exports/{out_path.name}",
        "output_duration": out_dur,
        "segments_count": seg_count,
        "error_message": "",
        "created_at": now,
    }


@app.post("/api/edit/auto")
def run_auto_edit(req: AutoEditRequest) -> dict[str, Any]:
    row = get_video_row(req.video_id)
    if not row:
        raise HTTPException(status_code=404, detail="源视频不存在")

    file_path = Path(row["file_path"]) if row["file_path"] else None
    if not file_path or not file_path.exists():
        raise HTTPException(
            status_code=400,
            detail="该素材为纯链接元数据记录，请先在素材详情页关联本地视频文件后再执行自动剪辑。",
        )

    return _execute_and_save_edit_job(
        row=row,
        file_path=file_path,
        title=req.title,
        target_platform=req.target_platform,
        aspect_ratio=req.aspect_ratio,
        speed=req.speed,
        remove_silence=req.remove_silence,
        anti_jump_cut=req.anti_jump_cut,
        overlay_style=req.overlay_style,
        headline=req.headline,
        caption=req.caption,
        segments_in=req.segments,
        recipe_id=req.recipe_id,
    )


@app.post("/api/edit/dual-export")
def run_dual_platform_export(req: DualPlatformExportRequest) -> list[dict[str, Any]]:
    row = get_video_row(req.video_id)
    if not row:
        raise HTTPException(status_code=404, detail="源视频不存在")

    file_path = Path(row["file_path"]) if row["file_path"] else None
    if not file_path or not file_path.exists():
        raise HTTPException(status_code=400, detail="源视频文件不存在，无法双平台出片")

    base_title = req.title.strip() or row["title"][:16]
    dy_job = _execute_and_save_edit_job(
        row=row,
        file_path=file_path,
        title=f"{base_title} [抖音 9:16]",
        target_platform="douyin",
        aspect_ratio="9:16",
        speed=min(1.5, round(req.speed, 2)),
        remove_silence=req.remove_silence,
        anti_jump_cut=req.anti_jump_cut,
        overlay_style="douyin_neon" if (req.headline or req.caption) else "none",
        headline=req.headline,
        caption=req.caption,
        segments_in=req.segments,
    )
    xhs_job = _execute_and_save_edit_job(
        row=row,
        file_path=file_path,
        title=f"{base_title} [小红书 3:4]",
        target_platform="xiaohongshu",
        aspect_ratio="3:4",
        speed=max(1.0, round(req.speed - 0.05, 2)),
        remove_silence=req.remove_silence,
        anti_jump_cut=req.anti_jump_cut,
        overlay_style="xhs_editorial" if (req.headline or req.caption) else "none",
        headline=req.headline,
        caption=req.caption,
        segments_in=req.segments,
    )
    return [dy_job, xhs_job]


def _save_and_validate_bgm(bgm_file: UploadFile, prefix: str, batch_id: str) -> Path:
    filename = bgm_file.filename or ""
    b_ext = Path(filename).suffix.lower()
    if b_ext not in SUPPORTED_AUDIO_EXTENSIONS:
        supported_label = " / ".join(ext.lstrip(".").upper() for ext in SUPPORTED_AUDIO_EXTENSIONS[:12])
        raise HTTPException(
            status_code=400,
            detail=f"不支持的音乐格式：{filename or '未知文件'}。支持 {supported_label} 等常见音频格式",
        )
    temp_path = BGM_DIR / f"{prefix}-{batch_id}{b_ext}"
    with temp_path.open("wb") as bf:
        shutil.copyfileobj(bgm_file.file, bf)
    meta = probe_video(temp_path)
    if not meta.get("has_audio"):
        temp_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=400,
            detail=f"无法解析音频轨道，请确认音乐文件未损坏：{filename}",
        )
    return temp_path


@app.post("/api/edit/bgm/preview")
async def preview_custom_bgm(bgm_file: UploadFile = File(...)):
    batch_id = uuid.uuid4().hex[:8]
    raw_path: Path | None = None
    out_path: Path | None = None
    try:
        raw_path = _save_and_validate_bgm(bgm_file, "preview-raw", batch_id)
        out_path = BGM_DIR / f"preview-out-{batch_id}.m4a"
        if not normalize_audio_to_m4a(raw_path, out_path, max_duration=90.0):
            raise HTTPException(status_code=400, detail="音乐转码试听失败，请检查文件是否损坏")
        data = out_path.read_bytes()
        return Response(content=data, media_type="audio/mp4")
    finally:
        if raw_path and raw_path.exists():
            raw_path.unlink(missing_ok=True)
        if out_path and out_path.exists():
            out_path.unlink(missing_ok=True)


@app.get("/api/edit/bgm/{preset}")
def preview_builtin_bgm(preset: str):
    if preset not in VALID_BGM_PRESETS:
        raise HTTPException(status_code=404, detail="未知 BGM 预设")
    path = ensure_builtin_bgm(BGM_DIR, preset)
    if not path or not path.exists():
        raise HTTPException(status_code=500, detail="内置 BGM 生成失败")
    return FileResponse(path, media_type="audio/mp4")


@app.post("/api/edit/multi-clip")
async def run_multi_clip_auto_edit(
    files: list[UploadFile] = File(...),
    bgm_file: Optional[UploadFile] = File(None),
    title: str = Form("多片段自动混剪成片"),
    target_platform: str = Form("douyin"),
    aspect_ratio: str = Form("9:16"),
    speed: float = Form(1.1),
    max_sec_per_clip: float = Form(4.0),
    clip_durations: str = Form(""),
    remove_silence: bool = Form(True),
    anti_jump_cut: bool = Form(True),
    camera_motion: str = Form("static"),
    transition: str = Form("fade"),
    bgm_preset: str = Form("none"),
    bgm_mode: str = Form("duck"),
    overlay_style: str = Form("douyin_neon"),
    headline: str = Form(""),
    caption: str = Form(""),
) -> dict[str, Any]:
    if not files:
        raise HTTPException(status_code=400, detail="请至少上传 1 个视频片段")
    if target_platform not in ("douyin", "xiaohongshu"):
        target_platform = "douyin"
    if aspect_ratio not in ("original", "9:16", "3:4", "16:9"):
        aspect_ratio = "9:16"
    if overlay_style not in (
        "none",
        "douyin_neon",
        "xhs_editorial",
        "minimal_gold",
        "cyber_glitch",
        "variety_pop",
        "cinema_sub",
    ):
        overlay_style = "none"
    if transition not in VALID_TRANSITIONS:
        transition = "fade"
    if bgm_mode not in ("duck", "music_only"):
        bgm_mode = "duck"

    saved_paths: list[Path] = []
    temp_bgm_path: Path | None = None
    batch_id = uuid.uuid4().hex[:8]
    try:
        for idx, up in enumerate(files):
            ext = Path(up.filename or f"clip_{idx}.mp4").suffix.lower() or ".mp4"
            if ext not in (".mp4", ".mov", ".webm", ".mkv", ".avi"):
                raise HTTPException(status_code=400, detail=f"不支持的视频格式：{up.filename}")
            dest = UPLOADS_DIR / f"clip-{batch_id}-{idx}{ext}"
            with dest.open("wb") as f:
                shutil.copyfileobj(up.file, f)
            saved_paths.append(dest)

        resolved_bgm: Path | None = None
        if bgm_file and bgm_file.filename:
            temp_bgm_path = _save_and_validate_bgm(bgm_file, "custom", batch_id)
            resolved_bgm = temp_bgm_path
        elif bgm_preset in VALID_BGM_PRESETS:
            resolved_bgm = ensure_builtin_bgm(BGM_DIR, bgm_preset)

        job_id = f"job-{uuid.uuid4().hex[:10]}"
        out_path = EXPORTS_DIR / f"{job_id}.mp4"
        now = utc_now_iso()

        parsed_clip_durs: list[float] | None = None
        if clip_durations.strip():
            try:
                raw_list = json.loads(clip_durations)
                if isinstance(raw_list, list):
                    parsed_clip_durs = [float(x) for x in raw_list]
            except Exception:
                parsed_clip_durs = None

        render_info = render_multi_clip_edit(
            clip_paths=saved_paths,
            output_path=out_path,
            aspect_ratio=aspect_ratio,
            speed=speed,
            max_sec_per_clip=max_sec_per_clip,
            clip_max_durations=parsed_clip_durs,
            camera_motion=camera_motion if camera_motion in VALID_CAMERA_MOTIONS else "static",
            remove_silence=remove_silence,
            anti_jump_cut=anti_jump_cut,
            transition=transition,
            bgm_path=resolved_bgm,
            bgm_mode=bgm_mode,
            overlay_style=overlay_style,
            headline=headline,
            caption=caption,
        )

        final_title = title.strip() or f"多片段混剪 ({len(saved_paths)}段)"
        conn = get_conn()
        try:
            conn.execute(
                """
                INSERT INTO edit_jobs (
                    id, video_id, video_title, recipe_id, title, target_platform,
                    aspect_ratio, speed, status, output_path, output_duration,
                    segments_count, error_message, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    job_id,
                    f"multi-{batch_id}",
                    f"{len(saved_paths)} 个上传片段",
                    None,
                    final_title,
                    target_platform,
                    aspect_ratio,
                    speed,
                    "completed",
                    str(out_path),
                    render_info["duration"],
                    render_info["segments_count"],
                    "",
                    now,
                ),
            )
            conn.commit()
        finally:
            conn.close()

        return {
            "id": job_id,
            "video_id": f"multi-{batch_id}",
            "video_title": f"{len(saved_paths)} 个上传片段",
            "recipe_id": None,
            "title": final_title,
            "target_platform": target_platform,
            "aspect_ratio": aspect_ratio,
            "speed": speed,
            "status": "completed",
            "output_url": f"/media/exports/{out_path.name}",
            "output_duration": render_info["duration"],
            "segments_count": render_info["segments_count"],
            "error_message": "",
            "created_at": now,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"多片段自动剪辑失败: {exc}") from exc
    finally:
        for p in saved_paths:
            p.unlink(missing_ok=True)
        if temp_bgm_path and temp_bgm_path.exists():
            temp_bgm_path.unlink(missing_ok=True)


@app.post("/api/edit/ai-director")
async def run_ai_director_auto_edit(
    files: list[UploadFile] = File(...),
    prompt: str = Form("帮我剪成一条15秒抖音爆款快切视频，自动挑最精彩高光段并配吸睛标题"),
    bgm_file: Optional[UploadFile] = File(None),
) -> dict[str, Any]:
    if not files:
        raise HTTPException(status_code=400, detail="请至少上传 1 个视频片段")

    saved_paths: list[Path] = []
    original_names: list[str] = []
    temp_bgm_path: Path | None = None
    batch_id = uuid.uuid4().hex[:8]

    try:
        for idx, up in enumerate(files):
            ext = Path(up.filename or f"clip_{idx}.mp4").suffix.lower() or ".mp4"
            if ext not in (".mp4", ".mov", ".webm", ".mkv", ".avi"):
                raise HTTPException(status_code=400, detail=f"不支持的视频格式：{up.filename}")
            dest = UPLOADS_DIR / f"ai-{batch_id}-{idx}{ext}"
            with dest.open("wb") as f:
                shutil.copyfileobj(up.file, f)
            saved_paths.append(dest)
            original_names.append(up.filename or f"片段{idx + 1}.mp4")

        plan = await plan_ai_director_edit(saved_paths, original_names, prompt)

        ordered_paths: list[Path] = []
        ordered_windows: list[tuple[float, float]] = []
        ordered_motions: list[str] = []
        for item in plan["clip_plan"]:
            ci = int(item["clip_index"])
            if 0 <= ci < len(saved_paths):
                ordered_paths.append(saved_paths[ci])
                ordered_windows.append((float(item["start"]), float(item["end"])))
                ordered_motions.append(str(item.get("camera_motion") or "push_in"))

        if not ordered_paths:
            ordered_paths = saved_paths
            ordered_windows = [(0.0, 4.0) for _ in saved_paths]
            ordered_motions = ["push_in" for _ in saved_paths]

        resolved_bgm: Path | None = None
        if bgm_file and bgm_file.filename:
            temp_bgm_path = _save_and_validate_bgm(bgm_file, "ai-bgm", batch_id)
            resolved_bgm = temp_bgm_path
        elif plan.get("bgm_preset") in ("upbeat_pop", "chill_lofi", "tech_pulse"):
            resolved_bgm = ensure_builtin_bgm(BGM_DIR, plan["bgm_preset"])

        job_id = f"job-{uuid.uuid4().hex[:10]}"
        out_path = EXPORTS_DIR / f"{job_id}.mp4"
        now = utc_now_iso()

        render_info = render_multi_clip_edit(
            clip_paths=ordered_paths,
            output_path=out_path,
            aspect_ratio=plan["aspect_ratio"],
            speed=float(plan["speed"]),
            clip_windows=ordered_windows,
            clip_motions=ordered_motions,
            remove_silence=False,
            anti_jump_cut=False,
            transition=plan["transition"],
            bgm_path=resolved_bgm,
            bgm_mode=plan["bgm_mode"],
            overlay_style=plan["overlay_style"],
            headline=plan.get("headline") or "",
            caption=plan.get("caption") or "",
        )

        final_title = (plan.get("title") or "AI导演自动成片")[:40]
        conn = get_conn()
        try:
            conn.execute(
                """
                INSERT INTO edit_jobs (
                    id, video_id, video_title, recipe_id, title, target_platform,
                    aspect_ratio, speed, status, output_path, output_duration,
                    segments_count, error_message, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    job_id,
                    f"ai-{batch_id}",
                    f"AI导演 · {len(ordered_paths)}段",
                    None,
                    final_title,
                    plan["target_platform"],
                    plan["aspect_ratio"],
                    float(plan["speed"]),
                    "completed",
                    str(out_path),
                    render_info["duration"],
                    render_info["segments_count"],
                    "",
                    now,
                ),
            )
            conn.commit()
        finally:
            conn.close()

        job_obj = {
            "id": job_id,
            "video_id": f"ai-{batch_id}",
            "video_title": f"AI导演 · {len(ordered_paths)}段",
            "recipe_id": None,
            "title": final_title,
            "target_platform": plan["target_platform"],
            "aspect_ratio": plan["aspect_ratio"],
            "speed": float(plan["speed"]),
            "status": "completed",
            "output_url": f"/media/exports/{out_path.name}",
            "output_duration": render_info["duration"],
            "segments_count": render_info["segments_count"],
            "error_message": "",
            "created_at": now,
        }
        return {"job": job_obj, "plan": plan}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"AI 导演自动剪辑失败: {exc}") from exc
    finally:
        for p in saved_paths:
            p.unlink(missing_ok=True)
        if temp_bgm_path and temp_bgm_path.exists():
            temp_bgm_path.unlink(missing_ok=True)


@app.get("/api/edit/jobs")
def list_edit_jobs() -> list[dict[str, Any]]:
    conn = get_conn()
    try:
        rows = conn.execute("SELECT * FROM edit_jobs ORDER BY created_at DESC").fetchall()
        return [
            {
                "id": r["id"],
                "video_id": r["video_id"],
                "video_title": r["video_title"],
                "recipe_id": r["recipe_id"],
                "title": r["title"],
                "target_platform": r["target_platform"],
                "aspect_ratio": r["aspect_ratio"],
                "speed": r["speed"],
                "status": r["status"],
                "output_url": f"/media/exports/{Path(r['output_path']).name}" if r["output_path"] else "",
                "output_duration": r["output_duration"],
                "segments_count": r["segments_count"],
                "error_message": r["error_message"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    finally:
        conn.close()


@app.delete("/api/edit/jobs/failed")
def clear_failed_edit_jobs() -> dict[str, int]:
    conn = get_conn()
    try:
        rows = conn.execute("SELECT id, output_path FROM edit_jobs WHERE status = 'failed'").fetchall()
        conn.execute("DELETE FROM edit_jobs WHERE status = 'failed'")
        conn.commit()
        for r in rows:
            if r["output_path"]:
                Path(r["output_path"]).unlink(missing_ok=True)
        return {"deleted": len(rows)}
    finally:
        conn.close()


@app.delete("/api/edit/jobs/{job_id}")
def delete_edit_job(job_id: str) -> dict[str, bool]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT output_path FROM edit_jobs WHERE id = ?", (job_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="导出任务不存在")
        conn.execute("DELETE FROM edit_jobs WHERE id = ?", (job_id,))
        conn.commit()
        if row["output_path"]:
            Path(row["output_path"]).unlink(missing_ok=True)
        return {"deleted": True}
    finally:
        conn.close()


@app.get("/api/settings/ai")
def read_ai_settings() -> dict[str, Any]:
    return get_ai_settings()


@app.put("/api/settings/ai")
def update_ai_settings(cfg: AISettingsModel) -> dict[str, Any]:
    return save_ai_settings(cfg.model_dump())


@app.post("/api/settings/ai/test")
async def test_ai_settings(cfg: AISettingsModel) -> dict[str, Any]:
    if not (cfg.api_key or "").strip():
        return {"ok": False, "latency_ms": 0, "message": "请先填写 API Key 再测试连通性"}
    base_url = (cfg.base_url or "https://api.openai.com/v1").rstrip("/")
    model = (cfg.model or "gpt-4o-mini").strip()
    t0 = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {cfg.api_key.strip()}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "max_tokens": 12,
                    "messages": [{"role": "user", "content": "ping"}],
                },
            )
            ms = int((time.perf_counter() - t0) * 1000)
            if resp.status_code == 200:
                return {"ok": True, "latency_ms": ms, "message": f"连接成功（{model} · {ms}ms）"}
            return {
                "ok": False,
                "latency_ms": ms,
                "message": f"接口返回 {resp.status_code}：{resp.text[:160]}",
            }
    except Exception as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        return {"ok": False, "latency_ms": ms, "message": f"连接失败：{exc}"}


@app.get("/api/system/status")
def get_system_status() -> dict[str, Any]:
    def dir_stats(d: Path) -> tuple[int, float]:
        if not d.exists():
            return 0, 0.0
        files = [f for f in d.iterdir() if f.is_file()]
        total_mb = round(sum(f.stat().st_size for f in files) / (1024 * 1024), 2)
        return len(files), total_mb

    up_cnt, up_mb = dir_stats(UPLOADS_DIR)
    ex_cnt, ex_mb = dir_stats(EXPORTS_DIR)
    bgm_cnt, bgm_mb = dir_stats(BGM_DIR)
    db_mb = round(DB_PATH.stat().st_size / (1024 * 1024), 2) if DB_PATH.exists() else 0.0
    return {
        "ffmpeg_bin": get_ffmpeg_bin(),
        "db_size_mb": db_mb,
        "uploads_count": up_cnt,
        "uploads_mb": up_mb,
        "exports_count": ex_cnt,
        "exports_mb": ex_mb,
        "bgm_count": bgm_cnt,
        "bgm_mb": bgm_mb,
    }


@app.post("/api/system/cleanup-exports")
def cleanup_exports() -> dict[str, int]:
    conn = get_conn()
    try:
        failed_del = conn.execute("DELETE FROM edit_jobs WHERE status = 'failed'").rowcount
        active_paths = {
            Path(r["output_path"]).name
            for r in conn.execute("SELECT output_path FROM edit_jobs WHERE output_path != ''").fetchall()
        }
        conn.commit()
    finally:
        conn.close()

    orphan_files = 0
    if EXPORTS_DIR.exists():
        for f in EXPORTS_DIR.iterdir():
            if f.is_file() and f.name not in active_paths:
                f.unlink(missing_ok=True)
                orphan_files += 1
    return {"failed_jobs_deleted": failed_del, "orphan_files_deleted": orphan_files}


@app.get("/api/system/paths")
def get_system_paths() -> dict[str, str]:
    return {
        "exports_dir": str(EXPORTS_DIR.resolve()),
        "uploads_dir": str(UPLOADS_DIR.resolve()),
    }


@app.get("/api/radar/hot")
async def get_hot_trends(platform: Optional[str] = None) -> dict[str, Any]:
    purge_dirty_xhs_trends()
    conn = get_conn()
    try:
        dy_cnt = conn.execute("SELECT COUNT(*) AS c FROM hot_trends WHERE platform = 'douyin' AND keyword = ''").fetchone()["c"]
        xhs_cnt = conn.execute("SELECT COUNT(*) AS c FROM hot_trends WHERE platform = 'xiaohongshu' AND keyword = ''").fetchone()["c"]
    finally:
        conn.close()

    if dy_cnt == 0 or xhs_cnt == 0:
        await sync_hot_billboards()

    conn = get_conn()
    try:
        q = "SELECT * FROM hot_trends WHERE keyword = ''"
        params: list[Any] = []
        if platform in ("douyin", "xiaohongshu"):
            q += " AND platform = ?"
            params.append(platform)
        q += " ORDER BY platform ASC, rank_pos ASC, hot_value DESC"
        rows = conn.execute(q, params).fetchall()
        items = [dict(r) for r in rows]
        return {
            "config": get_radar_settings(),
            "douyin": [x for x in items if x["platform"] == "douyin"],
            "xiaohongshu": [x for x in items if x["platform"] == "xiaohongshu"],
        }
    finally:
        conn.close()


@app.post("/api/radar/sync")
async def trigger_radar_sync() -> dict[str, Any]:
    return await sync_hot_billboards()


@app.post("/api/radar/search")
async def radar_keyword_search(req: KeywordSearchRequest) -> dict[str, Any]:
    items = await search_keyword_hot_videos(
        keyword=req.keyword,
        platform=req.platform,
        min_heat=req.min_heat,
        limit=req.limit,
    )
    return {
        "keyword": req.keyword.strip(),
        "platform": req.platform,
        "count": len(items),
        "items": items,
    }


@app.get("/api/radar/watchlist")
def list_watch_keywords() -> list[dict[str, Any]]:
    conn = get_conn()
    try:
        rows = conn.execute("SELECT * FROM watch_keywords ORDER BY created_at DESC").fetchall()
        return [
            {
                "id": r["id"],
                "keyword": r["keyword"],
                "platform": r["platform"],
                "auto_enabled": bool(r["auto_enabled"]),
                "last_captured_at": r["last_captured_at"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    finally:
        conn.close()


@app.post("/api/radar/watchlist")
def add_watch_keyword(req: WatchKeywordCreateRequest) -> dict[str, Any]:
    kw = req.keyword.strip()
    now = utc_now_iso()
    kw_id = f"kw-{uuid.uuid4().hex[:8]}"
    conn = get_conn()
    try:
        existing = conn.execute("SELECT * FROM watch_keywords WHERE keyword = ?", (kw,)).fetchone()
        if existing:
            return {
                "id": existing["id"],
                "keyword": existing["keyword"],
                "platform": existing["platform"],
                "auto_enabled": bool(existing["auto_enabled"]),
                "last_captured_at": existing["last_captured_at"],
                "created_at": existing["created_at"],
            }
        conn.execute(
            """
            INSERT INTO watch_keywords (id, keyword, platform, auto_enabled, last_captured_at, created_at)
            VALUES (?, ?, ?, 1, '', ?)
            """,
            (kw_id, kw, req.platform, now),
        )
        conn.commit()
        return {
            "id": kw_id,
            "keyword": kw,
            "platform": req.platform,
            "auto_enabled": True,
            "last_captured_at": "",
            "created_at": now,
        }
    finally:
        conn.close()


@app.delete("/api/radar/watchlist/{kw_id}")
def delete_watch_keyword(kw_id: str) -> dict[str, bool]:
    conn = get_conn()
    try:
        conn.execute("DELETE FROM watch_keywords WHERE id = ?", (kw_id,))
        conn.commit()
        return {"deleted": True}
    finally:
        conn.close()


@app.post("/api/radar/watchlist/refresh-all")
async def refresh_all_watchlist_keywords() -> dict[str, Any]:
    conn = get_conn()
    try:
        rows = conn.execute("SELECT keyword, platform FROM watch_keywords WHERE auto_enabled = 1").fetchall()
    finally:
        conn.close()

    total_found = 0
    all_items: list[dict[str, Any]] = []
    for r in rows:
        found = await search_keyword_hot_videos(r["keyword"], r["platform"], min_heat=65, limit=6)
        total_found += len(found)
        all_items.extend(found)

    all_items.sort(key=lambda x: (x["heat_score"], x["hot_value"]), reverse=True)
    return {
        "keywords_refreshed": len(rows),
        "total_items": total_found,
        "items": all_items[:20],
    }


@app.get("/api/radar/config")
def read_radar_config() -> dict[str, Any]:
    return get_radar_settings()


@app.put("/api/radar/config")
def update_radar_config(cfg: RadarConfigModel) -> dict[str, Any]:
    return save_radar_settings(cfg.model_dump())


@app.post("/api/radar/import-to-library")
def import_radar_item_to_library(req: RadarImportRequest) -> dict[str, Any]:
    conn = get_conn()
    try:
        if req.url:
            existing = conn.execute("SELECT * FROM videos WHERE share_url = ?", (req.url,)).fetchone()
            if existing:
                has_an = (
                    conn.execute("SELECT 1 FROM analyses WHERE video_id = ?", (existing["id"],)).fetchone()
                    is not None
                )
                return row_to_video_dict(existing, has_an)

        video_id = f"radar-{uuid.uuid4().hex[:10]}"
        est_likes = max(1200, int((req.hot_value or req.heat_score * 10000) / 85))
        est_collects = int(est_likes * (0.95 if req.platform == "xiaohongshu" else 0.42))
        est_shares = int(est_likes * 0.18)
        est_comments = int(est_likes * 0.06)
        est_views = est_likes * 14
        eng, viral = compute_engagement_and_viral(
            est_likes, est_comments, est_shares, est_collects, est_views
        )
        viral = max(viral, min(99, req.heat_score))
        tags = [t for t in (req.keyword, req.tag_label, "热点捕获") if t]
        now = utc_now_iso()

        conn.execute(
            """
            INSERT INTO videos (
                id, platform, title, author, category, tags_json, share_url, description,
                likes, comments, shares, collects, views, engagement_rate, viral_score,
                duration, width, height, fps, file_path, thumbnail_path, is_sample, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                video_id,
                req.platform,
                req.title.strip()[:80],
                "抖音热点榜" if req.platform == "douyin" else "小红书热门发现",
                req.keyword or "热门趋势",
                json.dumps(list(dict.fromkeys(tags)), ensure_ascii=False),
                req.url,
                req.description[:280],
                est_likes,
                est_comments,
                est_shares,
                est_collects,
                est_views,
                eng,
                viral,
                15.0,
                720,
                1280 if req.platform == "douyin" else 960,
                30.0,
                "",
                "",
                0,
                now,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
        return row_to_video_dict(row, False)
    finally:
        conn.close()


# ============================================================
# Viral Topic Distill Module (爆款选题蒸馏工作台)
# ============================================================

TOPIC_COLLECT_JOBS: dict[str, dict[str, Any]] = {}


async def _run_topic_collect_job(job_id: str, cfg: dict[str, Any]) -> None:
    job = TOPIC_COLLECT_JOBS[job_id]

    def on_progress(done: int, total: int, label: str, runs: list[dict[str, Any]]) -> None:
        job["done"] = done
        job["total"] = total
        job["current_label"] = label
        job["runs"] = runs

    try:
        snapshot = await collect_from_monid(cfg, progress_cb=on_progress)
        saved = save_topic_snapshot("latest-live", "live", snapshot)
        job["status"] = "completed"
        job["done"] = max(job["total"], len(saved.get("runs") or []))
        job["total"] = job["done"]
        job["current_label"] = f"采集完成，共获取 {saved['stats']['total_items']} 条跨平台数据"
        job["runs"] = saved.get("runs") or []
        job["snapshot"] = saved
    except Exception as exc:
        job["status"] = "failed"
        job["error"] = str(exc)
        job["current_label"] = f"采集失败：{exc}"


@app.post("/api/topics/collect/start")
async def api_start_collect_topics(req: TopicDistillCollectRequest) -> dict[str, Any]:
    if req.config is not None:
        cfg = save_topic_distill_config(req.config.model_dump())
    else:
        cfg = get_topic_distill_config()

    if not str(cfg.get("monid_api_key") or "").strip():
        raise HTTPException(status_code=400, detail="请先填写 Monid API Key 后再开始多平台采集")

    est = estimate_plan_cost(cfg)
    total = est["free_calls"] + est["paid_calls"]
    if total <= 0:
        raise HTTPException(status_code=400, detail="请至少填写一个赛道关键词、对标频道或对标账号")

    job_id = f"tc-{uuid.uuid4().hex[:10]}"
    TOPIC_COLLECT_JOBS[job_id] = {
        "job_id": job_id,
        "status": "running",
        "done": 0,
        "total": total,
        "current_label": "正在启动多平台采集任务...",
        "runs": [],
        "error": "",
        "snapshot": None,
        "started_at": utc_now_iso(),
    }
    asyncio.create_task(_run_topic_collect_job(job_id, cfg))
    return TOPIC_COLLECT_JOBS[job_id]


@app.get("/api/topics/collect/status/{job_id}")
def api_get_collect_status(job_id: str) -> dict[str, Any]:
    job = TOPIC_COLLECT_JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="采集任务不存在或已过期")
    return job


@app.get("/api/topics/config")
def api_get_topic_config() -> dict[str, Any]:
    cfg = get_topic_distill_config()
    return {
        "config": cfg,
        "plan_estimate": estimate_plan_cost(cfg),
    }


@app.put("/api/topics/config")
def api_save_topic_config(req: TopicDistillConfigModel) -> dict[str, Any]:
    saved = save_topic_distill_config(req.model_dump())
    return {
        "config": saved,
        "plan_estimate": estimate_plan_cost(saved),
    }


@app.post("/api/topics/monid/balance")
async def api_check_monid_balance(req: MonidBalanceRequest) -> dict[str, Any]:
    cfg = get_topic_distill_config()
    key = (req.api_key if req.api_key is not None else cfg.get("monid_api_key", "")) or ""
    return await check_monid_balance(key)


@app.get("/api/topics/snapshot")
def api_get_topic_snapshot() -> dict[str, Any]:
    cfg = get_topic_distill_config()
    snap = get_latest_topic_snapshot()
    if not snap:
        sample = build_sample_snapshot(cfg)
        snap = save_topic_snapshot("sample-default", "sample", sample)
    else:
        snap["plan_estimate"] = estimate_plan_cost(cfg)
    return snap


@app.post("/api/topics/load-sample")
def api_load_topic_sample() -> dict[str, Any]:
    cfg = get_topic_distill_config()
    sample = build_sample_snapshot(cfg)
    return save_topic_snapshot("sample-default", "sample", sample)


@app.post("/api/topics/collect")
async def api_collect_topics(req: TopicDistillCollectRequest) -> dict[str, Any]:
    if req.config is not None:
        cfg = save_topic_distill_config(req.config.model_dump())
    else:
        cfg = get_topic_distill_config()
    try:
        snapshot = await collect_from_monid(cfg)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return save_topic_snapshot("latest-live", "live", snapshot)


@app.post("/api/topics/distill")
async def api_distill_topics(req: TopicDistillGenerateRequest) -> dict[str, Any]:
    cfg = get_topic_distill_config()
    snap = get_latest_topic_snapshot()
    if not snap:
        snap = build_sample_snapshot(cfg)
    updated = await distill_topics_from_snapshot(
        snap,
        cfg,
        use_monid_gemini=req.use_monid_gemini,
        focus_note=req.focus_note,
    )
    snap_id = str(snap.get("snapshot_id") or "latest-live")
    mode = str(snap.get("mode") or "sample")
    return save_topic_snapshot(snap_id, mode, updated)


@app.post("/api/topics/draft")
async def api_generate_topic_draft(req: TopicDraftRequest) -> dict[str, Any]:
    cfg = get_topic_distill_config()
    snap = get_latest_topic_snapshot()
    if not snap:
        snap = build_sample_snapshot(cfg)
    topic = next((t for t in snap.get("topics", []) if t.get("id") == req.topic_id), None)
    if not topic:
        raise HTTPException(status_code=404, detail="未找到指定选题")
    return await generate_topic_draft(topic, req.draft_type, cfg)


@app.post("/api/topics/mark-done")
def api_mark_topic_done(req: TopicMarkDoneRequest) -> dict[str, Any]:
    snap = get_latest_topic_snapshot()
    if not snap:
        raise HTTPException(status_code=404, detail="尚无选题快照")
    found = False
    for t in snap.get("topics", []):
        if t.get("id") == req.topic_id:
            t["done"] = bool(req.done)
            found = True
            break
    if not found:
        raise HTTPException(status_code=404, detail="未找到指定选题")
    snap_id = str(snap.get("snapshot_id") or "sample-default")
    mode = str(snap.get("mode") or "sample")
    return save_topic_snapshot(snap_id, mode, snap)


# Serve built React frontend for unified PC Web & Desktop mode when dist/ exists
FRONTEND_DIST_DIR = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
if (FRONTEND_DIST_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST_DIR / "assets")), name="frontend-assets")


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path.startswith("api/") or full_path.startswith("media/"):
        raise HTTPException(status_code=404, detail="Not found")
    index_file = FRONTEND_DIST_DIR / "index.html"
    if index_file.exists():
        candidate = FRONTEND_DIST_DIR / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(index_file)
    return {
        "service": "clip-pulse-backend",
        "message": "Frontend not built yet. Run frontend dev server at http://127.0.0.1:5175 or run `npm run build` in frontend/.",
    }
