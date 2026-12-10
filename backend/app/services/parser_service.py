from __future__ import annotations

import re
from typing import Any


def parse_share_text(
    share_text: str,
    override_platform: str | None = None,
    override_title: str | None = None,
    override_author: str | None = None,
) -> dict[str, Any]:
    text = (share_text or "").strip()

    # Extract first URL if present
    url_match = re.search(r"https?://[^\s]+", text)
    share_url = url_match.group(0).rstrip(".,，。!！)）") if url_match else ""

    # Detect platform
    lower_text = text.lower()
    if override_platform in ("douyin", "xiaohongshu"):
        platform = override_platform
    elif any(k in lower_text for k in ("xhslink.com", "xiaohongshu.com", "小红书")):
        platform = "xiaohongshu"
    elif any(k in lower_text for k in ("douyin.com", "iesdouyin.com", "v.douyin", "抖音")):
        platform = "douyin"
    else:
        platform = "douyin"

    # Extract hashtags
    tags = [t.strip() for t in re.findall(r"#([^\s#\[\]【】]+)", text) if t.strip()]
    tags = list(dict.fromkeys(tags))[:8]

    # Extract author hint like @xxx
    author_match = re.search(r"@([^\s:：,，/]+)", text)
    author = (override_author or "").strip() or (
        author_match.group(1) if author_match else ("抖音达人" if platform == "douyin" else "小红书博主")
    )

    # Clean title
    cleaned = re.sub(r"https?://[^\s]+", "", text)
    cleaned = re.sub(r"#([^\s#]+)", "", cleaned)
    cleaned = re.sub(r"复制此链接.*?打开|打开抖音.*?查看|复制打开小红书.*?查看", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" -|：:[]【】")

    title = (override_title or "").strip()
    if not title:
        title = cleaned[:48] if cleaned else (
            "抖音爆款灵感视频" if platform == "douyin" else "小红书高赞种草笔记视频"
        )

    return {
        "platform": platform,
        "title": title,
        "author": author,
        "share_url": share_url,
        "tags": tags or (["抖音爆款", "短视频分析"] if platform == "douyin" else ["小红书种草", "干货合集"]),
        "description": text[:280],
    }
