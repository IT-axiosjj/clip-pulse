from __future__ import annotations

import os
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont


def get_ffmpeg_bin() -> str:
    return imageio_ffmpeg.get_ffmpeg_exe()


def _run_ffmpeg(args: list[str], timeout: int = 120) -> subprocess.CompletedProcess[str]:
    cmd = [get_ffmpeg_bin(), *args]
    return subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="ignore",
        timeout=timeout,
    )


def probe_video(file_path: Path) -> dict[str, Any]:
    res = _run_ffmpeg(["-hide_banner", "-i", str(file_path)], timeout=30)
    stderr = res.stderr or ""

    duration = 0.0
    m_dur = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", stderr)
    if m_dur:
        h, m, s = int(m_dur.group(1)), int(m_dur.group(2)), float(m_dur.group(3))
        duration = round(h * 3600 + m * 60 + s, 2)

    width, height = 720, 1280
    m_dim = re.search(r"Video:.*?,\s*(\d{2,5})x(\d{2,5})", stderr)
    if m_dim:
        width, height = int(m_dim.group(1)), int(m_dim.group(2))

    fps = 30.0
    m_fps = re.search(r"(\d+(?:\.\d+)?)\s*fps", stderr)
    if m_fps:
        fps = round(float(m_fps.group(1)), 2)

    has_audio = bool(re.search(r"Stream #\d+:\d+.*Audio:", stderr))
    return {
        "duration": duration,
        "width": width,
        "height": height,
        "fps": fps,
        "has_audio": has_audio,
    }


def generate_thumbnail(video_path: Path, output_path: Path, seek_seconds: float = 0.8) -> bool:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    res = _run_ffmpeg(
        [
            "-y",
            "-ss",
            f"{max(0.0, seek_seconds):.2f}",
            "-i",
            str(video_path),
            "-vframes",
            "1",
            "-vf",
            "scale='min(480,iw)':-2",
            "-q:v",
            "3",
            str(output_path),
        ],
        timeout=30,
    )
    if res.returncode != 0 or not output_path.exists():
        res2 = _run_ffmpeg(
            [
                "-y",
                "-i",
                str(video_path),
                "-vframes",
                "1",
                "-vf",
                "scale='min(480,iw)':-2",
                str(output_path),
            ],
            timeout=30,
        )
        return res2.returncode == 0 and output_path.exists()
    return True


def detect_silences(video_path: Path, noise_db: str = "-30dB", min_duration: float = 0.45) -> list[dict[str, float]]:
    res = _run_ffmpeg(
        [
            "-hide_banner",
            "-i",
            str(video_path),
            "-af",
            f"silencedetect=noise={noise_db}:d={min_duration}",
            "-f",
            "null",
            "-",
        ],
        timeout=60,
    )
    stderr = res.stderr or ""
    silences: list[dict[str, float]] = []
    current_start: float | None = None
    for line in stderr.splitlines():
        m_start = re.search(r"silence_start:\s*([0-9.]+)", line)
        if m_start:
            current_start = round(float(m_start.group(1)), 2)
            continue
        m_end = re.search(r"silence_end:\s*([0-9.]+)", line)
        if m_end and current_start is not None:
            end_val = round(float(m_end.group(1)), 2)
            if end_val > current_start:
                silences.append({"start": current_start, "end": end_val})
            current_start = None
    return silences


def detect_scene_cuts(video_path: Path, threshold: float = 0.25) -> list[float]:
    res = _run_ffmpeg(
        [
            "-hide_banner",
            "-i",
            str(video_path),
            "-vf",
            f"select='gt(scene,{threshold})',showinfo",
            "-f",
            "null",
            "-",
        ],
        timeout=60,
    )
    stderr = res.stderr or ""
    cuts: list[float] = []
    for m in re.finditer(r"pts_time:([0-9.]+)", stderr):
        t = round(float(m.group(1)), 2)
        if t > 0.3 and (not cuts or t - cuts[-1] >= 0.8):
            cuts.append(t)
    return cuts[:24]


def generate_demo_video(
    output_path: Path,
    width: int,
    height: int,
    colors: list[str],
    segment_durations: list[float],
    freqs: list[int],
    platform: str = "douyin",
    title: str = "短视频爆款示例",
    author: str = "ClipPulse",
) -> None:
    """
    Generate a visually clear, browser-compatible H.264 Main Profile multi-scene MP4
    with Pillow-rendered Chinese storyboard cards, scene badges, and pulsed audio.
    """
    output_path.parent.mkdir(parents=True, exist_ok=True)
    stage_titles = [
        ("SCENE 01 · HOOK", "黄金前 3 秒吸睛开场", "强反差画面 + 痛点直击"),
        ("SCENE 02 · SETUP", "场景带入与痛点铺垫", "真实使用场景切入"),
        ("SCENE 03 · CORE", "核心干货 / 卖点拆解", "快节奏重点卡片展示"),
        ("SCENE 04 · CLIMAX", "效果对比与高能呈现", "前后反差拉满说服力"),
        ("SCENE 05 · CTA", "总结清单与互动引导", "点赞收藏 · 评论区交流"),
    ]

    def hex_to_rgb(hex_str: str) -> tuple[int, int, int]:
        s = hex_str.lower().replace("0x", "").replace("#", "")
        if len(s) != 6:
            return (30, 27, 75)
        return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))

    temp_imgs: list[Path] = []
    cmd = ["-y"]
    filter_parts: list[str] = []
    concat_inputs: list[str] = []

    try:
        badge_font = _load_cjk_font(max(22, int(width * 0.036)))
        title_font = _load_cjk_font(max(32, int(width * 0.056)))
        sub_font = _load_cjk_font(max(24, int(width * 0.04)))
        small_font = _load_cjk_font(max(18, int(width * 0.03)))

        for idx, (col, dur, freq) in enumerate(zip(colors, segment_durations, freqs)):
            r, g, b = hex_to_rgb(col)
            img = Image.new("RGB", (width, height), (r, g, b))
            draw = ImageDraw.Draw(img)

            # Subtle vertical gradient bands + decorative cards
            for step in range(0, height, 24):
                ratio = step / max(1, height)
                nr = max(8, min(255, int(r * (1.15 - ratio * 0.55))))
                ng = max(10, min(255, int(g * (1.15 - ratio * 0.55))))
                nb = max(16, min(255, int(b * (1.15 - ratio * 0.55))))
                draw.rectangle([0, step, width, step + 24], fill=(nr, ng, nb))

            accent = (34, 211, 238) if platform == "douyin" else (251, 113, 133)
            plat_text = "抖音 Douyin · 9:16 演示素材" if platform == "douyin" else "小红书 XHS · 3:4 演示素材"
            st_code, st_name, st_desc = stage_titles[idx % len(stage_titles)]

            # Top platform pill
            pad_x = int(width * 0.07)
            draw.rounded_rectangle(
                [pad_x, int(height * 0.06), width - pad_x, int(height * 0.13)],
                radius=22,
                fill=(15, 23, 42),
                outline=accent,
                width=3,
            )
            draw.text((pad_x + 24, int(height * 0.08)), plat_text, font=badge_font, fill=accent)

            # Main center storyboard card
            card_top = int(height * 0.22)
            card_bot = int(height * 0.66)
            draw.rounded_rectangle(
                [pad_x, card_top, width - pad_x, card_bot],
                radius=28,
                fill=(15, 23, 42),
                outline=(99, 102, 241),
                width=3,
            )
            # Stage pill inside card
            draw.rounded_rectangle(
                [pad_x + 28, card_top + 28, pad_x + 310, card_top + 76],
                radius=14,
                fill=accent,
            )
            draw.text((pad_x + 44, card_top + 38), st_code, font=small_font, fill=(15, 23, 42))

            # Video title wrapped
            t_lines = _wrap_text(title, title_font, int(width * 0.76), draw)
            ty = card_top + 108
            for ln in t_lines:
                draw.text((pad_x + 32, ty), ln, font=title_font, fill=(248, 250, 252))
                ty += int(width * 0.072)

            # Stage title & desc
            draw.text((pad_x + 32, ty + 24), st_name, font=sub_font, fill=(254, 240, 138))
            draw.text((pad_x + 32, ty + 76), st_desc, font=small_font, fill=(148, 163, 184))

            # Author watermark
            draw.text(
                (pad_x + 32, card_bot - 56),
                f"@{author}  ·  片段 {idx + 1}/{len(colors)} ({dur:.1f}s)",
                font=small_font,
                fill=(203, 213, 225),
            )

            tmp_img = tempfile.NamedTemporaryFile(delete=False, suffix=".png")
            tmp_img.close()
            img_path = Path(tmp_img.name)
            img.save(img_path, format="PNG")
            temp_imgs.append(img_path)

            cmd.extend(["-loop", "1", "-t", f"{dur:.2f}", "-i", str(img_path)])

            v_tag = f"v{idx}"
            a_tag = f"a{idx}"
            # Add smooth animated progress bar at bottom so video motion is obvious
            bar_x = int(width * 0.08)
            bar_y = int(height * 0.78)
            bar_w = int(width * 0.84)
            filter_parts.append(
                f"[{idx}:v]fps=24,format=yuv420p,"
                f"drawbox=x={bar_x}:y={bar_y}:w={bar_w}:h=16:color=white@0.22:t=fill,"
                f"drawbox=x={bar_x}:y={bar_y}:w='max(24,{bar_w}*(t/{dur:.2f}))':h=16:color=0x22D3EE@0.95:t=fill,"
                f"setsar=1[{v_tag}]"
            )
            if freq > 0:
                filter_parts.append(
                    f"sine=frequency={freq}:sample_rate=44100:duration={dur:.2f},volume=0.18[{a_tag}]"
                )
            else:
                filter_parts.append(
                    f"anullsrc=channel_layout=mono:sample_rate=44100:d={dur:.2f}[{a_tag}]"
                )
            concat_inputs.append(f"[{v_tag}][{a_tag}]")

        n = len(colors)
        filter_complex = ";".join(filter_parts) + f";{''.join(concat_inputs)}concat=n={n}:v=1:a=1[outv][outa]"
        cmd.extend(
            [
                "-filter_complex",
                filter_complex,
                "-map",
                "[outv]",
                "-map",
                "[outa]",
                "-c:v",
                "libx264",
                "-profile:v",
                "main",
                "-level",
                "3.1",
                "-preset",
                "ultrafast",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "96k",
                "-movflags",
                "+faststart",
                str(output_path),
            ]
        )
        res = _run_ffmpeg(cmd, timeout=90)
        if res.returncode != 0:
            raise RuntimeError(f"Failed to generate demo video: {res.stderr[-400:]}")
    finally:
        for p in temp_imgs:
            p.unlink(missing_ok=True)


def _target_dimensions(aspect_ratio: str, src_w: int, src_h: int) -> tuple[int, int]:
    if aspect_ratio == "9:16":
        return (720, 1280)
    if aspect_ratio == "3:4":
        return (720, 960)
    if aspect_ratio == "16:9":
        return (1280, 720)
    return (max(2, (src_w // 2) * 2), max(2, (src_h // 2) * 2))


def _aspect_filter(aspect_ratio: str, zoom: float = 1.0) -> str:
    if aspect_ratio == "9:16":
        w, h = 720, 1280
    elif aspect_ratio == "3:4":
        w, h = 720, 960
    elif aspect_ratio == "16:9":
        w, h = 1280, 720
    else:
        if zoom > 1.01:
            return f"scale=trunc(iw*{zoom:.3f}/2)*2:trunc(ih*{zoom:.3f}/2)*2,crop=trunc(iw/{zoom:.3f}/2)*2:trunc(ih/{zoom:.3f}/2)*2"
        return "scale=trunc(iw/2)*2:trunc(ih/2)*2"

    zw = int(round(w * zoom / 2) * 2)
    zh = int(round(h * zoom / 2) * 2)
    if zoom > 1.01:
        return f"scale={zw}:{zh}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1"
    return f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1"


def _load_cjk_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "C:/Windows/Fonts/msyhbd.ttc",
        "C:/Windows/Fonts/msyh.ttc",
        "C:/Windows/Fonts/simhei.ttf",
        "C:/Windows/Fonts/simsun.ttc",
        "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def _wrap_text(text: str, font: ImageFont.FreeTypeFont | ImageFont.ImageFont, max_width: int, draw: ImageDraw.ImageDraw) -> list[str]:
    text = text.strip()
    if not text:
        return []
    lines: list[str] = []
    cur = ""
    for ch in text:
        test = cur + ch
        bbox = draw.textbbox((0, 0), test, font=font)
        if bbox[2] - bbox[0] <= max_width or not cur:
            cur = test
        else:
            lines.append(cur)
            cur = ch
    if cur:
        lines.append(cur)
    return lines[:2]


def _create_overlay_png(
    width: int,
    height: int,
    style: str,
    headline: str,
    caption: str,
) -> Path | None:
    if style == "none" or (not headline.strip() and not caption.strip()):
        return None

    img = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    title_size = max(28, int(width * 0.056))
    cap_size = max(22, int(width * 0.04))
    title_font = _load_cjk_font(title_size)
    cap_font = _load_cjk_font(cap_size)
    max_text_w = int(width * 0.82)

    # Top Hook Banner
    if headline.strip():
        lines = _wrap_text(headline.strip(), title_font, max_text_w, draw)
        line_h = title_size + 10
        box_h = len(lines) * line_h + 34
        box_x0 = int(width * 0.06)
        box_x1 = int(width * 0.94)
        box_y0 = int(height * 0.075)
        box_y1 = box_y0 + box_h

        if style == "douyin_neon":
            draw.rounded_rectangle([box_x0, box_y0, box_x1, box_y1], radius=22, fill=(15, 23, 42, 215), outline=(34, 211, 238, 240), width=4)
            text_color = (254, 240, 138, 255)
        elif style == "xhs_editorial":
            draw.rounded_rectangle([box_x0, box_y0, box_x1, box_y1], radius=24, fill=(255, 251, 245, 240), outline=(244, 63, 94, 215), width=3)
            text_color = (30, 41, 59, 255)
        elif style == "cyber_glitch":
            draw.rounded_rectangle([box_x0, box_y0, box_x1, box_y1], radius=20, fill=(30, 11, 54, 225), outline=(192, 132, 252, 245), width=4)
            text_color = (103, 232, 249, 255)
        elif style == "variety_pop":
            draw.rounded_rectangle([box_x0, box_y0, box_x1, box_y1], radius=26, fill=(250, 204, 21, 245), outline=(225, 29, 72, 245), width=5)
            text_color = (15, 23, 42, 255)
        elif style == "cinema_sub":
            draw.rectangle([0, box_y0, width, box_y1], fill=(0, 0, 0, 155))
            text_color = (248, 250, 252, 255)
        else:  # minimal_gold
            draw.rounded_rectangle([box_x0, box_y0, box_x1, box_y1], radius=18, fill=(10, 10, 14, 205), outline=(245, 158, 11, 225), width=3)
            text_color = (255, 255, 255, 255)

        cur_y = box_y0 + 16
        for ln in lines:
            bbox = draw.textbbox((0, 0), ln, font=title_font)
            tw = bbox[2] - bbox[0]
            tx = (width - tw) // 2
            draw.text((tx, cur_y), ln, font=title_font, fill=text_color)
            cur_y += line_h

    # Bottom Caption Pill
    if caption.strip():
        lines = _wrap_text(caption.strip(), cap_font, max_text_w, draw)
        line_h = cap_size + 8
        box_h = len(lines) * line_h + 26
        box_x0 = int(width * 0.08)
        box_x1 = int(width * 0.92)
        box_y1 = int(height * 0.90)
        box_y0 = box_y1 - box_h

        if style == "xhs_editorial":
            draw.rounded_rectangle([box_x0, box_y0, box_x1, box_y1], radius=18, fill=(255, 255, 255, 220))
            cap_color = (15, 23, 42, 255)
        else:
            draw.rounded_rectangle([box_x0, box_y0, box_x1, box_y1], radius=18, fill=(0, 0, 0, 190))
            cap_color = (255, 255, 255, 255)

        cur_y = box_y0 + 12
        for ln in lines:
            bbox = draw.textbbox((0, 0), ln, font=cap_font)
            tw = bbox[2] - bbox[0]
            tx = (width - tw) // 2
            draw.text((tx, cur_y), ln, font=cap_font, fill=cap_color)
            cur_y += line_h

    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".png")
    tmp.close()
    overlay_path = Path(tmp.name)
    img.save(overlay_path, format="PNG")
    return overlay_path


def render_auto_edit(
    input_path: Path,
    output_path: Path,
    segments: list[tuple[float, float]],
    aspect_ratio: str = "9:16",
    speed: float = 1.0,
    anti_jump_cut: bool = True,
    overlay_style: str = "none",
    headline: str = "",
    caption: str = "",
) -> dict[str, Any]:
    if not input_path.exists():
        raise FileNotFoundError(f"Source video not found: {input_path}")

    meta = probe_video(input_path)
    duration = meta["duration"] or 10.0
    has_audio = meta["has_audio"]

    clean_segments: list[tuple[float, float]] = []
    for s, e in segments:
        s_clamped = max(0.0, min(s, max(0.0, duration - 0.1)))
        e_clamped = max(s_clamped + 0.2, min(e, duration))
        if e_clamped - s_clamped >= 0.2:
            clean_segments.append((round(s_clamped, 2), round(e_clamped, 2)))

    if not clean_segments:
        clean_segments = [(0.0, round(duration, 2))]

    speed_clamped = max(0.5, min(2.0, float(speed)))
    target_w, target_h = _target_dimensions(aspect_ratio, meta["width"], meta["height"])
    overlay_path = _create_overlay_png(target_w, target_h, overlay_style, headline, caption)

    filter_parts: list[str] = []
    concat_inputs: list[str] = []

    for idx, (s, e) in enumerate(clean_segments):
        # Anti-jump-cut: subtle 1.06x punch-in on odd segments makes cuts feel dynamic instead of jarring
        zoom = 1.06 if (anti_jump_cut and len(clean_segments) > 1 and idx % 2 == 1) else 1.0
        aspect_vf = _aspect_filter(aspect_ratio, zoom=zoom)
        filter_parts.append(
            f"[0:v]trim=start={s:.2f}:end={e:.2f},setpts=(PTS-STARTPTS)/{speed_clamped:.3f},{aspect_vf}[v{idx}]"
        )
        if has_audio:
            seg_out_dur = max(0.15, (e - s) / speed_clamped)
            fade_d = min(0.06, seg_out_dur / 4.0)
            fade_out_st = max(0.0, seg_out_dur - fade_d)
            filter_parts.append(
                f"[0:a]atrim=start={s:.2f}:end={e:.2f},asetpts=PTS-STARTPTS,"
                f"atempo={speed_clamped:.3f},"
                f"afade=t=in:st=0:d={fade_d:.3f},"
                f"afade=t=out:st={fade_out_st:.3f}:d={fade_d:.3f}[a{idx}]"
            )
            concat_inputs.append(f"[v{idx}][a{idx}]")
        else:
            concat_inputs.append(f"[v{idx}]")

    n = len(clean_segments)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    try:
        if has_audio:
            concat_graph = f"{''.join(concat_inputs)}concat=n={n}:v=1:a=1[catv][outa]"
        else:
            concat_graph = f"{''.join(concat_inputs)}concat=n={n}:v=1:a=0[catv]"

        cmd = ["-y", "-i", str(input_path)]
        if overlay_path and overlay_path.exists():
            cmd.extend(["-i", str(overlay_path)])
            filter_complex = ";".join(filter_parts) + f";{concat_graph};[catv][1:v]overlay=0:0:eof_action=repeat[outv]"
        else:
            filter_complex = ";".join(filter_parts) + f";{concat_graph};[catv]null[outv]"

        cmd.extend(["-filter_complex", filter_complex, "-map", "[outv]"])
        if has_audio:
            cmd.extend(["-map", "[outa]", "-c:a", "aac", "-b:a", "128k"])

        cmd.extend(
            [
                "-c:v",
                "libx264",
                "-profile:v",
                "main",
                "-level",
                "3.1",
                "-preset",
                "veryfast",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                str(output_path),
            ]
        )

        res = _run_ffmpeg(cmd, timeout=180)
        if res.returncode != 0 or not output_path.exists():
            raise RuntimeError(f"FFmpeg export failed: {(res.stderr or '')[-500:]}")

        out_meta = probe_video(output_path)
        return {
            "duration": out_meta["duration"],
            "width": out_meta["width"],
            "height": out_meta["height"],
            "segments_count": len(clean_segments),
        }
    finally:
        if overlay_path and overlay_path.exists():
            overlay_path.unlink(missing_ok=True)


VALID_BGM_PRESETS = (
    "upbeat_pop",
    "chill_lofi",
    "tech_pulse",
    "cinematic_epic",
    "funky_groove",
    "warm_acoustic",
)

VALID_TRANSITIONS = (
    "none",
    "fade",
    "fadewhite",
    "fadeblack",
    "wipeleft",
    "slideup",
    "circleopen",
    "dissolve",
    "zoomin",
)

VALID_CAMERA_MOTIONS = (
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
)

AUTO_CINEMATIC_SEQUENCE = (
    "push_in",
    "pan_right",
    "pull_out",
    "tilt_up",
    "handheld",
    "pan_left",
)


def _camera_motion_filter(
    motion: str,
    target_w: int,
    target_h: int,
    seg_dur: float,
    aspect_ratio: str,
    fallback_zoom: float = 1.0,
) -> str:
    """
    Build a smooth, frame-accurate FFmpeg video filter chain implementing
    real 2D cinematic camera movements (push_in, pull_out, pan, tilt, handheld,
    focus_pull, crash_zoom) at 30fps.
    """
    dur = max(0.5, float(seg_dur))
    frames = max(15, int(round(dur * 30)))

    if motion == "push_in":
        base = _aspect_filter(aspect_ratio, zoom=1.0)
        return (
            f"{base},scale={target_w*2}:{target_h*2},"
            f"zoompan=z='min(1.22,1+0.18*(on/{frames}))':"
            f"x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
            f"d=1:s={target_w}x{target_h}:fps=30,setsar=1"
        )

    if motion == "pull_out":
        base = _aspect_filter(aspect_ratio, zoom=1.0)
        return (
            f"{base},scale={target_w*2}:{target_h*2},"
            f"zoompan=z='max(1.0,1.18-0.18*(on/{frames}))':"
            f"x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
            f"d=1:s={target_w}x{target_h}:fps=30,setsar=1"
        )

    if motion == "crash_zoom":
        base = _aspect_filter(aspect_ratio, zoom=1.0)
        punch_f = min(18, max(6, frames // 3))
        return (
            f"{base},scale={target_w*2}:{target_h*2},"
            f"zoompan=z='if(lt(on,{punch_f}),1+0.24*(on/{punch_f}),max(1.0,1.24-0.16*((on-{punch_f})/{max(1, frames - punch_f)})))':"
            f"x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':"
            f"d=1:s={target_w}x{target_h}:fps=30,setsar=1"
        )

    if motion in ("pan_right", "pan_left", "tilt_up", "tilt_down"):
        ow = int(round(target_w * 1.18 / 2) * 2)
        oh = int(round(target_h * 1.18 / 2) * 2)
        if motion == "pan_right":
            crop_expr = f"crop={target_w}:{target_h}:x='(in_w-out_w)*min(1,t/{dur:.3f})':y='(in_h-out_h)/2'"
        elif motion == "pan_left":
            crop_expr = f"crop={target_w}:{target_h}:x='(in_w-out_w)*(1-min(1,t/{dur:.3f}))':y='(in_h-out_h)/2'"
        elif motion == "tilt_up":
            crop_expr = f"crop={target_w}:{target_h}:x='(in_w-out_w)/2':y='(in_h-out_h)*(1-min(1,t/{dur:.3f}))'"
        else:  # tilt_down
            crop_expr = f"crop={target_w}:{target_h}:x='(in_w-out_w)/2':y='(in_h-out_h)*min(1,t/{dur:.3f})'"
        return f"scale={ow}:{oh}:force_original_aspect_ratio=increase,crop={ow}:{oh},{crop_expr},setsar=1"

    if motion == "handheld":
        ow = int(round(target_w * 1.08 / 2) * 2)
        oh = int(round(target_h * 1.08 / 2) * 2)
        crop_expr = (
            f"crop={target_w}:{target_h}:"
            f"x='(in_w-out_w)/2+(in_w-out_w)*0.30*sin(t*2.1)+(in_w-out_w)*0.12*cos(t*4.7)':"
            f"y='(in_h-out_h)/2+(in_h-out_h)*0.26*cos(t*1.7)'"
        )
        return f"scale={ow}:{oh}:force_original_aspect_ratio=increase,crop={ow}:{oh},{crop_expr},setsar=1"

    if motion == "focus_pull":
        base = _aspect_filter(aspect_ratio, zoom=1.0)
        return (
            f"{base},"
            f"gblur=sigma=8:steps=2:enable='lt(t,0.35)',"
            f"gblur=sigma=4:steps=2:enable='between(t,0.35,0.65)',"
            f"gblur=sigma=1.5:steps=1:enable='between(t,0.65,0.90)',"
            f"setsar=1"
        )

    return _aspect_filter(aspect_ratio, zoom=fallback_zoom)

SUPPORTED_AUDIO_EXTENSIONS = (
    ".mp3",
    ".wav",
    ".m4a",
    ".flac",
    ".aac",
    ".ogg",
    ".oga",
    ".opus",
    ".wma",
    ".aiff",
    ".aif",
    ".webm",
    ".mka",
    ".amr",
    ".ape",
    ".alac",
    ".ac3",
    ".mp2",
    ".caf",
)

_DIRECT_LOOP_AUDIO_EXTENSIONS = (".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac")


def normalize_audio_to_m4a(
    src_path: Path,
    output_path: Path,
    max_duration: float | None = None,
) -> bool:
    """
    Transcode any FFmpeg-supported audio file (FLAC, WMA, OGG, OPUS, AIFF, APE, AMR, etc.)
    into a standard 44.1kHz stereo AAC M4A file for reliable browser preview and FFmpeg looping.
    """
    if not src_path.exists():
        return False
    output_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = ["-y", "-i", str(src_path), "-vn", "-map", "0:a:0"]
    if max_duration is not None and max_duration > 0:
        cmd.extend(["-t", f"{max_duration:.2f}"])
    cmd.extend(
        [
            "-ar",
            "44100",
            "-ac",
            "2",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            str(output_path),
        ]
    )
    res = _run_ffmpeg(cmd, timeout=90)
    return res.returncode == 0 and output_path.exists() and output_path.stat().st_size > 0


def ensure_builtin_bgm(bgm_dir: Path, preset: str) -> Path | None:
    """
    Generate 6 clean, royalty-free synthesized rhythm BGM loops locally via FFmpeg
    so BGM preview and mixing work out of the box without copyright issues.
    """
    if preset not in VALID_BGM_PRESETS:
        return None
    bgm_dir.mkdir(parents=True, exist_ok=True)
    out_file = bgm_dir / f"{preset}.m4a"
    if out_file.exists() and out_file.stat().st_size > 4000:
        return out_file

    if preset == "upbeat_pop":
        expr = (
            "0.22*sin(2*PI*261.63*t)*abs(sin(2*PI*2*t))"
            "+0.16*sin(2*PI*329.63*t)*abs(sin(2*PI*1*t))"
            "+0.14*sin(2*PI*392.00*t)*abs(cos(2*PI*2*t))"
            "+0.10*sin(2*PI*523.25*t)*pow(abs(sin(2*PI*4*t)),3)"
        )
    elif preset == "chill_lofi":
        expr = (
            "0.20*sin(2*PI*220.00*t)*(0.6+0.4*sin(2*PI*0.5*t))"
            "+0.16*sin(2*PI*261.63*t)*(0.6+0.4*cos(2*PI*0.5*t))"
            "+0.14*sin(2*PI*329.63*t)"
            "+0.08*sin(2*PI*392.00*t)*abs(sin(2*PI*1*t))"
        )
    elif preset == "tech_pulse":
        expr = (
            "0.20*sin(2*PI*196.00*t)*pow(abs(sin(2*PI*2.5*t)),2)"
            "+0.16*sin(2*PI*293.66*t)*abs(cos(2*PI*1.25*t))"
            "+0.12*sin(2*PI*440.00*t)*pow(abs(sin(2*PI*5*t)),4)"
        )
    elif preset == "cinematic_epic":
        expr = (
            "0.24*sin(2*PI*130.81*t)*(0.7+0.3*sin(2*PI*0.25*t))"
            "+0.18*sin(2*PI*196.00*t)*(0.6+0.4*sin(2*PI*0.5*t))"
            "+0.14*sin(2*PI*261.63*t)*abs(sin(2*PI*0.5*t))"
            "+0.10*sin(2*PI*329.63*t)*abs(cos(2*PI*0.25*t))"
        )
    elif preset == "funky_groove":
        expr = (
            "0.22*sin(2*PI*164.81*t)*pow(abs(sin(2*PI*3*t)),2)"
            "+0.16*sin(2*PI*246.94*t)*abs(sin(2*PI*1.5*t))"
            "+0.14*sin(2*PI*329.63*t)*pow(abs(cos(2*PI*3*t)),3)"
            "+0.10*sin(2*PI*493.88*t)*pow(abs(sin(2*PI*6*t)),4)"
        )
    else:  # warm_acoustic
        expr = (
            "0.20*sin(2*PI*293.66*t)*exp(-mod(t,1.5)*1.4)"
            "+0.16*sin(2*PI*369.99*t)*exp(-mod(t+0.5,1.5)*1.4)"
            "+0.14*sin(2*PI*440.00*t)*exp(-mod(t+1.0,1.5)*1.4)"
            "+0.10*sin(2*PI*587.33*t)*(0.5+0.5*sin(2*PI*0.75*t))"
        )

    res = _run_ffmpeg(
        [
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"aevalsrc='{expr}':s=44100:d=24",
            "-af",
            "lowpass=f=3200,volume=0.8,afade=t=in:st=0:d=0.4,afade=t=out:st=23.2:d=0.8",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            str(out_file),
        ],
        timeout=45,
    )
    if res.returncode == 0 and out_file.exists():
        return out_file
    return None


def extract_clip_highlight_window(
    video_path: Path, target_len: float = 4.0
) -> dict[str, Any]:
    """
    Analyze a video clip using FFmpeg scene-cut + silence detection to pick
    the highest-energy highlight window [best_start, best_end] instead of blindly
    taking [0, target_len].
    """
    meta = probe_video(video_path)
    dur = float(meta["duration"] or 4.0)
    win = max(1.0, min(dur, float(target_len)))
    silences = detect_silences(video_path) if meta["has_audio"] else []
    scene_cuts = detect_scene_cuts(video_path)

    # Candidate start points: 0, after each silence, and slightly before each scene cut
    candidates: list[float] = [0.0]
    for sil in silences:
        if sil["end"] < dur - 0.6:
            candidates.append(round(sil["end"], 2))
    for cut in scene_cuts:
        c_start = max(0.0, round(cut - 0.8, 2))
        if c_start < dur - 0.6:
            candidates.append(c_start)

    best_start = 0.0
    best_score = -1.0

    for st in candidates:
        st_clamped = max(0.0, min(st, max(0.0, dur - win)))
        en_clamped = min(dur, st_clamped + win)
        actual_len = max(0.3, en_clamped - st_clamped)

        # Score = scene cuts inside window (visual motion) - silent ratio (dead air)
        cuts_in = sum(1 for c in scene_cuts if st_clamped <= c <= en_clamped)
        sil_overlap = 0.0
        for sil in silences:
            ov = max(0.0, min(en_clamped, sil["end"]) - max(st_clamped, sil["start"]))
            sil_overlap += ov
        active_ratio = max(0.0, 1.0 - (sil_overlap / actual_len))
        score = active_ratio * 65.0 + min(35.0, cuts_in * 18.0)

        if score > best_score:
            best_score = score
            best_start = st_clamped

    best_end = round(min(dur, best_start + win), 2)
    best_start = round(best_start, 2)
    energy_score = int(max(55, min(99, round(best_score + (10 if len(scene_cuts) > 0 else 0)))))

    return {
        "duration": dur,
        "width": meta["width"],
        "height": meta["height"],
        "has_audio": meta["has_audio"],
        "scene_cuts": scene_cuts,
        "silences": silences,
        "best_start": best_start,
        "best_end": best_end,
        "energy_score": energy_score,
    }


def render_multi_clip_edit(
    clip_paths: list[Path],
    output_path: Path,
    aspect_ratio: str = "9:16",
    speed: float = 1.1,
    max_sec_per_clip: float = 4.0,
    clip_max_durations: list[float] | None = None,
    clip_windows: list[tuple[float, float]] | None = None,
    camera_motion: str = "static",
    clip_motions: list[str] | None = None,
    remove_silence: bool = True,
    anti_jump_cut: bool = True,
    transition: str = "fade",
    bgm_path: Path | None = None,
    bgm_mode: str = "duck",
    overlay_style: str = "none",
    headline: str = "",
    caption: str = "",
) -> dict[str, Any]:
    """
    Auto-edit multiple raw video clips into one cohesive short video:
    - Automatically probes each clip, trims silence or extracts high-energy highlight window
    - Normalizes resolution, aspect ratio, 30fps, SAR=1, and stereo 44.1kHz audio
    - Applies optional FFmpeg xfade video transitions (fade / fadewhite / wipeleft)
    - Mixes optional BGM track (ducking under voice or music-only mode) with smooth fade-out
    - Burns optional Pillow Chinese title/caption overlay
    """
    valid_paths = [p for p in clip_paths if p.exists()]
    if not valid_paths:
        raise FileNotFoundError("未找到可用的视频片段文件")

    speed_clamped = max(0.5, min(2.0, float(speed)))
    max_clip_dur = max(1.0, min(30.0, float(max_sec_per_clip)))
    valid_transition = transition if transition in VALID_TRANSITIONS else "none"
    first_meta = probe_video(valid_paths[0])
    target_w, target_h = _target_dimensions(aspect_ratio, first_meta["width"], first_meta["height"])
    overlay_path = _create_overlay_png(target_w, target_h, overlay_style, headline, caption)

    cmd = ["-y"]
    for p in valid_paths:
        cmd.extend(["-i", str(p)])

    overlay_input_idx: int | None = None
    if overlay_path and overlay_path.exists():
        overlay_input_idx = len(valid_paths)
        cmd.extend(["-i", str(overlay_path)])

    bgm_input_idx: int | None = None
    normalized_bgm_path: Path | None = None
    if bgm_path and bgm_path.exists():
        effective_bgm = bgm_path
        if bgm_path.suffix.lower() not in _DIRECT_LOOP_AUDIO_EXTENSIONS:
            tmp_bgm = tempfile.NamedTemporaryFile(delete=False, suffix=".m4a")
            tmp_bgm.close()
            candidate = Path(tmp_bgm.name)
            if normalize_audio_to_m4a(bgm_path, candidate):
                normalized_bgm_path = candidate
                effective_bgm = candidate
            else:
                candidate.unlink(missing_ok=True)
        bgm_input_idx = len(valid_paths) + (1 if overlay_input_idx is not None else 0)
        cmd.extend(["-stream_loop", "-1", "-i", str(effective_bgm)])

    filter_parts: list[str] = []
    clip_out_durs: list[float] = []

    for idx, p in enumerate(valid_paths):
        meta = probe_video(p)
        dur = float(meta["duration"] or 4.0)
        has_audio = bool(meta["has_audio"])

        if clip_windows and idx < len(clip_windows):
            w_s, w_e = clip_windows[idx]
            start_t = max(0.0, min(float(w_s), max(0.0, dur - 0.4)))
            end_t = max(start_t + 0.4, min(float(w_e), dur))
        else:
            per_clip_limit = max_clip_dur
            if clip_max_durations and idx < len(clip_max_durations):
                try:
                    per_clip_limit = max(0.8, min(30.0, float(clip_max_durations[idx])))
                except Exception:
                    per_clip_limit = max_clip_dur

            start_t = 0.0
            end_t = min(dur, per_clip_limit)

            if remove_silence and has_audio and dur > 1.2:
                silences = detect_silences(p)
                for sil in silences:
                    if sil["start"] <= 0.35 and sil["end"] < dur - 0.5:
                        start_t = round(sil["end"], 2)
                        end_t = round(min(dur, start_t + per_clip_limit), 2)
                        break

            if end_t - start_t < 0.4:
                start_t = 0.0
                end_t = max(0.4, min(dur, per_clip_limit))

        zoom = 1.06 if (anti_jump_cut and len(valid_paths) > 1 and idx % 2 == 1) else 1.0
        seg_out_dur = max(0.35, (end_t - start_t) / speed_clamped)
        clip_out_durs.append(seg_out_dur)

        # Resolve camera motion for this clip
        raw_motion = (
            clip_motions[idx]
            if (clip_motions and idx < len(clip_motions) and clip_motions[idx] in VALID_CAMERA_MOTIONS)
            else (camera_motion if camera_motion in VALID_CAMERA_MOTIONS else "static")
        )
        if raw_motion == "auto_cinematic":
            resolved_motion = AUTO_CINEMATIC_SEQUENCE[idx % len(AUTO_CINEMATIC_SEQUENCE)]
        else:
            resolved_motion = raw_motion

        motion_vf = _camera_motion_filter(
            motion=resolved_motion,
            target_w=target_w,
            target_h=target_h,
            seg_dur=seg_out_dur,
            aspect_ratio=aspect_ratio,
            fallback_zoom=zoom,
        )

        filter_parts.append(
            f"[{idx}:v]trim=start={start_t:.2f}:end={end_t:.2f},"
            f"setpts=(PTS-STARTPTS)/{speed_clamped:.3f},fps=30,{motion_vf},format=yuv420p[v{idx}]"
        )

        if has_audio:
            fade_d = min(0.06, seg_out_dur / 4.0)
            fade_out_st = max(0.0, seg_out_dur - fade_d)
            filter_parts.append(
                f"[{idx}:a]atrim=start={start_t:.2f}:end={end_t:.2f},asetpts=PTS-STARTPTS,"
                f"atempo={speed_clamped:.3f},aresample=44100,"
                f"aformat=sample_fmts=fltp:channel_layouts=stereo,"
                f"afade=t=in:st=0:d={fade_d:.3f},"
                f"afade=t=out:st={fade_out_st:.3f}:d={fade_d:.3f}[a{idx}]"
            )
        else:
            filter_parts.append(
                f"anullsrc=channel_layout=stereo:sample_rate=44100:d={seg_out_dur:.3f}[a{idx}]"
            )

    n = len(valid_paths)
    use_xfade = valid_transition != "none" and n > 1 and min(clip_out_durs) >= 0.8
    trans_dur = round(min(0.35, min(clip_out_durs) / 3.0), 3) if use_xfade else 0.0

    if use_xfade:
        # Chain xfade across video segments & acrossfade across audio segments
        prev_v = "v0"
        prev_a = "a0"
        cum_dur = clip_out_durs[0]
        for idx in range(1, n):
            offset = max(0.05, round(cum_dur - trans_dur, 3))
            next_v = "catv" if idx == n - 1 else f"xv{idx}"
            next_a = "cata" if idx == n - 1 else f"xa{idx}"
            filter_parts.append(
                f"[{prev_v}][v{idx}]xfade=transition={valid_transition}:duration={trans_dur:.3f}:offset={offset:.3f}[{next_v}]"
            )
            filter_parts.append(
                f"[{prev_a}][a{idx}]acrossfade=d={trans_dur:.3f}:c1=tri:c2=tri[{next_a}]"
            )
            prev_v = next_v
            prev_a = next_a
            cum_dur = offset + clip_out_durs[idx]
        total_out_dur = cum_dur
    else:
        concat_inputs = "".join(f"[v{i}][a{i}]" for i in range(n))
        filter_parts.append(f"{concat_inputs}concat=n={n}:v=1:a=1[catv][cata]")
        total_out_dur = sum(clip_out_durs)

    # Overlay Chinese title / caption PNG if enabled
    if overlay_input_idx is not None:
        filter_parts.append(f"[catv][{overlay_input_idx}:v]overlay=0:0:eof_action=repeat[outv]")
    else:
        filter_parts.append("[catv]null[outv]")

    # Mix optional BGM track
    if bgm_input_idx is not None:
        bgm_fade_out_st = max(0.0, total_out_dur - min(0.8, total_out_dur / 4.0))
        bgm_fade_d = min(0.8, total_out_dur / 4.0)
        if bgm_mode == "music_only":
            filter_parts.append("[cata]anullsink")
            filter_parts.append(
                f"[{bgm_input_idx}:a]atrim=0:{total_out_dur:.3f},asetpts=PTS-STARTPTS,"
                f"aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                f"volume=0.75,afade=t=out:st={bgm_fade_out_st:.3f}:d={bgm_fade_d:.3f}[outa]"
            )
        else:
            # Duck BGM softly under original voice track
            filter_parts.append(
                f"[{bgm_input_idx}:a]atrim=0:{total_out_dur:.3f},asetpts=PTS-STARTPTS,"
                f"aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,"
                f"volume=0.22,afade=t=out:st={bgm_fade_out_st:.3f}:d={bgm_fade_d:.3f}[bgma]"
            )
            filter_parts.append(
                "[cata][bgma]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[outa]"
            )
    else:
        filter_parts.append("[cata]anull[outa]")

    filter_complex = ";".join(filter_parts)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    cmd.extend(
        [
            "-filter_complex",
            filter_complex,
            "-map",
            "[outv]",
            "-map",
            "[outa]",
            "-c:v",
            "libx264",
            "-profile:v",
            "main",
            "-level",
            "3.1",
            "-preset",
            "veryfast",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-movflags",
            "+faststart",
            str(output_path),
        ]
    )

    try:
        res = _run_ffmpeg(cmd, timeout=240)
        if res.returncode != 0 or not output_path.exists():
            raise RuntimeError(f"FFmpeg multi-clip export failed: {(res.stderr or '')[-500:]}")
        out_meta = probe_video(output_path)
        return {
            "duration": out_meta["duration"],
            "width": out_meta["width"],
            "height": out_meta["height"],
            "segments_count": n,
        }
    finally:
        if overlay_path and overlay_path.exists():
            overlay_path.unlink(missing_ok=True)
        if normalized_bgm_path and normalized_bgm_path.exists():
            normalized_bgm_path.unlink(missing_ok=True)
