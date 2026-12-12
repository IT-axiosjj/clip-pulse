from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
STORAGE_DIR = BASE_DIR / "storage"
UPLOADS_DIR = STORAGE_DIR / "uploads"
EXPORTS_DIR = STORAGE_DIR / "exports"
THUMBNAILS_DIR = STORAGE_DIR / "thumbnails"
BGM_DIR = STORAGE_DIR / "bgm"
DB_PATH = DATA_DIR / "clip_pulse.db"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def ensure_dirs() -> None:
    for d in (DATA_DIR, UPLOADS_DIR, EXPORTS_DIR, THUMBNAILS_DIR, BGM_DIR):
        d.mkdir(parents=True, exist_ok=True)


def get_conn() -> sqlite3.Connection:
    ensure_dirs()
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = get_conn()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS videos (
                id TEXT PRIMARY KEY,
                platform TEXT NOT NULL,
                title TEXT NOT NULL,
                author TEXT NOT NULL,
                category TEXT NOT NULL,
                tags_json TEXT NOT NULL DEFAULT '[]',
                share_url TEXT NOT NULL DEFAULT '',
                description TEXT NOT NULL DEFAULT '',
                likes INTEGER NOT NULL DEFAULT 0,
                comments INTEGER NOT NULL DEFAULT 0,
                shares INTEGER NOT NULL DEFAULT 0,
                collects INTEGER NOT NULL DEFAULT 0,
                views INTEGER NOT NULL DEFAULT 0,
                engagement_rate REAL NOT NULL DEFAULT 0.0,
                viral_score INTEGER NOT NULL DEFAULT 0,
                duration REAL NOT NULL DEFAULT 0.0,
                width INTEGER NOT NULL DEFAULT 0,
                height INTEGER NOT NULL DEFAULT 0,
                fps REAL NOT NULL DEFAULT 0.0,
                file_path TEXT NOT NULL DEFAULT '',
                thumbnail_path TEXT NOT NULL DEFAULT '',
                is_sample INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS analyses (
                video_id TEXT PRIMARY KEY,
                mode TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS recipes (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                platform TEXT NOT NULL,
                description TEXT NOT NULL,
                aspect_ratio TEXT NOT NULL,
                speed REAL NOT NULL DEFAULT 1.0,
                remove_silence INTEGER NOT NULL DEFAULT 0,
                hook_seconds REAL NOT NULL DEFAULT 3.0,
                max_duration REAL NOT NULL DEFAULT 20.0,
                transition TEXT NOT NULL DEFAULT 'fade',
                bgm_preset TEXT NOT NULL DEFAULT 'upbeat_pop',
                overlay_style TEXT NOT NULL DEFAULT 'douyin_neon',
                tags_json TEXT NOT NULL DEFAULT '[]',
                is_builtin INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS edit_jobs (
                id TEXT PRIMARY KEY,
                video_id TEXT NOT NULL,
                video_title TEXT NOT NULL,
                recipe_id TEXT,
                title TEXT NOT NULL,
                target_platform TEXT NOT NULL,
                aspect_ratio TEXT NOT NULL,
                speed REAL NOT NULL DEFAULT 1.0,
                status TEXT NOT NULL,
                output_path TEXT NOT NULL DEFAULT '',
                output_duration REAL NOT NULL DEFAULT 0.0,
                segments_count INTEGER NOT NULL DEFAULT 0,
                error_message TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS hot_trends (
                id TEXT PRIMARY KEY,
                platform TEXT NOT NULL,
                source_type TEXT NOT NULL,
                keyword TEXT NOT NULL DEFAULT '',
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                url TEXT NOT NULL DEFAULT '',
                cover_url TEXT NOT NULL DEFAULT '',
                hot_value INTEGER NOT NULL DEFAULT 0,
                heat_score INTEGER NOT NULL DEFAULT 80,
                video_count INTEGER NOT NULL DEFAULT 0,
                tag_label TEXT NOT NULL DEFAULT '',
                rank_pos INTEGER NOT NULL DEFAULT 0,
                captured_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS watch_keywords (
                id TEXT PRIMARY KEY,
                keyword TEXT NOT NULL UNIQUE,
                platform TEXT NOT NULL DEFAULT 'all',
                auto_enabled INTEGER NOT NULL DEFAULT 1,
                last_captured_at TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS topic_distill_snapshots (
                id TEXT PRIMARY KEY,
                mode TEXT NOT NULL DEFAULT 'sample',
                payload_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            """
        )
        conn.commit()
        _migrate_recipes_columns(conn)
        _seed_builtin_recipes(conn)
        _seed_default_settings(conn)
        _seed_default_watch_keywords(conn)
    finally:
        conn.close()


def _migrate_recipes_columns(conn: sqlite3.Connection) -> None:
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(recipes)").fetchall()}
    if "transition" not in cols:
        conn.execute("ALTER TABLE recipes ADD COLUMN transition TEXT NOT NULL DEFAULT 'fade'")
    if "bgm_preset" not in cols:
        conn.execute("ALTER TABLE recipes ADD COLUMN bgm_preset TEXT NOT NULL DEFAULT 'upbeat_pop'")
    if "overlay_style" not in cols:
        conn.execute("ALTER TABLE recipes ADD COLUMN overlay_style TEXT NOT NULL DEFAULT 'douyin_neon'")
    conn.commit()


def _seed_builtin_recipes(conn: sqlite3.Connection) -> None:
    cur = conn.execute("SELECT COUNT(*) AS c FROM recipes")
    if cur.fetchone()["c"] > 0:
        return

    now = utc_now_iso()
    builtins = [
        (
            "recipe-dy-fast-hook",
            "抖音 3 秒黄金钩子快切",
            "douyin",
            "强化前 3 秒高能吸睛开场，自动加速 1.15x 并裁切为 9:16 竖屏，适合知识口播与测评种草。",
            "9:16",
            1.15,
            1,
            3.0,
            18.0,
            json.dumps(["强节奏", "9:16竖屏", "去静音", "完播提升"], ensure_ascii=False),
            1,
            now,
        ),
        (
            "recipe-xhs-clean-34",
            "小红书 3:4 精致干货模板",
            "xiaohongshu",
            "适配小红书经典 3:4 视觉比例，保持 1.05x 清晰叙事节奏，突出核心步骤与对比画面。",
            "3:4",
            1.05,
            0,
            2.5,
            25.0,
            json.dumps(["3:4画幅", "高收藏率", "精致感", "实用干货"], ensure_ascii=False),
            1,
            now,
        ),
        (
            "recipe-highlight-compact",
            "双平台高能精华浓缩版",
            "douyin",
            "自动提取分析后的高分高光片段，跳过冗长铺垫，快速生成 12 秒以内引流切片。",
            "9:16",
            1.2,
            1,
            2.5,
            12.0,
            json.dumps(["高光切片", "引流二创", "快节奏"], ensure_ascii=False),
            1,
            now,
        ),
    ]
    conn.executemany(
        """
        INSERT INTO recipes (
            id, name, platform, description, aspect_ratio, speed,
            remove_silence, hook_seconds, max_duration, tags_json, is_builtin, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        builtins,
    )
    conn.commit()


def _seed_default_settings(conn: sqlite3.Connection) -> None:
    cur = conn.execute("SELECT value_json FROM settings WHERE key = 'ai_config'")
    if cur.fetchone() is None:
        default_cfg = {
            "provider_name": "OpenAI Compatible",
            "base_url": "https://api.openai.com/v1",
            "api_key": "",
            "model": "gpt-4o-mini",
            "enabled": False,
        }
        conn.execute(
            "INSERT INTO settings (key, value_json) VALUES ('ai_config', ?)",
            (json.dumps(default_cfg, ensure_ascii=False),),
        )
    cur_radar = conn.execute("SELECT value_json FROM settings WHERE key = 'radar_config'")
    if cur_radar.fetchone() is None:
        radar_cfg = {
            "auto_capture_enabled": True,
            "interval_minutes": 30,
            "last_sync_at": "",
        }
        conn.execute(
            "INSERT INTO settings (key, value_json) VALUES ('radar_config', ?)",
            (json.dumps(radar_cfg, ensure_ascii=False),),
        )
    conn.commit()


def _seed_default_watch_keywords(conn: sqlite3.Connection) -> None:
    cur = conn.execute("SELECT COUNT(*) AS c FROM watch_keywords")
    if cur.fetchone()["c"] > 0:
        return
    now = utc_now_iso()
    defaults = [
        ("kw-ai-tools", "AI工具", "all", 1, "", now),
        ("kw-diet", "减脂餐", "all", 1, "", now),
        ("kw-desk", "桌面改造", "douyin", 1, "", now),
        ("kw-home", "租房改造", "xiaohongshu", 1, "", now),
    ]
    conn.executemany(
        """
        INSERT INTO watch_keywords (id, keyword, platform, auto_enabled, last_captured_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        defaults,
    )
    conn.commit()


def get_radar_settings() -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT value_json FROM settings WHERE key = 'radar_config'").fetchone()
        if not row:
            return {"auto_capture_enabled": True, "interval_minutes": 30, "last_sync_at": ""}
        return json.loads(row["value_json"])
    finally:
        conn.close()


def save_radar_settings(cfg: dict[str, Any]) -> dict[str, Any]:
    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO settings (key, value_json) VALUES ('radar_config', ?)
            ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json
            """,
            (json.dumps(cfg, ensure_ascii=False),),
        )
        conn.commit()
        return cfg
    finally:
        conn.close()


def get_ai_settings() -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT value_json FROM settings WHERE key = 'ai_config'").fetchone()
        if not row:
            return {
                "provider_name": "OpenAI Compatible",
                "base_url": "https://api.openai.com/v1",
                "api_key": "",
                "model": "gpt-4o-mini",
                "enabled": False,
            }
        return json.loads(row["value_json"])
    finally:
        conn.close()


def save_ai_settings(cfg: dict[str, Any]) -> dict[str, Any]:
    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO settings (key, value_json) VALUES ('ai_config', ?)
            ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json
            """,
            (json.dumps(cfg, ensure_ascii=False),),
        )
        conn.commit()
        return cfg
    finally:
        conn.close()


def default_topic_distill_config() -> dict[str, Any]:
    return {
        "monid_api_key": "",
        "positioning_tags": ["AI 工具实测", "Agent 搭建", "出海", "开源"],
        "benchmark_accounts": ["@Lonely__MH", "@Khazix0918", "@MinLiBuilds"],
        "track_keywords": ["AI video", "AI agent", "Qwen4"],
        "youtube_channel": "@TheoreticallyMedia",
        "reddit_subreddits": ["aivideo", "LocalLLaMA"],
        "tiktok_range": "this-month",
        "deep_read": True,
        "xhs_keywords": [],
        "douyin_keywords": [],
        "quota_short_posts": 6,
        "quota_long_articles": 1,
        "quota_videos": 1,
    }


def get_topic_distill_config() -> dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute(
            "SELECT value_json FROM settings WHERE key = 'topic_distill_config'"
        ).fetchone()
        base = default_topic_distill_config()
        if not row:
            return base
        loaded = json.loads(row["value_json"])
        base.update(loaded)
        return base
    finally:
        conn.close()


def save_topic_distill_config(cfg: dict[str, Any]) -> dict[str, Any]:
    conn = get_conn()
    try:
        conn.execute(
            """
            INSERT INTO settings (key, value_json) VALUES ('topic_distill_config', ?)
            ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json
            """,
            (json.dumps(cfg, ensure_ascii=False),),
        )
        conn.commit()
        return cfg
    finally:
        conn.close()


def get_latest_topic_snapshot() -> Optional[dict[str, Any]]:
    conn = get_conn()
    try:
        row = conn.execute(
            "SELECT id, mode, payload_json, created_at FROM topic_distill_snapshots ORDER BY created_at DESC LIMIT 1"
        ).fetchone()
        if not row:
            return None
        payload = json.loads(row["payload_json"])
        payload["snapshot_id"] = row["id"]
        payload["mode"] = row["mode"]
        payload["updated_at"] = row["created_at"]
        return payload
    finally:
        conn.close()


def save_topic_snapshot(snapshot_id: str, mode: str, payload: dict[str, Any]) -> dict[str, Any]:
    conn = get_conn()
    now = utc_now_iso()
    try:
        conn.execute(
            """
            INSERT INTO topic_distill_snapshots (id, mode, payload_json, created_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                mode = excluded.mode,
                payload_json = excluded.payload_json,
                created_at = excluded.created_at
            """,
            (snapshot_id, mode, json.dumps(payload, ensure_ascii=False), now),
        )
        conn.commit()
        payload["snapshot_id"] = snapshot_id
        payload["mode"] = mode
        payload["updated_at"] = now
        return payload
    finally:
        conn.close()


def compute_engagement_and_viral(
    likes: int, comments: int, shares: int, collects: int, views: int
) -> tuple[float, int]:
    total_interactions = likes + comments * 2 + shares * 3 + collects * 2
    base_views = max(views, likes * 8, 1000)
    engagement = round(min((total_interactions / base_views) * 100.0, 99.9), 2)
    # Heuristic viral score 50..99
    volume_bonus = min(35, int((likes + collects + shares) ** 0.35 * 2.2))
    rate_bonus = min(30, int(engagement * 2.4))
    viral_score = max(55, min(99, 34 + volume_bonus + rate_bonus))
    return engagement, viral_score


def row_to_video_dict(row: sqlite3.Row, has_analysis: bool = False) -> dict[str, Any]:
    file_path = row["file_path"] or ""
    thumb_path = row["thumbnail_path"] or ""
    video_url = f"/media/uploads/{Path(file_path).name}" if file_path else ""
    thumb_url = f"/media/thumbnails/{Path(thumb_path).name}" if thumb_path else ""
    return {
        "id": row["id"],
        "platform": row["platform"],
        "title": row["title"],
        "author": row["author"],
        "category": row["category"],
        "tags": json.loads(row["tags_json"] or "[]"),
        "share_url": row["share_url"],
        "description": row["description"],
        "metrics": {
            "likes": row["likes"],
            "comments": row["comments"],
            "shares": row["shares"],
            "collects": row["collects"],
            "views": row["views"],
        },
        "engagement_rate": row["engagement_rate"],
        "viral_score": row["viral_score"],
        "duration": row["duration"],
        "width": row["width"],
        "height": row["height"],
        "fps": row["fps"],
        "video_url": video_url,
        "thumbnail_url": thumb_url,
        "is_sample": bool(row["is_sample"]),
        "has_analysis": has_analysis,
        "created_at": row["created_at"],
    }


def get_video_row(video_id: str) -> Optional[sqlite3.Row]:
    conn = get_conn()
    try:
        return conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
    finally:
        conn.close()
