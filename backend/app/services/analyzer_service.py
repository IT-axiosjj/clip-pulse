from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import httpx

from app.database import get_ai_settings, utc_now_iso
from app.services.ffmpeg_service import detect_scene_cuts, detect_silences, probe_video


def _build_heuristic_segments(
    duration: float,
    platform: str,
    title: str,
    silences: list[dict[str, float]],
    scene_cuts: list[float],
) -> list[dict[str, Any]]:
    dur = max(duration, 8.0)

    # Determine segment boundaries aligned with detected scene cuts where possible
    hook_end = round(min(3.2, dur * 0.24), 2)
    pain_end = round(min(dur * 0.52, max(hook_end + 1.8, dur * 0.48)), 2)
    core_end = round(min(dur * 0.84, max(pain_end + 2.2, dur * 0.80)), 2)

    # Snap boundaries lightly to nearby real scene cuts
    for cut in scene_cuts:
        if abs(cut - hook_end) <= 0.7 and cut >= 1.5:
            hook_end = cut
            break
    for cut in scene_cuts:
        if abs(cut - pain_end) <= 0.9 and cut > hook_end + 1.2:
            pain_end = cut
            break
    for cut in scene_cuts:
        if abs(cut - core_end) <= 0.9 and cut > pain_end + 1.5:
            core_end = cut
            break

    is_dy = platform == "douyin"
    segments = [
        {
            "id": "seg-hook",
            "stage": "Hook",
            "label": "黄金前 3 秒钩子",
            "start": 0.0,
            "end": hook_end,
            "pacing_score": 93 if is_dy else 87,
            "hook_strength": 95 if is_dy else 88,
            "visual_note": "开场直接抛出结果画面/强反差对比，建议保留前 2.5~3 秒并叠加高对比大字标题。"
            if is_dy
            else "首帧构图干净有氛围感，建议 3:4 居中构图配简洁痛点封面词提升点击率。",
            "script_suggestion": f"「别再盲目踩坑了！围绕《{title[:16]}》，这 3 秒直接看结果对比…」",
            "keep_recommended": True,
        },
        {
            "id": "seg-pain",
            "stage": "Setup",
            "label": "痛点铺垫 / 场景带入",
            "start": hook_end,
            "end": pain_end,
            "pacing_score": 84,
            "hook_strength": 82,
            "visual_note": "中景快速切入使用场景，若有超过 0.5 秒的停顿建议在自动剪辑中开启「去静音」压缩节奏。",
            "script_suggestion": "「很多人做到这一步都会卡住，核心原因其实是忽略了最关键的细节…」",
            "keep_recommended": True,
        },
        {
            "id": "seg-core",
            "stage": "Core",
            "label": "核心卖点 / 干货拆解",
            "start": pain_end,
            "end": core_end,
            "pacing_score": 91,
            "hook_strength": 89,
            "visual_note": "信息密度最高段落，适合快切特写镜头 + 分点字幕卡片，提升收藏与复看率。",
            "script_suggestion": "「直接抄作业：第一步定框架，第二步卡节奏，第三步用对比镜头拉满说服力。」",
            "keep_recommended": True,
        },
        {
            "id": "seg-cta",
            "stage": "CTA",
            "label": "情绪收尾与互动引导",
            "start": core_end,
            "end": round(dur, 2),
            "pacing_score": 86,
            "hook_strength": 85,
            "visual_note": "展示最终成品/前后对比，引导评论区互动或先赞后藏。"
            if is_dy
            else "给出清单总结页，引导收藏备用与评论区提问，拉高小红书长尾搜索权重。",
            "script_suggestion": "「建议先收藏起来，下次拍之前对照着直接套用，评论区告诉我你想看哪一类拆解！」",
            "keep_recommended": True,
        },
    ]

    # Mark any segment mostly covered by silence as optional
    if silences:
        for seg in segments:
            seg_len = max(0.1, seg["end"] - seg["start"])
            silent_overlap = 0.0
            for sil in silences:
                ov = max(0.0, min(seg["end"], sil["end"]) - max(seg["start"], sil["start"]))
                silent_overlap += ov
            if silent_overlap / seg_len > 0.55:
                seg["visual_note"] += "（检测到较多静音停顿，建议裁剪或加速处理）"
                seg["pacing_score"] = max(62, seg["pacing_score"] - 15)

    return segments


async def _try_llm_enrichment(
    video: dict[str, Any],
    base_result: dict[str, Any],
    focus: str,
) -> dict[str, Any] | None:
    cfg = get_ai_settings()
    if not cfg.get("enabled") or not (cfg.get("api_key") or "").strip():
        return None

    base_url = (cfg.get("base_url") or "https://api.openai.com/v1").rstrip("/")
    model = (cfg.get("model") or "gpt-4o-mini").strip()
    api_key = cfg["api_key"].strip()

    prompt = (
        "你是资深抖音与小红书短视频爆款拆解专家。请基于以下视频信息与音视频节奏探测结果，"
        "输出严格 JSON（不要 Markdown 代码块），字段为：\n"
        "summary(字符串，80字内总结爆款逻辑), "
        "platform_fit_note(字符串，平台适配点评), "
        "rewrite_script(字符串，可直接口播的二创脚本，分段清晰), "
        "editing_suggestions(字符串数组，4条可执行自动剪辑建议)。\n\n"
        f"分析重点：{focus}\n"
        f"视频信息：{json.dumps(video, ensure_ascii=False)}\n"
        f"基础探测：{json.dumps({'silences': base_result['detected_silences'], 'scene_cuts': base_result['scene_cuts'], 'segments': base_result['segments']}, ensure_ascii=False)}"
    )

    try:
        async with httpx.AsyncClient(timeout=35.0) as client:
            resp = await client.post(
                f"{base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "temperature": 0.6,
                    "messages": [
                        {"role": "system", "content": "只返回合法 JSON 对象，不附带额外解释。"},
                        {"role": "user", "content": prompt},
                    ],
                },
            )
            resp.raise_for_status()
            data = resp.json()
            content = data["choices"][0]["message"]["content"].strip()
            if content.startswith("```"):
                content = content.strip("`")
                if content.startswith("json"):
                    content = content[4:].strip()
            parsed = json.loads(content)
            return {
                "summary": str(parsed.get("summary") or base_result["summary"]),
                "platform_fit_note": str(parsed.get("platform_fit_note") or base_result["platform_fit_note"]),
                "rewrite_script": str(parsed.get("rewrite_script") or base_result["rewrite_script"]),
                "editing_suggestions": [
                    str(x) for x in (parsed.get("editing_suggestions") or base_result["editing_suggestions"])
                ][:6],
            }
    except Exception:
        return None


async def analyze_video(
    video_row: dict[str, Any],
    file_path: Path | None,
    use_llm: bool = True,
    focus: str = "综合爆款拆解",
) -> dict[str, Any]:
    silences: list[dict[str, float]] = []
    scene_cuts: list[float] = []
    duration = float(video_row.get("duration") or 0.0)

    if file_path and file_path.exists():
        meta = probe_video(file_path)
        duration = meta["duration"] or duration or 12.0
        silences = detect_silences(file_path)
        scene_cuts = detect_scene_cuts(file_path)
    else:
        duration = duration or 15.0

    platform = video_row["platform"]
    title = video_row["title"]
    viral_score = int(video_row.get("viral_score") or 82)
    segments = _build_heuristic_segments(duration, platform, title, silences, scene_cuts)

    cut_density = len(scene_cuts) / max(duration, 1.0)
    pacing_score = min(98, max(72, int(78 + cut_density * 35 - len(silences) * 3)))
    hook_score = min(99, max(75, viral_score + (3 if platform == "douyin" else 1)))
    retention_score = min(97, max(74, int((viral_score + pacing_score) / 2)))

    is_dy = platform == "douyin"
    summary = (
        f"该{'抖音' if is_dy else '小红书'}视频整体爆款指数 {viral_score} 分，"
        f"共检测到 {len(scene_cuts)} 处明显镜头切点与 {len(silences)} 处静音停顿。"
        f"结构符合「黄金前 3 秒钩子 + 核心干货快切 + 互动收尾」模型，适合直接套用{'9:16 快节奏' if is_dy else '3:4 精致干货'}配方二创。"
    )
    platform_fit_note = (
        "抖音推荐算法强依赖前 3 秒留存与整体完播率，建议自动加速至 1.15x 并移除静音气口，统一输出 9:16 竖屏。"
        if is_dy
        else "小红书用户偏好封面精致度与收藏价值，建议裁切为 3:4 比例，保持 1.05x 清晰叙事并强化步骤总结段。"
    )
    rewrite_script = "\n".join(
        [
            f"【00:00 - {segments[0]['end']:04.1f}s | 钩子】{segments[0]['script_suggestion']}",
            f"【{segments[1]['start']:04.1f}s - {segments[1]['end']:04.1f}s | 铺垫】{segments[1]['script_suggestion']}",
            f"【{segments[2]['start']:04.1f}s - {segments[2]['end']:04.1f}s | 干货】{segments[2]['script_suggestion']}",
            f"【{segments[3]['start']:04.1f}s - {segments[3]['end']:04.1f}s | 收尾】{segments[3]['script_suggestion']}",
        ]
    )
    editing_suggestions = [
        f"优先保留前 {segments[0]['end']:.1f} 秒强视觉开场，作为二创视频的黄金 Hook。",
        f"已识别 {len(silences)} 处停顿区间，开启「自动去静音」可显著提升完播节奏。"
        if silences
        else "音频能量分布紧凑，可直接按 1.1x~1.15x 微调提速增强爽感。",
        f"目标平台适配：一键导出 {'9:16 (抖音竖屏)' if is_dy else '3:4 (小红书精致画幅)'} 避免画面黑边。",
        "可将本次结构沉淀为团队「剪辑配方」，后续导入实拍素材一键复刻同款节奏。",
    ]

    result: dict[str, Any] = {
        "video_id": video_row["id"],
        "mode": "heuristic",
        "summary": summary,
        "viral_score": viral_score,
        "hook_score": hook_score,
        "pacing_score": pacing_score,
        "retention_score": retention_score,
        "platform_fit_note": platform_fit_note,
        "detected_silences": silences,
        "scene_cuts": scene_cuts,
        "segments": segments,
        "rewrite_script": rewrite_script,
        "editing_suggestions": editing_suggestions,
        "created_at": utc_now_iso(),
    }

    if use_llm:
        llm_patch = await _try_llm_enrichment(video_row, result, focus)
        if llm_patch:
            result.update(llm_patch)
            result["mode"] = "llm"

    return result
