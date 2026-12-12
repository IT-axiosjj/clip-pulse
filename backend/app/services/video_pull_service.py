from __future__ import annotations

import os
import pathlib
import subprocess
import tempfile
import urllib.request
from typing import Any, Optional

import httpx

from app.services.ffmpeg_service import generate_thumbnail, get_ffmpeg_bin, probe_video


def _detect_system_proxy() -> Optional[str]:
    """Detect active HTTP/HTTPS proxy from env or Windows system proxy settings."""
    for key in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"):
        val = (os.environ.get(key) or "").strip()
        if val:
            return val
    try:
        proxies = urllib.request.getproxies()
        for k in ("https", "http"):
            if proxies.get(k):
                return proxies[k]
    except Exception:
        pass
    return None


def _ensure_browser_mp4(src_path: pathlib.Path, dst_path: pathlib.Path) -> pathlib.Path:
    """
    Guarantee the saved file is a browser-compatible H.264 + AAC yuv420p MP4
    with +faststart. If already H.264 MP4, fast-remux; otherwise transcode cleanly.
    """
    ffmpeg = get_ffmpeg_bin()
    meta = probe_video(src_path)
    ext_is_mp4 = src_path.suffix.lower() == ".mp4"

    # Try fast stream copy first if it's already an MP4 container
    if ext_is_mp4 and meta.get("duration", 0) > 0:
        cmd_copy = [
            ffmpeg,
            "-y",
            "-i",
            str(src_path),
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            str(dst_path),
        ]
        res = subprocess.run(cmd_copy, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=90)
        if res.returncode == 0 and dst_path.exists() and dst_path.stat().st_size > 10_000:
            # Verify codec isn't vp9/av1 inside mp4 which breaks some video editors
            stderr_txt = (res.stderr or b"").decode("utf-8", errors="ignore").lower()
            if "h264" in stderr_txt or "avc1" in stderr_txt:
                return dst_path

    # Universal H.264 yuv420p transcode (guarantees playback in Chrome/Electron + FFmpeg editing)
    cmd_enc = [
        ffmpeg,
        "-y",
        "-i",
        str(src_path),
        "-c:v",
        "libx264",
        "-profile:v",
        "main",
        "-level",
        "3.1",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        str(dst_path),
    ]
    res2 = subprocess.run(cmd_enc, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=240)
    if res2.returncode != 0 or not dst_path.exists() or dst_path.stat().st_size < 1000:
        err_tail = (res2.stderr or b"").decode("utf-8", errors="ignore")[-400:]
        raise RuntimeError(f"视频转码标准化失败: {err_tail}")
    return dst_path


def _download_direct_video(
    direct_url: str,
    target_path: pathlib.Path,
    proxy: Optional[str] = None,
    timeout: float = 90.0,
) -> bool:
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        ),
        "Referer": direct_url,
    }
    try:
        with httpx.Client(follow_redirects=True, timeout=timeout, proxy=proxy) as client:
            with client.stream("GET", direct_url, headers=headers) as resp:
                if resp.status_code != 200:
                    return False
                ct = (resp.headers.get("content-type") or "").lower()
                if "text/html" in ct or "application/json" in ct:
                    return False
                total = 0
                with target_path.open("wb") as f:
                    for chunk in resp.iter_bytes(chunk_size=65536):
                        if chunk:
                            f.write(chunk)
                            total += len(chunk)
                            if total > 350 * 1024 * 1024:  # 350MB safety guard
                                raise RuntimeError("视频文件超过 350MB 上限")
                return total > 20_000
    except Exception:
        return False


def pull_video_to_local(
    url: str,
    output_mp4_path: pathlib.Path,
    thumb_path: pathlib.Path,
    direct_video_url: str = "",
    proxy_url: str = "",
) -> dict[str, Any]:
    """
    Pull a real video from YouTube / TikTok / X (Twitter) / Reddit / Douyin /
    Xiaohongshu / Bilibili / direct MP4 URL into `output_mp4_path`, normalize to
    browser-playable H.264 MP4, generate thumbnail, and return extracted metadata.
    """
    clean_url = (url or "").strip()
    clean_direct = (direct_video_url or "").strip()
    if not clean_url and not clean_direct:
        raise RuntimeError("请提供有效的视频链接")

    proxy = (proxy_url or "").strip() or _detect_system_proxy()
    extracted_meta: dict[str, Any] = {
        "title": "",
        "author": "",
        "description": "",
        "tags": [],
        "likes": 0,
        "views": 0,
        "comments": 0,
    }

    output_mp4_path.parent.mkdir(parents=True, exist_ok=True)
    thumb_path.parent.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="clippulse_pull_") as td:
        tmp_dir = pathlib.Path(td)
        raw_downloaded: Optional[pathlib.Path] = None

        # 1) Fast path: direct MP4/media URL (from Monid or direct .mp4 link)
        if clean_direct or clean_url.lower().split("?")[0].endswith((".mp4", ".mov", ".webm", ".m4v")):
            candidate_url = clean_direct or clean_url
            raw_direct = tmp_dir / "direct.mp4"
            if _download_direct_video(candidate_url, raw_direct, proxy=proxy):
                raw_downloaded = raw_direct

        # 2) Universal path: yt-dlp (YouTube, TikTok, X, Reddit, Douyin, XHS, Bilibili, etc.)
        if raw_downloaded is None:
            try:
                import yt_dlp  # type: ignore
            except ImportError as exc:
                raise RuntimeError("后端未安装 yt-dlp，请先在虚拟环境中安装 yt-dlp") from exc

            ffmpeg_bin = get_ffmpeg_bin()
            out_tpl = str(tmp_dir / "video.%(ext)s")
            ydl_opts: dict[str, Any] = {
                "outtmpl": out_tpl,
                "format": (
                    "bestvideo[ext=mp4][height<=1080]+bestaudio[ext=m4a]/"
                    "best[ext=mp4][height<=1080]/"
                    "bestvideo[height<=1080]+bestaudio/"
                    "best[height<=1080]/best"
                ),
                "merge_output_format": "mp4",
                "ffmpeg_location": ffmpeg_bin,
                "noplaylist": True,
                "quiet": True,
                "no_warnings": True,
                "socket_timeout": 25,
                "retries": 2,
                "max_filesize": 350 * 1024 * 1024,
                "http_headers": {
                    "User-Agent": (
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
                    )
                },
            }
            if proxy:
                ydl_opts["proxy"] = proxy

            try:
                with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                    info = ydl.extract_info(clean_url, download=True)
                    if isinstance(info, dict):
                        if "entries" in info and info["entries"]:
                            info = info["entries"][0] or info
                        extracted_meta["title"] = str(info.get("title") or "").strip()
                        extracted_meta["author"] = str(
                            info.get("uploader") or info.get("channel") or info.get("creator") or ""
                        ).strip()
                        extracted_meta["description"] = str(info.get("description") or "").strip()[:320]
                        raw_tags = info.get("tags") or []
                        if isinstance(raw_tags, list):
                            extracted_meta["tags"] = [str(t).strip() for t in raw_tags if str(t).strip()][:8]
                        extracted_meta["likes"] = int(info.get("like_count") or 0)
                        extracted_meta["views"] = int(info.get("view_count") or 0)
                        extracted_meta["comments"] = int(info.get("comment_count") or 0)
            except Exception as exc:
                msg = str(exc)
                if "Unsupported URL" in msg:
                    raise RuntimeError("暂不支持该链接格式，请确认输入的是具体视频页面链接（非图片或主页）") from exc
                if "Sign in" in msg or "cookies" in msg.lower() or "login" in msg.lower():
                    raise RuntimeError("该平台视频需要登录态验证，暂无法匿名直拉（可尝试其他公开视频或手动上传）") from exc
                raise RuntimeError(f"拉取视频失败：{msg[:220]}") from exc

            # Locate downloaded file
            candidates = sorted(
                [p for p in tmp_dir.iterdir() if p.is_file() and p.stat().st_size > 10_000],
                key=lambda p: p.stat().st_size,
                reverse=True,
            )
            if not candidates:
                raise RuntimeError("未获取到可下载的视频流，请确认该链接包含视频内容")
            raw_downloaded = candidates[0]

        # 3) Normalize to H.264 MP4 + generate thumbnail + probe metadata
        _ensure_browser_mp4(raw_downloaded, output_mp4_path)
        generate_thumbnail(output_mp4_path, thumb_path)
        video_meta = probe_video(output_mp4_path)

    return {
        "video_meta": video_meta,
        "extracted": extracted_meta,
    }
