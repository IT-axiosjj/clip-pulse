from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import httpx

from app.database import get_ai_settings
from app.services.ffmpeg_service import extract_clip_highlight_window


def _parse_prompt_intent(prompt: str, num_clips: int) -> dict[str, Any]:
    text = (prompt or "").strip()
    lower = text.lower()

    is_xhs = any(k in text for k in ("小红书", "3:4", "种草", "氛围", "图文", "日记", "清单", "温柔"))
    is_wide = any(k in lower for k in ("16:9", "横屏", "b站", "youtube"))
    is_tech = any(k in lower for k in ("ai", "数码", "科技", "评测", "教程", "工具", "干货"))
    is_fast = any(k in text for k in ("快切", "卡点", "爆款", "强节奏", "爽", "带货", "引流"))
    is_slow = any(k in text for k in ("舒缓", "温柔", "慢", "治愈", "氛围"))
    is_music_only = any(k in text for k in ("纯音乐", "静音原声", "不要原声", "音乐卡点"))
    no_text = any(k in text for k in ("不要花字", "不要标题", "无字幕", "纯净画面"))

    platform = "xiaohongshu" if is_xhs else "douyin"
    aspect_ratio = "16:9" if is_wide else ("3:4" if is_xhs else "9:16")

    if is_fast:
        speed = 1.2
        transition = "fadewhite"
    elif is_slow:
        speed = 1.0
        transition = "fade"
    elif is_tech:
        speed = 1.1
        transition = "wipeleft"
    else:
        speed = 1.05 if is_xhs else 1.15
        transition = "fade" if is_xhs else "fadewhite"

    if is_tech:
        bgm_preset = "tech_pulse"
    elif is_xhs or is_slow:
        bgm_preset = "chill_lofi"
    else:
        bgm_preset = "upbeat_pop"

    bgm_mode = "music_only" if is_music_only else "duck"
    overlay_style = (
        "none"
        if no_text
        else ("minimal_gold" if is_wide else ("xhs_editorial" if is_xhs else "douyin_neon"))
    )

    m_sec = re.search(r"(\d{1,2})\s*秒", text)
    target_total = int(m_sec.group(1)) if m_sec else (15 if platform == "douyin" else 18)
    target_total = max(6, min(45, target_total))
    per_clip_target = round(max(1.8, min(8.0, (target_total * speed) / max(1, num_clips))), 1)

    short_topic = re.sub(r"帮我|剪成|一条|视频|抖音|小红书|快切|自动剪辑|，|。|！", "", text).strip()[:16]
    if not short_topic:
        short_topic = "高能精华混剪"

    headline = (
        ""
        if no_text
        else (f"{short_topic}｜精选合集" if is_xhs else f"3秒看懂！{short_topic}")
    )
    caption = (
        ""
        if no_text
        else ("先码住慢慢看 · 评论区交流" if is_xhs else "点赞收藏 · 精彩画面不错过")
    )

    return {
        "target_platform": platform,
        "aspect_ratio": aspect_ratio,
        "speed": speed,
        "transition": transition,
        "bgm_preset": bgm_preset,
        "bgm_mode": bgm_mode,
        "overlay_style": overlay_style,
        "target_total_seconds": target_total,
        "per_clip_target": per_clip_target,
        "title": f"AI导演成片 · {short_topic[:12]}",
        "headline": headline,
        "caption": caption,
    }


async def _try_llm_director_plan(
    prompt: str,
    clip_profiles: list[dict[str, Any]],
    fallback_plan: dict[str, Any],
) -> dict[str, Any] | None:
    cfg = get_ai_settings()
    if not cfg.get("enabled") or not (cfg.get("api_key") or "").strip():
        return None

    base_url = (cfg.get("base_url") or "https://api.openai.com/v1").rstrip("/")
    model = (cfg.get("model") or "gpt-4o-mini").strip()
    api_key = cfg["api_key"].strip()

    compact_profiles = [
        {
            "clip_index": c["clip_index"],
            "filename": c["filename"],
            "duration": c["duration"],
            "energy_score": c["energy_score"],
            "scene_cuts": c["scene_cuts"][:6],
            "silences": c["silences"][:4],
            "suggested_start": c["best_start"],
            "suggested_end": c["best_end"],
        }
        for c in clip_profiles
    ]

    user_msg = (
        "你是专业的抖音/小红书短视频 AI 总导演。根据用户需求和各视频片段的音视频探测特征，"
        "决定最终剪辑方案，输出严格 JSON（不要 Markdown 代码块），字段：\n"
        "target_platform('douyin'|'xiaohongshu'), aspect_ratio('9:16'|'3:4'|'16:9'), "
        "speed(0.8~1.4浮点数), transition('fade'|'fadewhite'|'wipeleft'|'none'), "
        "bgm_preset('upbeat_pop'|'chill_lofi'|'tech_pulse'|'none'), bgm_mode('duck'|'music_only'), "
        "overlay_style('douyin_neon'|'xhs_editorial'|'minimal_gold'|'none'), "
        "title(字符串,18字内), headline(顶部钩子大字,16字内), caption(底部引导金句,18字内), "
        "director_note(60字内说明剪辑思路), "
        "clip_plan(数组，每项含 clip_index, start, end, role, reason；可重排顺序把最高能片段放第一段做黄金3秒)。\n\n"
        f"用户指令：{prompt or '制作一条高完播率爆款混剪'}\n"
        f"片段探测特征：{json.dumps(compact_profiles, ensure_ascii=False)}"
    )

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                f"{base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "temperature": 0.5,
                    "messages": [
                        {"role": "system", "content": "只返回合法 JSON 对象，不附带额外文字。"},
                        {"role": "user", "content": user_msg},
                    ],
                },
            )
            resp.raise_for_status()
            content = resp.json()["choices"][0]["message"]["content"].strip()
            if content.startswith("```"):
                content = content.strip("`")
                if content.startswith("json"):
                    content = content[4:].strip()
            parsed = json.loads(content)

            # Validate clip_plan indices and bounds
            valid_plan = []
            max_idx = len(clip_profiles) - 1
            for item in parsed.get("clip_plan") or []:
                ci = int(item.get("clip_index", 0))
                if 0 <= ci <= max_idx:
                    dur = clip_profiles[ci]["duration"]
                    st = max(0.0, min(float(item.get("start", 0.0)), max(0.0, dur - 0.5)))
                    en = max(st + 0.5, min(float(item.get("end", dur)), dur))
                    valid_plan.append(
                        {
                            "clip_index": ci,
                            "filename": clip_profiles[ci]["filename"],
                            "start": round(st, 2),
                            "end": round(en, 2),
                            "role": str(item.get("role") or "高光段"),
                            "reason": str(item.get("reason") or "AI 选定高光片段"),
                            "energy_score": clip_profiles[ci]["energy_score"],
                        }
                    )

            if not valid_plan:
                return None

            merged = {**fallback_plan}
            for k in (
                "target_platform",
                "aspect_ratio",
                "transition",
                "bgm_preset",
                "bgm_mode",
                "overlay_style",
                "title",
                "headline",
                "caption",
                "director_note",
            ):
                if k in parsed and parsed[k] is not None:
                    merged[k] = str(parsed[k])
            if "speed" in parsed:
                merged["speed"] = max(0.75, min(1.5, float(parsed["speed"])))
            merged["clip_plan"] = valid_plan
            merged["mode"] = "llm"
            return merged
    except Exception:
        return None


async def plan_ai_director_edit(
    clip_paths: list[Path],
    original_names: list[str],
    prompt: str,
) -> dict[str, Any]:
    intent = _parse_prompt_intent(prompt, len(clip_paths))

    # 1. Extract real FFmpeg highlight windows for every clip
    profiles: list[dict[str, Any]] = []
    for idx, (p, name) in enumerate(zip(clip_paths, original_names)):
        hw = extract_clip_highlight_window(p, target_len=intent["per_clip_target"])
        profiles.append(
            {
                "clip_index": idx,
                "filename": name,
                **hw,
            }
        )

    # 2. Local smart director: sort highest-energy clip to the front as the Golden 3s Hook
    ordered = sorted(profiles, key=lambda c: c["energy_score"], reverse=True)
    roles = ["黄金前3秒 Hook", "痛点/场景承接", "核心高光展示", "情绪高潮/对比", "收尾引导 CTA"]
    clip_plan = []
    for pos, c in enumerate(ordered):
        clip_plan.append(
            {
                "clip_index": c["clip_index"],
                "filename": c["filename"],
                "start": c["best_start"],
                "end": c["best_end"],
                "role": roles[pos % len(roles)],
                "reason": (
                    f"画面/音频活跃度 {c['energy_score']} 分，"
                    f"自动锁定高光区间 {c['best_start']:.1f}s-{c['best_end']:.1f}s"
                    + ("（置顶做黄金前 3 秒钩子）" if pos == 0 else "")
                ),
                "energy_score": c["energy_score"],
            }
        )

    fallback_plan: dict[str, Any] = {
        "mode": "local_smart",
        "prompt": prompt or "自动挑高光剪辑成爆款短视频",
        "target_platform": intent["target_platform"],
        "aspect_ratio": intent["aspect_ratio"],
        "speed": intent["speed"],
        "transition": intent["transition"],
        "bgm_preset": intent["bgm_preset"],
        "bgm_mode": intent["bgm_mode"],
        "overlay_style": intent["overlay_style"],
        "title": intent["title"],
        "headline": intent["headline"],
        "caption": intent["caption"],
        "director_note": (
            f"已基于指令自动匹配「{'抖音' if intent['target_platform'] == 'douyin' else '小红书'} {intent['aspect_ratio']}」风格，"
            f"将画面/音频能量最高的片段（{ordered[0]['filename']}，{ordered[0]['energy_score']}分）自动置顶做黄金前 3 秒钩子，"
            f"并为每段精准截取高光时间窗，搭配 {intent['speed']}x 节奏与自动配乐。"
        ),
        "clip_plan": clip_plan,
    }

    llm_plan = await _try_llm_director_plan(prompt, profiles, fallback_plan)
    return llm_plan or fallback_plan
