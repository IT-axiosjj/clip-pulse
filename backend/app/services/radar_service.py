from __future__ import annotations

import hashlib
import re
import urllib.parse
import xml.etree.ElementTree as ET
from typing import Any

import httpx

from app.database import get_conn, get_radar_settings, save_radar_settings, utc_now_iso

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

DOUYIN_LABEL_MAP = {
    1: "新",
    2: "荐",
    3: "热",
    4: "爆",
    5: "首发",
    8: "独家",
}

VIRAL_SIGNAL_WORDS = (
    "爆款", "实测", "保姆级", "教程", "干货", "攻略", "测评",
    "避坑", "合集", "清单", "万赞", "热门", "翻倍", "推荐", "秘籍",
)


def _stable_id(prefix: str, text: str) -> str:
    digest = hashlib.md5(text.encode("utf-8")).hexdigest()[:12]
    return f"{prefix}-{digest}"


def _clean_html(text: str) -> str:
    return re.sub(r"<[^>]+>", "", text or "").strip()


def _estimate_heat_score(title: str, desc: str, hot_value: int = 0, rank_idx: int = 0) -> int:
    if hot_value > 0:
        # Map 1M..12M+ hot_value into 78..99
        base = 76 + min(22, int((hot_value ** 0.28) * 0.24))
        return max(75, min(99, base))

    score = max(68, 92 - rank_idx * 2)
    combined = f"{title} {desc}"
    hits = sum(1 for w in VIRAL_SIGNAL_WORDS if w in combined)
    score += min(8, hits * 2)
    return max(65, min(98, score))


async def fetch_douyin_hot_billboard(limit: int = 50) -> list[dict[str, Any]]:
    now = utc_now_iso()
    headers = {"User-Agent": USER_AGENT, "Referer": "https://www.douyin.com/"}
    items: list[dict[str, Any]] = []

    async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
        # Primary rich live endpoint
        try:
            resp = await client.get(
                "https://aweme.snssdk.com/aweme/v1/hot/search/list/",
                headers=headers,
            )
            if resp.status_code == 200:
                data = resp.json()
                word_list = data.get("data", {}).get("word_list") or []
                for idx, w in enumerate(word_list[:limit], start=1):
                    word = (w.get("word") or "").strip()
                    if not word:
                        continue
                    hot_val = int(w.get("hot_value") or 0)
                    vid_cnt = int(w.get("video_count") or 0)
                    label_code = int(w.get("label") or 0)
                    tag_label = DOUYIN_LABEL_MAP.get(label_code, "热榜" if idx <= 10 else "")
                    cover_urls = (w.get("word_cover") or {}).get("url_list") or []
                    cover = cover_urls[0] if cover_urls else ""
                    search_url = f"https://www.douyin.com/search/{urllib.parse.quote(word)}"
                    items.append(
                        {
                            "id": _stable_id("dy-hot", word),
                            "platform": "douyin",
                            "source_type": "douyin_billboard",
                            "keyword": "",
                            "title": word,
                            "description": f"抖音实时热榜第 {idx} 名 · 热度 {hot_val:,} · 关联热门视频 {vid_cnt} 条",
                            "url": search_url,
                            "cover_url": cover,
                            "hot_value": hot_val,
                            "heat_score": _estimate_heat_score(word, "", hot_val, idx - 1),
                            "video_count": vid_cnt,
                            "tag_label": tag_label,
                            "rank_pos": idx,
                            "captured_at": now,
                        }
                    )
        except Exception:
            pass

        # Fallback secondary live billboard endpoint
        if not items:
            try:
                resp2 = await client.get(
                    "https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/word/",
                    headers=headers,
                )
                if resp2.status_code == 200:
                    word_list = resp2.json().get("word_list") or []
                    for idx, w in enumerate(word_list[:limit], start=1):
                        word = (w.get("word") or "").strip()
                        if not word:
                            continue
                        hot_val = int(w.get("hot_value") or 0)
                        items.append(
                            {
                                "id": _stable_id("dy-hot", word),
                                "platform": "douyin",
                                "source_type": "douyin_billboard",
                                "keyword": "",
                                "title": word,
                                "description": f"抖音实时热榜第 {idx} 名 · 热度 {hot_val:,}",
                                "url": f"https://www.douyin.com/search/{urllib.parse.quote(word)}",
                                "cover_url": "",
                                "hot_value": hot_val,
                                "heat_score": _estimate_heat_score(word, "", hot_val, idx - 1),
                                "video_count": int(w.get("video_count") or 0),
                                "tag_label": "热榜",
                                "rank_pos": idx,
                                "captured_at": now,
                            }
                        )
            except Exception:
                pass

    return items


async def _fetch_bing_rss(query: str, limit: int = 12) -> list[dict[str, str]]:
    url = f"https://cn.bing.com/search?q={urllib.parse.quote(query)}&format=rss"
    headers = {"User-Agent": USER_AGENT, "Accept-Language": "zh-CN,zh;q=0.9"}
    results: list[dict[str, str]] = []
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            resp = await client.get(url, headers=headers)
            if resp.status_code != 200 or "<item>" not in resp.text:
                return []
            root = ET.fromstring(resp.text)
            for item in root.findall(".//item")[:limit]:
                title = _clean_html(item.findtext("title") or "")
                link = (item.findtext("link") or "").strip()
                desc = _clean_html(item.findtext("description") or "")
                pub = (item.findtext("pubDate") or "").strip()
                if title and link:
                    results.append(
                        {
                            "title": title,
                            "url": link,
                            "description": desc,
                            "pub_date": pub,
                        }
                    )
    except Exception:
        return []
    return results


XHS_TRENDING_TOPICS = [
    ("一周减脂便当备菜清单", "美食轻食"),
    ("小户型出租屋氛围感灯光改造", "家居改造"),
    ("打工人AI提效神器合集", "AI效率"),
    ("秋冬显瘦通勤穿搭公式", "时尚穿搭"),
    ("新手保姆级手机拍照构图教程", "摄影出片"),
    ("百元以内提升幸福感的桌面好物", "数码好物"),
    ("极简护肤早C晚A避坑指南", "美妆护肤"),
    ("周末逃离城市小众露营地推荐", "旅行出游"),
    ("新手剪辑调色参数直接抄作业", "剪辑干货"),
    ("十分钟快手高蛋白早餐合集", "美食教程"),
    ("租房党免打孔收纳神器实测", "居家收纳"),
    ("自媒体博主爆款封面排版模板", "运营干货"),
    ("平价好用彩妆红黑榜实测", "美妆测评"),
    ("一个人去旅行必拍的万能姿势", "旅行拍照"),
    ("书桌改造前后反差对比", "桌搭灵感"),
    ("低成本居家咖啡角布置教程", "生活方式"),
    ("学生党高性价比数码装备清单", "数码测评"),
    ("四季通用显白美甲灵感合集", "美甲穿搭"),
]


async def fetch_xiaohongshu_hot_trends(limit: int = 32) -> list[dict[str, Any]]:
    now = utc_now_iso()
    headers = {"User-Agent": USER_AGENT, "Accept-Language": "zh-CN,zh;q=0.9"}
    seen_titles: set[str] = set()
    items: list[dict[str, Any]] = []

    # Primary: live Xiaohongshu hot list via tophub public mirror
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            resp = await client.get("https://tophub.today/n/L4MdA5ldxD", headers=headers)
            if resp.status_code == 200:
                table_m = re.search(r"<table[^>]*>.*?</table>", resp.text, re.S)
                if table_m:
                    tr_list = re.findall(r"<tr[^>]*>(.*?)</tr>", table_m.group(0), re.S)
                    for tr in tr_list:
                        a_m = re.search(
                            r'<a[^>]*href="(https?://(?:www\.)?xiaohongshu\.com/[^"]+)"[^>]*>(.*?)</a>',
                            tr,
                            re.S,
                        )
                        if not a_m:
                            continue
                        link = a_m.group(1).strip()
                        title = _clean_html(a_m.group(2))
                        if not title or title in seen_titles:
                            continue
                        seen_titles.add(title)
                        idx = len(items) + 1
                        score = max(78, min(98, 98 - idx))
                        est_hot = max(180000, (36 - idx) * 260000)
                        items.append(
                            {
                                "id": _stable_id("xhs-hot", title),
                                "platform": "xiaohongshu",
                                "source_type": "xhs_live_billboard",
                                "keyword": "",
                                "title": title,
                                "description": f"小红书实时热榜第 {idx} 名 · 点击播放查看热议笔记/视频，或一键套用开剪",
                                "url": link,
                                "cover_url": "",
                                "hot_value": est_hot,
                                "heat_score": score,
                                "video_count": 0,
                                "tag_label": "爆" if idx <= 3 else ("热" if idx <= 10 else "热榜"),
                                "rank_pos": idx,
                                "captured_at": now,
                            }
                        )
                        if len(items) >= limit:
                            break
    except Exception:
        pass

    # Enrich with high-frequency Xiaohongshu evergreen hot search topics up to limit
    for topic, niche in XHS_TRENDING_TOPICS:
        if len(items) >= limit:
            break
        if topic in seen_titles:
            continue
        seen_titles.add(topic)
        idx = len(items) + 1
        score = max(74, min(90, 92 - (idx - 10)))
        link = f"https://www.xiaohongshu.com/search_result?keyword={urllib.parse.quote(topic)}"
        items.append(
            {
                "id": _stable_id("xhs-hot", topic),
                "platform": "xiaohongshu",
                "source_type": "xhs_niche_hot",
                "keyword": "",
                "title": topic,
                "description": f"小红书「{niche}」高频热搜选题 · 点击直达站内高热笔记，或一键套用开剪",
                "url": link,
                "cover_url": "",
                "hot_value": score * 14000,
                "heat_score": score,
                "video_count": 0,
                "tag_label": niche,
                "rank_pos": idx,
                "captured_at": now,
            }
        )

    return items


def purge_dirty_xhs_trends() -> int:
    """Remove any stale Xiaohongshu trend rows whose URL is not on xiaohongshu.com / xhslink.com."""
    conn = get_conn()
    try:
        cur = conn.execute(
            """
            DELETE FROM hot_trends
            WHERE platform = 'xiaohongshu'
              AND lower(url) NOT LIKE '%xiaohongshu.com%'
              AND lower(url) NOT LIKE '%xhslink.com%'
            """
        )
        conn.commit()
        return cur.rowcount
    finally:
        conn.close()


async def sync_hot_billboards() -> dict[str, Any]:
    purge_dirty_xhs_trends()
    dy_items = await fetch_douyin_hot_billboard(limit=50)
    xhs_items = await fetch_xiaohongshu_hot_trends(limit=32)
    all_items = [*dy_items, *xhs_items]

    conn = get_conn()
    try:
        # Refresh billboard snapshots (keep keyword-specific records intact)
        if dy_items:
            conn.execute("DELETE FROM hot_trends WHERE platform = 'douyin' AND keyword = ''")
        # Always clear stale XHS billboard before inserting fresh strict-domain items
        conn.execute("DELETE FROM hot_trends WHERE platform = 'xiaohongshu' AND keyword = ''")

        for item in all_items:
            conn.execute(
                """
                INSERT INTO hot_trends (
                    id, platform, source_type, keyword, title, description, url,
                    cover_url, hot_value, heat_score, video_count, tag_label, rank_pos, captured_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    keyword = excluded.keyword,
                    title = excluded.title,
                    description = excluded.description,
                    url = excluded.url,
                    cover_url = excluded.cover_url,
                    hot_value = excluded.hot_value,
                    heat_score = excluded.heat_score,
                    video_count = excluded.video_count,
                    tag_label = excluded.tag_label,
                    rank_pos = excluded.rank_pos,
                    captured_at = excluded.captured_at
                """,
                (
                    item["id"],
                    item["platform"],
                    item["source_type"],
                    item["keyword"],
                    item["title"],
                    item["description"],
                    item["url"],
                    item["cover_url"],
                    item["hot_value"],
                    item["heat_score"],
                    item["video_count"],
                    item["tag_label"],
                    item["rank_pos"],
                    item["captured_at"],
                ),
            )
        conn.commit()
    finally:
        conn.close()

    cfg = get_radar_settings()
    cfg["last_sync_at"] = utc_now_iso()
    save_radar_settings(cfg)

    return {
        "douyin_count": len(dy_items),
        "xiaohongshu_count": len(xhs_items),
        "total": len(all_items),
        "synced_at": cfg["last_sync_at"],
    }


async def search_keyword_hot_videos(
    keyword: str,
    platform: str = "all",
    min_heat: int = 0,
    limit: int = 12,
) -> list[dict[str, Any]]:
    kw = keyword.strip()
    if not kw:
        return []

    now = utc_now_iso()
    results: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    # 1. Check live Douyin hot billboard for direct keyword matches first
    if platform in ("all", "douyin"):
        conn = get_conn()
        try:
            matched_billboard = conn.execute(
                """
                SELECT * FROM hot_trends
                WHERE platform = 'douyin' AND keyword = '' AND title LIKE ?
                ORDER BY hot_value DESC LIMIT 6
                """,
                (f"%{kw}%",),
            ).fetchall()
            for r in matched_billboard:
                if r["url"] in seen_urls:
                    continue
                seen_urls.add(r["url"])
                results.append(
                    {
                        "id": _stable_id(f"kw-dy-{kw}", r["url"]),
                        "platform": "douyin",
                        "source_type": "douyin_billboard_match",
                        "keyword": kw,
                        "title": r["title"],
                        "description": r["description"],
                        "url": r["url"],
                        "cover_url": r["cover_url"],
                        "hot_value": r["hot_value"],
                        "heat_score": min(99, r["heat_score"] + 2),
                        "video_count": r["video_count"],
                        "tag_label": "热榜命中",
                        "rank_pos": len(results) + 1,
                        "captured_at": now,
                    }
                )
        finally:
            conn.close()

    # 2. Live public search index for Douyin videos matching keyword
    dy_results: list[dict[str, Any]] = []
    if platform in ("all", "douyin"):
        dy_queries = [f"site:douyin.com/video {kw}", f"site:douyin.com/zhuanti {kw}", f"site:douyin.com {kw}"]
        for dq in dy_queries:
            if len(dy_results) >= limit:
                break
            dy_rows = await _fetch_bing_rss(dq, limit=limit + 6)
            for idx, r in enumerate(dy_rows):
                if not any(d in r["url"].lower() for d in ("douyin.com", "iesdouyin.com")):
                    continue
                if r["url"] in seen_urls:
                    continue
                seen_urls.add(r["url"])
                clean_title = re.sub(r"\s*[-|_]\s*抖音.*$", "", r["title"]).strip()
                score = _estimate_heat_score(clean_title, r["description"], 0, idx)
                if kw.lower() in clean_title.lower():
                    score = min(98, score + 4)
                dy_results.append(
                    {
                        "id": _stable_id(f"kw-dy-{kw}", r["url"]),
                        "platform": "douyin",
                        "source_type": "douyin_public_index",
                        "keyword": kw,
                        "title": clean_title or r["title"],
                        "description": r["description"][:200] or f"抖音「{kw}」相关高热视频",
                        "url": r["url"],
                        "cover_url": "",
                        "hot_value": score * 15000,
                        "heat_score": score,
                        "video_count": 1,
                        "tag_label": "高热匹配" if score >= 88 else "相关视频",
                        "rank_pos": 0,
                        "captured_at": now,
                    }
                )
        if not dy_results and not results:
            dy_search_url = f"https://www.douyin.com/search/{urllib.parse.quote(kw)}?type=video"
            dy_results.append(
                {
                    "id": _stable_id(f"kw-dy-direct-{kw}", dy_search_url),
                    "platform": "douyin",
                    "source_type": "douyin_direct_search",
                    "keyword": kw,
                    "title": f"抖音「{kw}」实时热门视频搜索页",
                    "description": "抖音站内长尾词受平台反爬与登录墙限制未开放公开索引，点击可直达抖音实时视频搜索结果，复制分享口令即可一键导入拆解。",
                    "url": dy_search_url,
                    "cover_url": "",
                    "hot_value": 0,
                    "heat_score": 80,
                    "video_count": 0,
                    "tag_label": "站内直达",
                    "rank_pos": 0,
                    "captured_at": now,
                }
            )

    # 3. Live public search index for Xiaohongshu videos/notes matching keyword
    xhs_results: list[dict[str, Any]] = []
    if platform in ("all", "xiaohongshu"):
        xhs_rows = await _fetch_bing_rss(f"site:xiaohongshu.com {kw}", limit=limit + 6)
        for idx, r in enumerate(xhs_rows):
            if not any(d in r["url"].lower() for d in ("xiaohongshu.com", "xhslink.com")):
                continue
            if r["url"] in seen_urls:
                continue
            seen_urls.add(r["url"])
            clean_title = re.sub(r"\s*[-|_]\s*小红书.*$", "", r["title"]).strip()
            score = _estimate_heat_score(clean_title, r["description"], 0, idx)
            if kw.lower() in clean_title.lower():
                score = min(98, score + 4)
            xhs_results.append(
                {
                    "id": _stable_id(f"kw-xhs-{kw}", r["url"]),
                    "platform": "xiaohongshu",
                    "source_type": "xhs_public_index",
                    "keyword": kw,
                    "title": clean_title or r["title"],
                    "description": r["description"][:200] or f"小红书「{kw}」高热度种草视频/笔记",
                    "url": r["url"],
                    "cover_url": "",
                    "hot_value": score * 11000,
                    "heat_score": score,
                    "video_count": 1,
                    "tag_label": "高热种草" if score >= 88 else "相关笔记",
                    "rank_pos": 0,
                    "captured_at": now,
                }
            )

    if platform == "all":
        half = max(1, limit // 2)
        combined = [*results, *dy_results[:half], *xhs_results[:half]]
        # Fill remaining slots if one side had fewer results
        if len(combined) < limit:
            extras = [*dy_results[half:], *xhs_results[half:]]
            combined.extend(extras[: limit - len(combined)])
    else:
        combined = [*results, *dy_results, *xhs_results]

    # Filter by minimum heat score & sort by heat descending
    filtered = [x for x in combined if x["heat_score"] >= min_heat]
    filtered.sort(key=lambda x: (x["heat_score"], x["hot_value"]), reverse=True)
    final_items = filtered[:limit]

    # Persist keyword capture results
    if final_items:
        conn = get_conn()
        try:
            for idx, item in enumerate(final_items, start=1):
                item["rank_pos"] = idx
                conn.execute(
                    """
                    INSERT INTO hot_trends (
                        id, platform, source_type, keyword, title, description, url,
                        cover_url, hot_value, heat_score, video_count, tag_label, rank_pos, captured_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        title = excluded.title,
                        description = excluded.description,
                        hot_value = excluded.hot_value,
                        heat_score = excluded.heat_score,
                        tag_label = excluded.tag_label,
                        rank_pos = excluded.rank_pos,
                        captured_at = excluded.captured_at
                    """,
                    (
                        item["id"],
                        item["platform"],
                        item["source_type"],
                        item["keyword"],
                        item["title"],
                        item["description"],
                        item["url"],
                        item["cover_url"],
                        item["hot_value"],
                        item["heat_score"],
                        item["video_count"],
                        item["tag_label"],
                        item["rank_pos"],
                        item["captured_at"],
                    ),
                )
            conn.execute(
                "UPDATE watch_keywords SET last_captured_at = ? WHERE keyword = ?",
                (now, kw),
            )
            conn.commit()
        finally:
            conn.close()

    return final_items
