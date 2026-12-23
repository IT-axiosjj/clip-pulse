from __future__ import annotations

import asyncio
import json
import math
import re
import time
import urllib.parse
from datetime import datetime
from typing import Any, Optional

import httpx

from app.database import get_ai_settings, utc_now_iso

MONID_API_BASE = "https://api.monid.ai"
OVERFLOW_KEYS = {"download_link", "content_type", "link_expires_at", "file_expires_at"}


def _fmt_cn(n: int | float | None) -> str:
    if n is None:
        return "—"
    v = float(n)
    if v >= 1e8:
        return f"{v / 1e8:.1f}亿"
    if v >= 1e4:
        return f"{v / 1e4:.1f}万" if v < 1e5 else f"{v / 1e4:.0f}万"
    return str(int(round(v)))


def _median(nums: list[int | float]) -> float:
    if not nums:
        return 0.0
    s = sorted(nums)
    mid = len(s) // 2
    if len(s) % 2 == 1:
        return float(s[mid])
    return (float(s[mid - 1]) + float(s[mid])) / 2.0


def _version_badge() -> str:
    now = datetime.now()
    weekdays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
    wd = weekdays[now.weekday()]
    return f"{now.strftime('%m-%d')} {wd} · {now.strftime('%H:%M')} 版"


def _extract_rows(obj: Any) -> list[dict[str, Any]]:
    if isinstance(obj, list) and obj and isinstance(obj[0], dict):
        return obj
    if isinstance(obj, dict):
        for v in obj.values():
            r = _extract_rows(v)
            if r:
                return r
    return []


def _find_key(obj: Any, key: str) -> Optional[list[Any]]:
    if not isinstance(obj, dict):
        return None
    if isinstance(obj.get(key), list):
        return obj[key]
    for v in obj.values():
        if isinstance(v, dict):
            r = _find_key(v, key)
            if r is not None:
                return r
    return None


def _handle_of(v: dict[str, Any]) -> str:
    a = v.get("author")
    if isinstance(a, dict):
        return str(a.get("handle") or a.get("displayName") or "")
    ch = v.get("channel")
    if isinstance(ch, dict) and ch.get("name"):
        return str(ch["name"])
    return str(a or "")


def _text_of(obj: Any) -> str:
    if isinstance(obj, str):
        return obj
    if isinstance(obj, dict):
        return str(
            obj.get("text")
            or (obj.get("data") or {}).get("text")
            or obj.get("transcript")
            or ""
        )
    return ""


def _dedupe_by_url(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen: set[str] = set()
    out: list[dict[str, Any]] = []
    for it in items:
        key = str(it.get("url") or it.get("title") or "")
        if key and key in seen:
            continue
        if key:
            seen.add(key)
        out.append(it)
    return out


def _zh_error(err: str) -> str:
    err = err or "请求失败"
    m = re.search(r"Rate limited\. Retry after (\d+)s", err, re.I)
    if m:
        mins = max(1, math.ceil(int(m.group(1)) / 60))
        return f"免费额度暂时用完，约 {mins} 分钟后恢复"
    if re.search(r"temporarily unavailable", err, re.I):
        return "接口暂时不可用"
    if re.search(r"Nothing was found", err, re.I):
        return "没有找到相关内容"
    return err[:120]


def estimate_plan_cost(cfg: dict[str, Any]) -> dict[str, Any]:
    kws = [k.strip() for k in cfg.get("track_keywords", []) if k.strip()]
    ch = str(cfg.get("youtube_channel") or "").strip()
    rds = [r.strip() for r in cfg.get("reddit_subreddits", []) if r.strip()]
    x_accs = [a.strip().lstrip("@") for a in cfg.get("benchmark_accounts", []) if a.strip()]
    xhs_kws = [k.strip() for k in cfg.get("xhs_keywords", []) if k.strip()]
    dy_kws = [k.strip() for k in cfg.get("douyin_keywords", []) if k.strip()]
    deep = bool(cfg.get("deep_read", True))

    free_calls = len(kws) * 2 + (1 if ch else 0) + len(rds)
    if deep and (kws or ch):
        free_calls += (3 if kws else 0) + 3

    paid_calls = len(x_accs) + len(xhs_kws) + len(dy_kws)
    est_cost = len(x_accs) * 0.00025 + len(xhs_kws) * 0.012 + len(dy_kws) * 0.01
    return {
        "free_calls": free_calls,
        "paid_calls": paid_calls,
        "estimated_usd": round(est_cost, 4),
    }


async def check_monid_balance(api_key: str) -> dict[str, Any]:
    key = (api_key or "").strip()
    if not key:
        return {"ok": False, "balance": None, "message": "请先填写 Monid API Key"}
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(
                f"{MONID_API_BASE}/v1/wallet/balance",
                headers={
                    "Authorization": f"Bearer {key}",
                    "User-Agent": "clippulse-topic-distill/1.0",
                },
            )
            data = resp.json() if resp.content else {}
            if resp.status_code >= 400:
                msg = (
                    (data.get("error") or {}).get("message")
                    if isinstance(data.get("error"), dict)
                    else data.get("message") or f"HTTP {resp.status_code}"
                )
                return {"ok": False, "balance": None, "message": f"查询失败：{msg}"}
            bal = (data.get("balance") or {}).get("value")
            if bal is None:
                bal = data.get("value")
            if bal is None:
                return {"ok": False, "balance": None, "message": "未返回余额字段，请检查 Key"}
            return {"ok": True, "balance": float(bal), "message": f"余额 ${float(bal):.2f}"}
    except Exception as exc:
        return {"ok": False, "balance": None, "message": f"网络异常：{exc}"}


async def _run_monid_call(
    client: httpx.AsyncClient,
    api_key: str,
    provider: str,
    endpoint: str,
    input_payload: dict[str, Any],
    max_wait: float = 90.0,
) -> dict[str, Any]:
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "User-Agent": "clippulse-topic-distill/1.0",
    }
    try:
        r = await client.post(
            f"{MONID_API_BASE}/v1/run",
            headers=headers,
            json={"provider": provider, "endpoint": endpoint, "input": input_payload},
            timeout=45.0,
        )
        j = r.json() if r.content else {}
        if not j or not j.get("runId"):
            err_msg = (
                (j.get("error") or {}).get("message")
                if isinstance(j.get("error"), dict)
                else j.get("message") or j.get("error") or f"HTTP {r.status_code}"
            )
            if r.status_code == 401:
                err_msg = f"{err_msg}（Key 无效）"
            elif r.status_code == 402:
                err_msg = f"{err_msg}（余额不足）"
            return {"ok": False, "http_status": r.status_code, "cost": 0.0, "output": None, "error": str(err_msg)}

        run_id = str(j["runId"])
        t0 = time.monotonic()
        while j.get("status") not in ("COMPLETED", "FAILED") and (time.monotonic() - t0) < max_wait:
            await asyncio.sleep(1.5)
            gr = await client.get(f"{MONID_API_BASE}/v1/runs/{run_id}", headers=headers, timeout=25.0)
            gj = gr.json() if gr.content else {}
            if gj and gj.get("runId"):
                j = gj

        pr = j.get("providerResponse") or {}
        hs = int(pr.get("httpStatus") or 0)
        out = pr.get("data") if pr.get("data") is not None else (pr.get("error") or j.get("output"))

        # Handle Monid SFS overflow file link
        if isinstance(out, dict) and len(out) == 1:
            only_val = next(iter(out.values()))
            if (
                isinstance(only_val, dict)
                and set(only_val.keys()).issubset(OVERFLOW_KEYS)
                and only_val.get("download_link")
            ):
                dl = str(only_val["download_link"])
                pu = urllib.parse.urlparse(dl)
                host = pu.hostname or ""
                if pu.scheme == "https" and (host == "sfs.monid.ai" or (host.startswith("sfs.") and host.endswith(".monid.ai"))):
                    fr = await client.get(dl, timeout=60.0)
                    if fr.status_code < 400:
                        out = fr.json()

        ok = j.get("status") == "COMPLETED" and hs < 400
        cost_val = float((j.get("cost") or {}).get("value") or 0.0)
        err_out = None
        if not ok:
            if isinstance(out, dict):
                err_out = out.get("message") or (
                    (out.get("error") or {}).get("message")
                    if isinstance(out.get("error"), dict)
                    else out.get("error")
                )
            err_out = str(err_out or j.get("status") or "调用失败")
        return {
            "ok": ok,
            "http_status": hs,
            "cost": cost_val,
            "output": out if ok else None,
            "error": err_out,
        }
    except Exception as exc:
        return {"ok": False, "http_status": 0, "cost": 0.0, "output": None, "error": f"网络错误: {exc}"}


def build_sample_snapshot(cfg: dict[str, Any]) -> dict[str, Any]:
    """Rich realistic sample snapshot combining the screenshot leaderboard + viral-topic-distill multi-platform data."""
    topics = [
        {
            "id": "topic-qwen4-35b",
            "rank": 1,
            "rank_delta": "—",
            "title": "Qwen4开源35B模型：每次激活3B",
            "signal_label": "收藏+爆贴双命中",
            "signal_tone": "hot",
            "trend_status": "rising",
            "trend_label": "▲ 还在涨",
            "category": "AI模型与开源",
            "views": 3461000,
            "collects": 19700,
            "creators_count": 25,
            "posts_count": 65,
            "heat_score": 3732,
            "heat_ratio": 100,
            "platforms": ["x", "yt", "tt"],
            "suitable_video": True,
            "sponsor_friendly": True,
            "done": False,
            "why_worth": "大号收藏与全网爆贴双命中，25 人 65 帖跟进，346.1 万阅读 / 1.97 万收藏。最快那帖每小时涨 4.1 万阅读，最新一帖才发 3.8 小时。",
            "representative_posts": [
                {
                    "author": "@jasontitus",
                    "platform": "x",
                    "views": 322000,
                    "collects": 2485,
                    "hourly_rate": 2948,
                    "badge": "对标收藏",
                    "excerpt": "Qwen 4 is looped! 22.8 MB adapter over frozen Qwen4-35B-A3B (T=3) · LiveCodeBench v6: 48...",
                    "url": "https://x.com/jasontitus",
                },
                {
                    "author": "@Alibaba_Qwen",
                    "platform": "x",
                    "views": 1809000,
                    "collects": 5355,
                    "hourly_rate": 41000,
                    "badge": "官方首发",
                    "excerpt": "Qwen4-35B-A3B 开源：35B 总参数、每次大约激活 3B，官方给了权重，当天就能在 llama.cpp、vLLM、SGLang 上跑...",
                    "url": "https://x.com/Alibaba_Qwen",
                },
                {
                    "author": "@Lonely__MH",
                    "platform": "x",
                    "views": 249000,
                    "collects": 2489,
                    "hourly_rate": 5965,
                    "badge": "对标账号",
                    "excerpt": "大写的牛逼！现在只要是 Mac 用户基本都能跑无审查 Qwen4 35B！16G 内存就能发挥 Qwen4 35B 的性能！使用 llama.cpp 一条命令...",
                    "url": "https://x.com/Lonely__MH",
                },
            ],
            "angles": [
                {"type": "实测", "content": "16G 内存的 Mac 真跑 35B，速度和效果一张表说清"},
                {"type": "对比", "content": "每次只激活 3B，跟同尺寸模型比快多少、费多少内存"},
                {"type": "教程", "content": "llama.cpp 一条命令跑起来，附量化版本踩坑清单"},
            ],
            "opening_example": "「35B 的模型，16G 的 Mac 能跑？我试了，每次只用 3B。」",
            "audience_questions": [
                {"question": "量化后掉多少分？Q4 和 Q8 体感差距大吗？", "count": 38},
                {"question": "Windows 4060/4070 8G 显存能跑吗？", "count": 21},
                {"question": "和 Gemma / DeepSeek 同级模型比哪个代码更强？", "count": 17},
            ],
        },
        {
            "id": "topic-addy-agent",
            "rank": 2,
            "rank_delta": "↑2",
            "title": "Addy长文：野心是Agent的瓶颈",
            "signal_label": "收藏+爆贴双命中",
            "signal_tone": "hot",
            "trend_status": "steady",
            "trend_label": "— 已稳住",
            "category": "AI编程与Agent",
            "views": 8578000,
            "collects": 52000,
            "creators_count": 2,
            "posts_count": 11,
            "heat_score": 1987,
            "heat_ratio": 58,
            "platforms": ["x", "rd"],
            "suitable_video": False,
            "sponsor_friendly": True,
            "done": False,
            "why_worth": "单条爆款破 857 万阅读、5.2 万收藏，收藏率远高于普通资讯帖，非常适合写成大号深度拆解长文或金句串帖。",
            "representative_posts": [
                {
                    "author": "@addyosmani",
                    "platform": "x",
                    "views": 6420000,
                    "collects": 41200,
                    "hourly_rate": 18200,
                    "badge": "原文爆帖",
                    "excerpt": "Most developers still use coding agents like autocomplete. The real bottleneck isn't model IQ—it's task decomposition and ambition...",
                    "url": "https://x.com/addyosmani",
                },
                {
                    "author": "@Khazix0918",
                    "platform": "x",
                    "views": 540000,
                    "collects": 4890,
                    "hourly_rate": 3200,
                    "badge": "中文拆解",
                    "excerpt": "把 Addy 这篇长文浓缩成 5 个可执行的 Agent 工程习惯，第 3 条直接决定你能不能让 Agent 自己跑完一整晚...",
                    "url": "https://x.com/Khazix0918",
                },
            ],
            "angles": [
                {"type": "实测", "content": "按 Addy 的 5 条原则改造我的 Claude Code / Cursor 工作流"},
                {"type": "对比", "content": "把 Agent 当补全工具 vs 当外包工程师，同样需求耗时差 6 倍"},
                {"type": "教程", "content": "给 Agent 写任务说明书（Spec）的 3 段式模板"},
            ],
            "opening_example": "「为什么同样用最贵的模型，别人能让 Agent 自己干一晚，你却一直在改它的 Bug？」",
            "audience_questions": [
                {"question": "任务拆太细不是比自己写还累吗？粒度怎么控？", "count": 29},
                {"question": "怎么避免 Agent 跑偏烧光 Token？", "count": 24},
            ],
        },
        {
            "id": "topic-dan-koe-ai",
            "rank": 3,
            "rank_delta": "新",
            "title": "把Dan Koe文章喂给AI定制建议",
            "signal_label": "多平台爆贴",
            "signal_tone": "blue",
            "trend_status": "rising",
            "trend_label": "▲ 还在涨",
            "category": "AI工作流与实操",
            "views": 3599000,
            "collects": 14000,
            "creators_count": 3,
            "posts_count": 14,
            "heat_score": 1763,
            "heat_ratio": 52,
            "platforms": ["x", "yt"],
            "suitable_video": True,
            "sponsor_friendly": True,
            "done": False,
            "why_worth": "新上榜即冲到第 3，把方法论长文喂给 AI 做「个人诊断 Prompt」极易引发收藏与评论区求 Prompt，适合短视频+图文双发。",
            "representative_posts": [
                {
                    "author": "@MinLiBuilds",
                    "platform": "x",
                    "views": 1280000,
                    "collects": 9600,
                    "hourly_rate": 11500,
                    "badge": "对标账号",
                    "excerpt": "I fed Dan Koe's top 10 essays into Claude as a system prompt and asked it to roast my weekly schedule. The output hit way too hard...",
                    "url": "https://x.com/MinLiBuilds",
                }
            ],
            "angles": [
                {"type": "实测", "content": "把顶流创作者的 10 篇长文做成个人教练 Skill，现场诊断我的账号"},
                {"type": "教程", "content": "3 分钟搭一个「毒舌复盘顾问」Prompt，附完整提示词"},
            ],
            "opening_example": "「别再只让 AI 帮你写文案了！我把 Dan Koe 的文章喂给 AI，让它反向审视我的人生计划……」",
            "audience_questions": [
                {"question": "完整 Prompt 和知识库文件能分享一份吗？", "count": 56},
                {"question": "用 DeepSeek 或 Kimi 也能跑出同样效果吗？", "count": 19},
            ],
        },
        {
            "id": "topic-nano-banana-3",
            "rank": 4,
            "rank_delta": "↑5",
            "title": "Nano Banana 3上线可免费用",
            "signal_label": "多平台爆贴",
            "signal_tone": "blue",
            "trend_status": "rising",
            "trend_label": "▲ 还在涨",
            "category": "AI产品与模型",
            "views": 953000,
            "collects": 3120,
            "creators_count": 15,
            "posts_count": 34,
            "heat_score": 1747,
            "heat_ratio": 51,
            "platforms": ["x", "yt", "tt"],
            "suitable_video": True,
            "sponsor_friendly": True,
            "done": False,
            "why_worth": "排名飙升 5 位，15 位创作者同时跟进，属于「免费可用 + 视觉冲击强」的天然短视频流量密码。",
            "representative_posts": [
                {
                    "author": "@TheoreticallyMedia",
                    "platform": "yt",
                    "views": 186000,
                    "collects": 4200,
                    "hourly_rate": 6800,
                    "badge": "YouTube 爆款",
                    "excerpt": "Nano Banana 3 just dropped for FREE — testing character consistency & multi-angle edits in 60 seconds...",
                    "url": "https://www.youtube.com/@TheoreticallyMedia",
                }
            ],
            "angles": [
                {"type": "实测", "content": "免费白嫖攻略 + 5 组实测对比图（人像一致性/文字渲染/电商图）"},
                {"type": "对比", "content": "对比 Midjourney 与即梦，谁更适合做小红书封面？"},
            ],
            "opening_example": "「免费！刚刚上线的 Nano Banana 3，居然能一句话把同一张脸换 10 个机位还不崩？」",
            "audience_questions": [
                {"question": "国内网络怎么访问？每天免费额度有多少？", "count": 44},
                {"question": "支持中文提示词直出海报文字吗？", "count": 27},
            ],
        },
        {
            "id": "topic-happywan-45s",
            "rank": 5,
            "rank_delta": "↓1",
            "title": "HappyWan发布：支持45秒视频",
            "signal_label": "多平台爆贴",
            "signal_tone": "blue",
            "trend_status": "rising",
            "trend_label": "▲ 还在涨",
            "category": "AI视频与创意流",
            "views": 1065000,
            "collects": 1604,
            "creators_count": 20,
            "posts_count": 41,
            "heat_score": 1021,
            "heat_ratio": 34,
            "platforms": ["x", "yt", "tt"],
            "suitable_video": True,
            "sponsor_friendly": True,
            "done": False,
            "why_worth": "AI 视频赛道核心突破——从 5 秒拉长到 45 秒连续镜头，TikTok 上单条演示视频已破 57.7 万播放，极度适合做视频对比测评。",
            "representative_posts": [
                {
                    "author": "@aivideo_lab",
                    "platform": "tt",
                    "views": 577000,
                    "collects": 14300,
                    "hourly_rate": 9100,
                    "badge": "TikTok 爆款",
                    "excerpt": "45 seconds single-take AI video without melting faces?! Here is the exact prompt + seed...",
                    "url": "https://www.tiktok.com",
                }
            ],
            "angles": [
                {"type": "实测", "content": "实测 45 秒一镜到底，第几秒开始出现画面崩坏？"},
                {"type": "教程", "content": "用 HappyWan + ClipPulse 自动剪辑，10 分钟产出一条 AI 短剧"},
            ],
            "opening_example": "「AI 视频终于不再只有 5 秒了！实测一口气生成 45 秒长镜头，结果出乎意料……」",
            "audience_questions": [
                {"question": "本地显存要多大？云端生成一条多少钱？", "count": 31},
                {"question": "能配合首尾帧控制做口播数字人吗？", "count": 18},
            ],
        },
        {
            "id": "topic-hermes-agent",
            "rank": 6,
            "rank_delta": "新",
            "title": "Hermes Agent 1.0正式发布",
            "signal_label": "多平台爆贴",
            "signal_tone": "blue",
            "trend_status": "rising",
            "trend_label": "▲ 还在涨",
            "category": "出海与AI基建",
            "views": 723000,
            "collects": 2777,
            "creators_count": 3,
            "posts_count": 9,
            "heat_score": 831,
            "heat_ratio": 29,
            "platforms": ["x", "yt"],
            "suitable_video": False,
            "sponsor_friendly": False,
            "done": False,
            "why_worth": "新发开源 Agent 框架，主打轻量工具调用与本地沙箱，技术圈收藏比极高，适合做小号快讯或 GitHub 精选。",
            "representative_posts": [
                {
                    "author": "@NousResearch",
                    "platform": "x",
                    "views": 480000,
                    "collects": 1950,
                    "hourly_rate": 4100,
                    "badge": "官方发布",
                    "excerpt": "Introducing Hermes Agent 1.0: deterministic tool orchestration + zero-bloat local runtime...",
                    "url": "https://x.com/NousResearch",
                }
            ],
            "angles": [
                {"type": "对比", "content": "Hermes Agent vs OpenClaw / LangGraph，轻量化到底省了多少代码"},
                {"type": "教程", "content": "5 分钟部署 Hermes Agent 接管日常日报抓取"},
            ],
            "opening_example": "「又一个 Agent 框架？但 Hermes 1.0 把配置砍掉 80% 之后，真香了。」",
            "audience_questions": [
                {"question": "支持接 MCP Server 和本地 Ollama 吗？", "count": 15},
            ],
        },
        {
            "id": "topic-mflashkv",
            "rank": 7,
            "rank_delta": "↓3",
            "title": "MFlashKV开源：SSD做KV缓存",
            "signal_label": "收藏+爆贴双命中",
            "signal_tone": "hot",
            "trend_status": "steady",
            "trend_label": "— 已稳住",
            "category": "AI模型与开源",
            "views": 923000,
            "collects": 4289,
            "creators_count": 2,
            "posts_count": 7,
            "heat_score": 698,
            "heat_ratio": 24,
            "platforms": ["x", "rd"],
            "suitable_video": False,
            "sponsor_friendly": False,
            "done": False,
            "why_worth": "显存焦虑的终极解法之一，把 NVMe SSD 当作 KV Cache 扩展池，Reddit r/LocalLLaMA 讨论非常热烈。",
            "representative_posts": [
                {
                    "author": "r/LocalLLaMA",
                    "platform": "rd",
                    "views": 210000,
                    "collects": 1820,
                    "hourly_rate": 1400,
                    "badge": "Reddit 热帖",
                    "excerpt": "MFlashKV lets you offload long-context KV cache to NVMe SSD with <8% latency overhead...",
                    "url": "https://www.reddit.com/r/LocalLLaMA",
                }
            ],
            "angles": [
                {"type": "实测", "content": "普通 4090 配 PCIe 4.0 SSD 跑 128K 上下文实测吞吐"},
            ],
            "opening_example": "「显存不够，SSD 来凑？这个刚开源的 MFlashKV 把长文本推理成本打下来了。」",
            "audience_questions": [
                {"question": "很伤 SSD 寿命（TBW）吗？", "count": 26},
            ],
        },
        {
            "id": "topic-ai-ugc-2",
            "rank": 8,
            "rank_delta": "↑1",
            "title": "免费AI UGC 2.0制作工作流发布",
            "signal_label": "高收藏加权",
            "signal_tone": "amber",
            "trend_status": "steady",
            "trend_label": "— 已稳住",
            "category": "AI工作流与实操",
            "views": 1943000,
            "collects": 29000,
            "creators_count": 1,
            "posts_count": 5,
            "heat_score": 615,
            "heat_ratio": 21,
            "platforms": ["x", "yt", "tt"],
            "suitable_video": True,
            "sponsor_friendly": True,
            "done": False,
            "why_worth": "出海电商与带货短视频最刚需的 AI UGC 工作流，收藏数高达 2.9 万，商单转化率极强，天然契合 ClipPulse 的视频剪辑场景。",
            "representative_posts": [
                {
                    "author": "@ugc_workflow",
                    "platform": "x",
                    "views": 1943000,
                    "collects": 29000,
                    "hourly_rate": 5200,
                    "badge": "超高收藏",
                    "excerpt": "Zero-cost AI UGC 2.0 pipeline: product photo -> natural hand-held demo -> lip-sync voiceover -> auto-cut...",
                    "url": "https://x.com",
                }
            ],
            "angles": [
                {"type": "教程", "content": "从一张商品图到 15 秒高转化口播带货视频，全免费闭环实操"},
                {"type": "对比", "content": "真人实拍一条 800 元 vs AI UGC 2.0 批量出 10 条效果对比"},
            ],
            "opening_example": "「做跨境和抖音带货的别再花冤枉钱找外模了，这套免费 AI UGC 2.0 工作流真能直接投流。」",
            "audience_questions": [
                {"question": "口型同步和手部拿产品自然吗？会不会一眼 AI？", "count": 41},
            ],
        },
        {
            "id": "topic-gemini4-agent",
            "rank": 9,
            "rank_delta": "↑4",
            "title": "Gemini 4八步搭建Agent团队",
            "signal_label": "高收藏加权",
            "signal_tone": "amber",
            "trend_status": "steady",
            "trend_label": "— 已稳住",
            "category": "AI编程与Agent",
            "views": 3096000,
            "collects": 13000,
            "creators_count": 1,
            "posts_count": 6,
            "heat_score": 561,
            "heat_ratio": 19,
            "platforms": ["x", "yt"],
            "suitable_video": True,
            "sponsor_friendly": True,
            "done": False,
            "why_worth": "309 万阅读的保姆级多 Agent 编排教程，结构清晰分 8 步，极适合拆成系列图文或长视频。",
            "representative_posts": [
                {
                    "author": "@build_with_ai",
                    "platform": "x",
                    "views": 3096000,
                    "collects": 13000,
                    "hourly_rate": 3800,
                    "badge": "教程爆款",
                    "excerpt": "How I built a 4-agent content & coding team on Gemini 4 in 8 concrete steps (with full repo)...",
                    "url": "https://x.com",
                }
            ],
            "angles": [
                {"type": "教程", "content": "8 步复刻 4 人 AI 团队：选题官 + 写手 + 剪辑导演 + 质检员"},
            ],
            "opening_example": "「一个人怎么日更 3 个平台？我按这 8 步搭了一支 4 个 Agent 的内容小队。」",
            "audience_questions": [
                {"question": "跑一轮 4 个 Agent 大概烧多少 API 费用？", "count": 33},
            ],
        },
    ]

    platforms_raw = {
        "yt": [
            {
                "title": "Qwen4-35B-A3B Local Benchmark on M3 MacBook Pro (16GB RAM!)",
                "ch": "@TheoreticallyMedia",
                "views": 99400,
                "dur": 542,
                "url": "https://www.youtube.com/watch?v=demo1",
                "thumb": "",
                "date": "2026-12-11",
                "q": "Qwen4",
            },
            {
                "title": "Nano Banana 3 FREE Image & Video Consistency Test — Insane Results",
                "ch": "@AIExplained",
                "views": 84200,
                "dur": 418,
                "url": "https://www.youtube.com/watch?v=demo2",
                "thumb": "",
                "date": "2026-12-11",
                "q": "AI video",
            },
            {
                "title": "I Built a 4-Agent Team with Gemini 4 in 8 Steps (Full Workflow)",
                "ch": "@MattWolfe",
                "views": 67500,
                "dur": 785,
                "url": "https://www.youtube.com/watch?v=demo3",
                "thumb": "",
                "date": "2026-12-10",
                "q": "AI agent",
            },
        ],
        "tt": [
            {
                "title": "HappyWan 45s single-take AI video test — zero face melt?! #aivideo",
                "ch": "aivideo_lab",
                "views": 577000,
                "likes": 46200,
                "dur": 45,
                "url": "https://www.tiktok.com/@aivideo_lab/video/1",
                "thumb": "",
                "open": "Stop scrolling—this entire 45-second clip was generated in one prompt without a single cut...",
                "q": "AI video",
            },
            {
                "title": "Running Qwen4 35B on a 16GB MacBook Air with 3B active params",
                "ch": "local_ai_tips",
                "views": 312000,
                "likes": 28400,
                "dur": 38,
                "url": "https://www.tiktok.com/@local_ai_tips/video/2",
                "thumb": "",
                "open": "Everyone said 35B models need a $3000 GPU. Watch my MacBook run it at 42 tokens per second...",
                "q": "Qwen4",
            },
            {
                "title": "Free AI UGC 2.0 workflow for TikTok Shop creators",
                "ch": "ecom_ai_hack",
                "views": 248000,
                "likes": 19100,
                "dur": 52,
                "url": "https://www.tiktok.com/@ecom_ai_hack/video/3",
                "thumb": "",
                "open": "You only need one product photo and 3 free tools to make studio-grade UGC ads...",
                "q": "AI video",
            },
        ],
        "ch": [
            {
                "title": "This 90-Second AI Short Film Broke Every Rule",
                "views": 215000,
                "dur": 295,
                "url": "https://www.youtube.com/watch?v=ch1",
                "thumb": "",
                "date": "2026-12-09",
            },
            {
                "title": "Complete AI Video Stack 2026: HappyWan vs Sora vs Kling",
                "views": 112000,
                "dur": 860,
                "url": "https://www.youtube.com/watch?v=ch2",
                "thumb": "",
                "date": "2026-12-07",
            },
            {
                "title": "Why 90% of AI UGC Ads Fail in the First 3 Seconds",
                "views": 168000,
                "dur": 340,
                "url": "https://www.youtube.com/watch?v=ch3",
                "thumb": "",
                "date": "2026-12-05",
            },
        ],
        "rd": [
            {
                "title": "MFlashKV: Offloading 128k KV Cache to NVMe SSD on consumer 4090 — benchmarks inside",
                "sub": "LocalLLaMA",
                "likes": 1840,
                "comments": 312,
                "url": "https://www.reddit.com/r/LocalLLaMA/comments/demo1",
            },
            {
                "title": "Qwen4-35B-A3B GGUF Q4_K_M vs Q8_0 perplexity & coding quality comparison",
                "sub": "LocalLLaMA",
                "likes": 1420,
                "comments": 268,
                "url": "https://www.reddit.com/r/LocalLLaMA/comments/demo2",
            },
            {
                "title": "Best free AI UGC workflow that doesn't look uncanny in 2026?",
                "sub": "aivideo",
                "likes": 690,
                "comments": 154,
                "url": "https://www.reddit.com/r/aivideo/comments/demo3",
            },
        ],
        "x": [
            {
                "u": "Alibaba_Qwen",
                "title": "Qwen4-35B-A3B 开源：35B 总参数、每次大约激活 3B，官方给了权重，当天就能在 llama.cpp、vLLM、SGLang 上跑",
                "views": 1809000,
                "likes": 12400,
                "collects": 5355,
                "url": "https://x.com/Alibaba_Qwen",
                "date": "2026-12-11",
            },
            {
                "u": "Lonely__MH",
                "title": "大写的牛逼！现在只要是 Mac 用户基本都能跑无审查 Qwen4 35B！16G 内存就能发挥 Qwen4 35B 的性能！",
                "views": 249000,
                "likes": 1820,
                "collects": 2489,
                "url": "https://x.com/Lonely__MH",
                "date": "2026-12-11",
            },
            {
                "u": "Khazix0918",
                "title": "把 Addy 这篇长文浓缩成 5 个可执行的 Agent 工程习惯，第 3 条直接决定你能不能让 Agent 自己跑完一整晚",
                "views": 540000,
                "likes": 4300,
                "collects": 4890,
                "url": "https://x.com/Khazix0918",
                "date": "2026-12-10",
            },
        ],
        "xhs": [],
        "dy": [],
        "cm": [
            {
                "title": "量化到 Q4_K_M 后代码能力掉多少分？16G 内存开浏览器会不会 OOM？",
                "likes": 382,
                "from": "Qwen4-35B-A3B Local Benchmark on M3 MacBook Pro",
            },
            {
                "title": "Windows 4060 8G 显存能把部分层 offload 到内存跑吗？速度大概多少 token/s？",
                "likes": 214,
                "from": "Qwen4-35B-A3B Local Benchmark on M3 MacBook Pro",
            },
            {
                "title": "Please share the exact prompt & negative prompt for the 45s single-take shot!",
                "likes": 195,
                "from": "HappyWan 45s single-take AI video test",
            },
        ],
    }

    platform_cards = [
        {
            "key": "x",
            "name": "X",
            "badge": "已接",
            "badge_tone": "connected",
            "metric": "1085 帖",
            "sub": "筛掉广告/无关 327 · 聚成 490 个话题",
            "connected": True,
        },
        {
            "key": "yt",
            "name": "YouTube",
            "badge": "免费",
            "badge_tone": "free",
            "metric": "9.9万",
            "sub": "Qwen4 最高播放 · 48h 新片 3 条",
            "connected": True,
        },
        {
            "key": "tt",
            "name": "TikTok",
            "badge": "免费",
            "badge_tone": "free",
            "metric": "57.7万",
            "sub": "HappyWan 最高播放 · 7 天 8 条",
            "connected": True,
        },
        {
            "key": "rd",
            "name": "Reddit",
            "badge": "免费",
            "badge_tone": "free",
            "metric": "1840 赞",
            "sub": "已接：r/LocalLLaMA & r/aivideo",
            "connected": True,
        },
        {
            "key": "xhs",
            "name": "小红书",
            "badge": "约$0.01/条",
            "badge_tone": "paid",
            "metric": "—",
            "sub": "待接：封面墙 + 收藏比（填关键词开启）",
            "connected": False,
        },
        {
            "key": "dy",
            "name": "抖音",
            "badge": "约$0.01/条",
            "badge_tone": "paid",
            "metric": "—",
            "sub": "待接：同题视频点赞/评论（填关键词开启）",
            "connected": False,
        },
    ]

    return {
        "version_label": _version_badge(),
        "is_sample": True,
        "platform_cards": platform_cards,
        "topics": topics,
        "platforms_raw": platforms_raw,
        "runs": [],
        "stats": {
            "total_calls": 18,
            "failed_calls": 0,
            "total_items": sum(len(v) for k, v in platforms_raw.items() if k != "cm"),
            "total_cost_usd": 0.02,
        },
        "distill_mode": "sample",
        "plan_estimate": estimate_plan_cost(cfg),
    }


def _build_platform_cards(platforms_raw: dict[str, list[dict[str, Any]]]) -> list[dict[str, Any]]:
    def _card(key: str, name: str, badge: str, badge_tone: str, items: list[dict[str, Any]], val_key: str, empty_sub: str, connected_sub_fn):
        if not items:
            return {
                "key": key,
                "name": name,
                "badge": badge,
                "badge_tone": badge_tone,
                "metric": "—",
                "sub": empty_sub,
                "connected": False,
            }
        top_v = max(int(x.get(val_key) or 0) for x in items)
        return {
            "key": key,
            "name": name,
            "badge": "已接" if badge_tone == "paid" else badge,
            "badge_tone": "connected" if badge_tone == "paid" else badge_tone,
            "metric": f"{len(items)} 帖" if key == "x" else _fmt_cn(top_v),
            "sub": connected_sub_fn(items, top_v),
            "connected": True,
        }

    return [
        _card(
            "x",
            "X",
            "$0.00025/号",
            "paid",
            platforms_raw.get("x", []),
            "views",
            "待接：填对标账号开启推文采集",
            lambda a, top: f"最高浏览 {_fmt_cn(top)} · 共 {len(a)} 条原创",
        ),
        _card(
            "yt",
            "YouTube",
            "免费",
            "free",
            platforms_raw.get("yt", []),
            "views",
            "待接：填赛道关键词采集",
            lambda a, top: f"最高播放 · 共 {len(a)} 条 · 中位数 {_fmt_cn(_median([x.get('views', 0) for x in a]))}",
        ),
        _card(
            "tt",
            "TikTok",
            "免费",
            "free",
            platforms_raw.get("tt", []),
            "views",
            "待接：填赛道关键词采集",
            lambda a, top: f"最高播放 · 共 {len(a)} 条 · 含开头字幕",
        ),
        _card(
            "rd",
            "Reddit",
            "免费",
            "free",
            platforms_raw.get("rd", []),
            "likes",
            "待接：看老外在问什么",
            lambda a, top: f"最高赞 · 共 {len(a)} 条高赞讨论",
        ),
        _card(
            "xhs",
            "小红书",
            "约$0.01/条",
            "paid",
            platforms_raw.get("xhs", []),
            "likes",
            "待接：封面墙 + 收藏比",
            lambda a, top: f"最高赞 · 共 {len(a)} 条笔记",
        ),
        _card(
            "dy",
            "抖音",
            "约$0.01/条",
            "paid",
            platforms_raw.get("dy", []),
            "likes",
            "待接：同题视频点赞/评论",
            lambda a, top: f"最高赞 · 共 {len(a)} 条视频",
        ),
    ]


def _heuristic_distill_topics(
    platforms_raw: dict[str, list[dict[str, Any]]],
    cfg: dict[str, Any],
) -> list[dict[str, Any]]:
    """Build ranked topics directly from collected multi-platform items without external LLM."""
    pool: list[dict[str, Any]] = []
    for pkey in ("yt", "tt", "ch", "x", "xhs", "dy", "rd"):
        for item in platforms_raw.get(pkey, []):
            views = int(item.get("views") or 0)
            likes = int(item.get("likes") or 0)
            collects = int(item.get("collects") or likes // 3)
            score_raw = views if views > 0 else likes * 18
            pool.append(
                {
                    "pkey": "yt" if pkey == "ch" else pkey,
                    "title": str(item.get("title") or "").strip(),
                    "author": str(item.get("ch") or item.get("u") or item.get("sub") or "创作者"),
                    "views": views or likes * 12,
                    "likes": likes,
                    "collects": collects,
                    "score_raw": score_raw,
                    "url": str(item.get("url") or ""),
                    "open": str(item.get("open") or ""),
                    "q": str(item.get("q") or ""),
                }
            )
    pool.sort(key=lambda x: x["score_raw"], reverse=True)
    top_comments = platforms_raw.get("cm", [])[:6]
    pos_tags = cfg.get("positioning_tags") or ["AI 工具实测"]

    topics: list[dict[str, Any]] = []
    max_raw = max((p["score_raw"] for p in pool[:10]), default=1) or 1
    for idx, p in enumerate(pool[:10], start=1):
        heat = max(220, int(round((p["score_raw"] / max_raw) * 3200)))
        ratio = max(14, min(100, int(round((p["score_raw"] / max_raw) * 100))))
        pkey = p["pkey"]
        is_video = pkey in ("yt", "tt", "dy")
        title_clean = p["title"][:44] or f"热门选题 #{idx}"
        q_list = [
            {"question": c["title"][:60], "count": max(5, int(c.get("likes", 10)))}
            for c in top_comments[:3]
        ]
        if not q_list:
            q_list = [
                {"question": "具体上手成本和免费额度是多少？", "count": 18},
                {"question": "和现有同类方案比核心优势在哪里？", "count": 12},
            ]
        topics.append(
            {
                "id": f"topic-live-{idx}",
                "rank": idx,
                "rank_delta": "新" if idx <= 3 else "↑1",
                "title": title_clean,
                "signal_label": "多平台爆贴" if idx <= 4 else "高互动加权",
                "signal_tone": "hot" if idx <= 2 else ("blue" if idx <= 6 else "amber"),
                "trend_status": "rising" if idx <= 5 else "steady",
                "trend_label": "▲ 还在涨" if idx <= 5 else "— 已稳住",
                "category": p["q"] or pos_tags[0],
                "views": p["views"],
                "collects": p["collects"],
                "creators_count": max(1, min(20, idx + 2)),
                "posts_count": max(2, min(40, idx * 3)),
                "heat_score": heat,
                "heat_ratio": ratio,
                "platforms": [pkey],
                "suitable_video": is_video,
                "sponsor_friendly": idx % 2 == 1,
                "done": False,
                "why_worth": f"来自 {pkey.upper()} 真实采集高热内容，阅读/播放约 {_fmt_cn(p['views'])}、互动收藏约 {_fmt_cn(p['collects'])}，切合你的「{pos_tags[0]}」定位。",
                "representative_posts": [
                    {
                        "author": f"@{p['author'].lstrip('@')}",
                        "platform": pkey,
                        "views": p["views"],
                        "collects": p["collects"],
                        "hourly_rate": max(120, p["views"] // 48),
                        "badge": f"{pkey.upper()} 高热",
                        "excerpt": p["open"] or p["title"],
                        "url": p["url"],
                    }
                ],
                "angles": [
                    {"type": "实测", "content": f"围绕「{title_clean[:20]}」做一手实测，用数据对比讲清真实效果"},
                    {"type": "教程", "content": "提炼 3 步可复现操作清单，降低观众上手门槛"},
                ],
                "opening_example": f"「{p['open'][:52] if p['open'] else f'全网都在刷的 {title_clean[:18]}，我花 2 小时实测后发现了 3 个关键细节。'}」",
                "audience_questions": q_list,
            }
        )
    return topics


def _build_digest_for_llm(platforms_raw: dict[str, list[dict[str, Any]]], cfg: dict[str, Any]) -> str:
    lines: list[str] = []

    def add_sec(name: str, items: list[dict[str, Any]], fmt_fn, limit: int = 6):
        if not items:
            return
        lines.append(f"【{name}】")
        for x in items[:limit]:
            lines.append("- " + fmt_fn(x))

    add_sec("YouTube 搜索 播放最高", platforms_raw.get("yt", []), lambda x: f"{str(x.get('title',''))[:70]}｜{_fmt_cn(x.get('views'))}播放")
    add_sec("TikTok 搜索 播放最高", platforms_raw.get("tt", []), lambda x: f"{str(x.get('title',''))[:60]}｜{_fmt_cn(x.get('views'))}播放" + (f"｜开头:{str(x.get('open',''))[:50]}" if x.get("open") else ""))
    add_sec("对标频道视频", platforms_raw.get("ch", []), lambda x: f"{str(x.get('title',''))[:70]}｜{_fmt_cn(x.get('views'))}播放")
    add_sec("YouTube 热评", platforms_raw.get("cm", []), lambda x: f"{str(x.get('title',''))[:80]}｜{x.get('likes',0)}赞")
    add_sec("Reddit 热帖", platforms_raw.get("rd", []), lambda x: f"r/{x.get('sub','')}: {str(x.get('title',''))[:70]}｜{x.get('likes',0)}赞")
    add_sec("X 高赞推文", platforms_raw.get("x", []), lambda x: f"@{x.get('u','')}: {str(x.get('title',''))[:70]}｜{_fmt_cn(x.get('views'))}浏览")
    add_sec("小红书爆款", platforms_raw.get("xhs", []), lambda x: f"{str(x.get('title',''))[:40]}｜{x.get('likes',0)}赞 {x.get('collects',0)}藏")
    add_sec("抖音爆款", platforms_raw.get("dy", []), lambda x: f"{str(x.get('title',''))[:40]}｜{x.get('likes',0)}赞 {x.get('collects',0)}藏")
    return "\n".join(lines)[:6000]


async def collect_from_monid(
    cfg: dict[str, Any],
    progress_cb: Optional[Any] = None,
) -> dict[str, Any]:
    api_key = str(cfg.get("monid_api_key") or "").strip()
    if not api_key:
        raise ValueError("请先填写 Monid API Key 后再开始多平台采集")

    kws = [k.strip() for k in cfg.get("track_keywords", []) if k.strip()]
    ch = str(cfg.get("youtube_channel") or "").strip()
    rds = [r.strip().lstrip("r/") for r in cfg.get("reddit_subreddits", []) if r.strip()]
    x_accs = [a.strip().lstrip("@") for a in cfg.get("benchmark_accounts", []) if a.strip()]
    xhs_kws = [k.strip() for k in cfg.get("xhs_keywords", []) if k.strip()]
    dy_kws = [k.strip() for k in cfg.get("douyin_keywords", []) if k.strip()]
    tt_range = str(cfg.get("tiktok_range") or "")
    deep = bool(cfg.get("deep_read", True))

    jobs: list[dict[str, Any]] = []
    for q in kws:
        jobs.append({"src": "yt", "paid": False, "label": f"YouTube 搜「{q}」", "provider": "sft", "endpoint": "/free/youtube/search", "input": {"body": {"query": q, "limit": 10}}, "q": q})
        tt_body: dict[str, Any] = {"query": q, "limit": 20, "sortBy": "most-liked"}
        if tt_range:
            tt_body["postedWithin"] = tt_range
        jobs.append({"src": "tt", "paid": False, "label": f"TikTok 搜「{q}」", "provider": "sft", "endpoint": "/free/tiktok/search", "input": {"body": tt_body}, "q": q})

    if ch:
        jobs.append({"src": "ch", "paid": False, "label": f"频道 {ch} 最近视频", "provider": "sft", "endpoint": "/free/youtube/channel-videos", "input": {"body": {"channel": ch, "limit": 10}}})

    rd_posted = tt_range if tt_range in ("this-week", "this-month") else "all"
    for s in rds:
        jobs.append({"src": "rd", "paid": False, "label": f"Reddit r/{s}", "provider": "sft", "endpoint": "/free/reddit/subreddit-posts", "input": {"body": {"subreddit": s, "sort": "top", "postedWithin": rd_posted, "limit": 15}}})

    for u in x_accs:
        jobs.append({"src": "x", "paid": True, "label": f"X @{u}", "provider": "twitterdata.io", "endpoint": "/users/tweets", "input": {"queryParams": {"username": u, "filter": "original", "limit": 50}}, "u": u})

    for q in xhs_kws:
        jobs.append({"src": "xhs", "paid": True, "label": f"小红书搜「{q}」", "provider": "anyapi", "endpoint": "/rednote.search", "input": {"body": {"query": q, "sort": "general", "max_cost_usd": 0.012}}, "q": q})

    dy_pub_time = "7" if tt_range == "this-week" else ("180" if tt_range == "this-month" else "0")
    for q in dy_kws:
        jobs.append({"src": "dy", "paid": True, "label": f"抖音搜「{q}」", "provider": "tikhub", "endpoint": "/api/v1/douyin/search/fetch_general_search_v2", "input": {"body": {"keyword": q, "sort_type": "1", "content_type": "1", "publish_time": dy_pub_time, "filter_duration": "0", "cursor": 0, "search_id": "", "backtrace": ""}}, "q": q})

    if not jobs:
        raise ValueError("请至少填写一个赛道关键词、对标频道或对标账号")

    platforms_raw: dict[str, list[dict[str, Any]]] = {
        "yt": [], "tt": [], "ch": [], "cm": [], "rd": [], "x": [], "xhs": [], "dy": []
    }
    runs: list[dict[str, Any]] = []
    sem = asyncio.Semaphore(3)
    est_total = len(jobs) + ((3 if kws else 0) + 3 if (deep and (kws or ch)) else 0)
    done_count = 0

    def _emit(label: str) -> None:
        if progress_cb:
            progress_cb(done_count, max(est_total, done_count), label, list(runs))

    _emit("正在连接 Monid 多平台采集接口...")

    async with httpx.AsyncClient() as client:
        async def exec_call(label: str, provider: str, endpoint: str, inp: dict[str, Any], paid: bool) -> Any:
            nonlocal done_count
            async with sem:
                _emit(f"正在采集：{label}")
                res = await _run_monid_call(client, api_key, provider, endpoint, inp)
                if not res["ok"] and re.search(r"temporarily unavailable|timed out", str(res.get("error") or ""), re.I):
                    _emit(f"暂时不可用，3 秒后重试：{label}")
                    await asyncio.sleep(3.0)
                    res = await _run_monid_call(client, api_key, provider, endpoint, inp)
                runs.append({
                    "label": label,
                    "provider": provider,
                    "endpoint": endpoint,
                    "paid": paid,
                    "ok": res["ok"],
                    "cost": res["cost"],
                    "error": _zh_error(str(res.get("error") or "")) if not res["ok"] else "",
                })
                done_count += 1
                _emit(f"已完成：{label}")
                return res["output"] if res["ok"] else None

        def _yt_thumb_fallback(v: dict[str, Any]) -> str:
            t = str(v.get("thumbnailUrl") or v.get("thumbnail") or "").strip()
            if t:
                return t
            u = str(v.get("url") or "")
            m = re.search(r"(?:v=|youtu\.be/|shorts/)([A-Za-z0-9_-]{11})", u)
            return f"https://i.ytimg.com/vi/{m.group(1)}/hqdefault.jpg" if m else ""

        def _x_thumb_extract(t: dict[str, Any]) -> str:
            for k in ("thumbnailUrl", "thumbnail", "image", "image_url", "media_url"):
                if t.get(k):
                    return str(t[k])
            media = t.get("media") or t.get("photos") or t.get("videos") or []
            if isinstance(media, list) and media:
                first = media[0]
                if isinstance(first, str):
                    return first
                if isinstance(first, dict):
                    for k in ("media_url_https", "thumbnail_url", "thumbnailUrl", "poster", "url"):
                        if first.get(k):
                            return str(first[k])
            return ""

        def normalize(job: dict[str, Any], out: Any) -> None:
            if not out:
                return
            src = job["src"]
            if src == "yt":
                for v in _extract_rows(out):
                    platforms_raw["yt"].append({
                        "title": v.get("title") or "",
                        "ch": _handle_of(v),
                        "views": int(v.get("views") or 0),
                        "dur": v.get("durationSeconds"),
                        "url": v.get("url") or "",
                        "thumb": _yt_thumb_fallback(v),
                        "date": str(v.get("postedAt") or v.get("publishedAt") or "")[:10],
                        "q": job.get("q", ""),
                    })
            elif src == "tt":
                for v in _extract_rows(out):
                    platforms_raw["tt"].append({
                        "title": str(v.get("text") or "")[:140],
                        "ch": _handle_of(v),
                        "views": int(v.get("views") or 0),
                        "likes": int(v.get("likes") or 0),
                        "dur": v.get("durationSeconds"),
                        "url": v.get("url") or "",
                        "thumb": v.get("thumbnailUrl") or v.get("cover") or v.get("coverUrl") or "",
                        "date": str(v.get("postedAt") or v.get("createTime") or "")[:10],
                        "q": job.get("q", ""),
                    })
            elif src == "ch":
                for v in _extract_rows(out):
                    platforms_raw["ch"].append({
                        "title": v.get("title") or "",
                        "views": int(v.get("views") or 0),
                        "dur": v.get("durationSeconds"),
                        "url": v.get("url") or "",
                        "thumb": _yt_thumb_fallback(v),
                        "date": str(v.get("postedAt") or "")[:10],
                    })
            elif src == "rd":
                for p in _extract_rows(out):
                    if p.get("title"):
                        platforms_raw["rd"].append({
                            "title": p["title"],
                            "sub": p.get("subreddit") or "",
                            "likes": int(p.get("likes") or 0),
                            "comments": int(p.get("comments") or 0),
                            "url": p.get("url") or "",
                        })
            elif src == "x":
                for t in _extract_rows(out):
                    st = t.get("stats") or {}
                    created = t.get("created_at")
                    dt_str = (
                        datetime.fromtimestamp(created).strftime("%Y-%m-%d")
                        if isinstance(created, (int, float))
                        else str(created or "")[:10]
                    )
                    platforms_raw["x"].append({
                        "u": job.get("u", ""),
                        "title": re.sub(r"\s+", " ", str(t.get("text") or ""))[:200],
                        "views": int(st.get("views") or 0),
                        "likes": int(st.get("likes") or 0),
                        "collects": int(st.get("bookmarks") or st.get("likes") or 0),
                        "url": t.get("url") or "",
                        "thumb": _x_thumb_extract(t),
                        "date": dt_str,
                    })
            elif src == "xhs":
                for n in _extract_rows(out):
                    nid = n.get("noteId") or n.get("id")
                    if not nid:
                        continue
                    platforms_raw["xhs"].append({
                        "title": str(n.get("title") or n.get("description") or "")[:80],
                        "ch": n.get("authorNickname") or n.get("author_name") or "",
                        "likes": int(n.get("likeCount") or n.get("like_count") or 0),
                        "collects": int(n.get("collectCount") or n.get("collect_count") or 0),
                        "comments": int(n.get("commentCount") or n.get("comment_count") or 0),
                        "url": n.get("url") or f"https://www.xiaohongshu.com/explore/{nid}",
                        "thumb": n.get("image") or n.get("image_url") or "",
                        "q": job.get("q", ""),
                    })
            elif src == "dy":
                for b in (_find_key(out, "business_data") or []):
                    v = (b.get("data") or {}).get("aweme_info") or b.get("aweme_info")
                    if not v or not v.get("aweme_id"):
                        continue
                    st = v.get("statistics") or {}
                    desc = str(v.get("desc") or "").split("\n")[0].strip()
                    clean_t = re.sub(r"#\S+", "", desc).strip() or desc
                    platforms_raw["dy"].append({
                        "title": clean_t[:80],
                        "ch": (v.get("author") or {}).get("nickname") or "",
                        "likes": int(st.get("digg_count") or 0),
                        "collects": int(st.get("collect_count") or 0),
                        "comments": int(st.get("comment_count") or 0),
                        "shares": int(st.get("share_count") or 0),
                        "dur": round(v["duration"] / 1000) if v.get("duration") else None,
                        "url": f"https://www.douyin.com/video/{v['aweme_id']}",
                        "thumb": ((v.get("video") or {}).get("cover") or {}).get("url_list", [""])[0],
                        "q": job.get("q", ""),
                    })

        async def run_job(job: dict[str, Any]) -> None:
            out = await exec_call(job["label"], job["provider"], job["endpoint"], job["input"], job["paid"])
            if not out and job["src"] == "ch":
                h = ch.lstrip("@")
                out2 = await exec_call(f"频道 {h}（改用搜索）", "sft", "/free/youtube/search", {"body": {"query": h, "limit": 10}}, False)
                if out2:
                    filtered = [v for v in _extract_rows(out2) if _handle_of(v).lower().replace(" ", "") == h.lower()]
                    normalize(job, {"videos": filtered})
                return
            normalize(job, out)

        await asyncio.gather(*(run_job(j) for j in jobs))

        for k in ("yt", "tt", "ch", "x", "xhs", "dy"):
            platforms_raw[k] = sorted(
                _dedupe_by_url(platforms_raw[k]),
                key=lambda x: int(x.get("views") or x.get("likes") or 0),
                reverse=True,
            )
        platforms_raw["rd"] = sorted(
            _dedupe_by_url(platforms_raw["rd"]),
            key=lambda x: int(x.get("likes") or 0),
            reverse=True,
        )

        # Deep read TikTok opening transcripts + YouTube top comments
        if deep:
            deep_tasks = []
            for v in platforms_raw["tt"][:3]:
                if v.get("url"):
                    async def _tt_tr(item=v):
                        o = await exec_call(f"TikTok 字幕：{item['title'][:18]}", "sft", "/free/tiktok/transcript", {"body": {"video": item["url"]}}, False)
                        item["open"] = _text_of(o)[:240]
                    deep_tasks.append(_tt_tr())

            yt_src = platforms_raw["ch"] if platforms_raw["ch"] else platforms_raw["yt"]
            for v in yt_src[:3]:
                if v.get("url"):
                    async def _yt_cm(item=v):
                        o = await exec_call(f"YouTube 热评：{item['title'][:18]}", "sft", "/free/youtube/comments", {"body": {"video": item["url"], "limit": 20}}, False)
                        cmts = sorted(_extract_rows(o), key=lambda c: int(c.get("likes") or 0), reverse=True)
                        for c in cmts[:6]:
                            platforms_raw["cm"].append({
                                "title": re.sub(r"\s+", " ", str(c.get("text") or ""))[:200],
                                "likes": int(c.get("likes") or 0),
                                "from": item["title"],
                            })
                    deep_tasks.append(_yt_cm())
            if deep_tasks:
                await asyncio.gather(*deep_tasks)
                platforms_raw["cm"].sort(key=lambda x: int(x.get("likes") or 0), reverse=True)

    topics = _heuristic_distill_topics(platforms_raw, cfg)
    total_cost = round(sum(float(r.get("cost") or 0.0) for r in runs), 5)
    failed_cnt = sum(1 for r in runs if not r.get("ok"))
    total_items = sum(len(v) for k, v in platforms_raw.items() if k != "cm")

    return {
        "version_label": _version_badge(),
        "is_sample": False,
        "platform_cards": _build_platform_cards(platforms_raw),
        "topics": topics,
        "platforms_raw": platforms_raw,
        "runs": runs,
        "stats": {
            "total_calls": len(runs),
            "failed_calls": failed_cnt,
            "total_items": total_items,
            "total_cost_usd": total_cost,
        },
        "distill_mode": "collected_heuristic",
        "plan_estimate": estimate_plan_cost(cfg),
    }


def _parse_json_array(text: str) -> list[dict[str, Any]]:
    s = text.strip()
    start = s.find("[")
    end = s.rfind("]")
    if start != -1 and end != -1 and end > start:
        try:
            arr = json.loads(s[start : end + 1])
            if isinstance(arr, list):
                return [x for x in arr if isinstance(x, dict)]
        except Exception:
            pass
    return []


async def distill_topics_from_snapshot(
    snapshot: dict[str, Any],
    cfg: dict[str, Any],
    use_monid_gemini: bool = False,
    focus_note: str = "",
) -> dict[str, Any]:
    """Distill 8-10 evidence-based topics using ClipPulse AI, Monid Gemini, or local heuristic."""
    platforms_raw = snapshot.get("platforms_raw") or {}
    digest = _build_digest_for_llm(platforms_raw, cfg)
    pos_str = "、".join(cfg.get("positioning_tags") or ["AI 工具实测"])
    quota_str = (
        f"小号 {cfg.get('quota_short_posts', 6)} 帖 / "
        f"大号长文 {cfg.get('quota_long_articles', 1)} 篇 / "
        f"视频 {cfg.get('quota_videos', 1)} 条"
    )
    prompt = (
        f"你是顶级自媒体爆款选题策划。我的定位是：{pos_str}。这次产出计划：{quota_str}。"
        f"{('补充要求：' + focus_note) if focus_note else ''}\n"
        "下面是刚从多个平台采集到的真实数据。请帮我蒸馏出 8 到 10 个能直接做的爆款选题，按热度从高到低排序。\n"
        "严格输出 JSON 数组，不要其他任何文字，每项格式如下：\n"
        '[{"title":"中文具体口语化标题","category":"赛道分类","signal_label":"多平台爆贴/收藏+爆贴双命中/高收藏加权",'
        '"trend_status":"rising或steady","heat_score":1500,"suitable_video":true,"sponsor_friendly":true,'
        '"why_worth":"35-60字依据，必须包含平台名和真实数据，禁止编造",'
        '"angles":[{"type":"实测","content":"..."},{"type":"对比","content":"..."},{"type":"教程","content":"..."}],'
        '"opening_example":"「一句抓人眼球的开头示例」",'
        '"audience_questions":[{"question":"观众追问","count":25}]}]\n\n'
        f"{digest}"
    )

    ai_cfg = get_ai_settings()
    raw_llm_items: list[dict[str, Any]] = []
    mode_used = "heuristic"

    # 1. Try ClipPulse OpenAI-compatible AI first (unless Monid Gemini explicitly requested)
    if not use_monid_gemini and ai_cfg.get("enabled") and ai_cfg.get("api_key"):
        try:
            base_url = str(ai_cfg.get("base_url") or "https://api.openai.com/v1").rstrip("/")
            async with httpx.AsyncClient(timeout=45.0) as client:
                resp = await client.post(
                    f"{base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {ai_cfg['api_key']}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": ai_cfg.get("model") or "gpt-4o-mini",
                        "temperature": 0.4,
                        "messages": [
                            {"role": "system", "content": "你只输出合法 JSON 数组，不输出 Markdown 代码块以外的多余说明。"},
                            {"role": "user", "content": prompt},
                        ],
                    },
                )
                if resp.status_code < 400:
                    data = resp.json()
                    txt = data["choices"][0]["message"]["content"]
                    raw_llm_items = _parse_json_array(txt)
                    if raw_llm_items:
                        mode_used = "llm"
        except Exception:
            raw_llm_items = []

    # 2. Try Monid Gemini if requested or as fallback when Monid Key exists
    monid_key = str(cfg.get("monid_api_key") or "").strip()
    if not raw_llm_items and monid_key and (use_monid_gemini or not ai_cfg.get("enabled")):
        async with httpx.AsyncClient() as client:
            r1 = await _run_monid_call(client, monid_key, "mrscraper", "/gemini/ask", {"body": {"query": prompt}}, max_wait=40.0)
            ans = r1.get("output")
            txt = ans if isinstance(ans, str) else json.dumps(ans, ensure_ascii=False) if ans else ""
            raw_llm_items = _parse_json_array(txt)
            if not raw_llm_items:
                r2 = await _run_monid_call(client, monid_key, "cloro", "/gemini/ask", {"body": {"prompt": prompt, "country": "US"}}, max_wait=40.0)
                ans2 = r2.get("output")
                txt2 = ans2 if isinstance(ans2, str) else json.dumps(ans2, ensure_ascii=False) if ans2 else ""
                raw_llm_items = _parse_json_array(txt2)
            if raw_llm_items:
                mode_used = "monid_gemini"

    if raw_llm_items:
        existing_topics = snapshot.get("topics") or []
        max_heat = max((int(it.get("heat_score") or 800) for it in raw_llm_items), default=1000) or 1000
        built: list[dict[str, Any]] = []
        for idx, it in enumerate(raw_llm_items[:10], start=1):
            base_ref = existing_topics[idx - 1] if idx - 1 < len(existing_topics) else {}
            heat = int(it.get("heat_score") or max(400, 2600 - idx * 210))
            trend_st = "rising" if str(it.get("trend_status")) == "rising" else "steady"
            sig = str(it.get("signal_label") or "多平台爆贴")
            built.append({
                "id": f"topic-distilled-{idx}-{int(time.time())}",
                "rank": idx,
                "rank_delta": base_ref.get("rank_delta", "新" if idx <= 3 else "↑1"),
                "title": str(it.get("title") or f"爆款选题 #{idx}"),
                "signal_label": sig,
                "signal_tone": "hot" if "双命中" in sig else ("amber" if "收藏" in sig else "blue"),
                "trend_status": trend_st,
                "trend_label": "▲ 还在涨" if trend_st == "rising" else "— 已稳住",
                "category": str(it.get("category") or (cfg.get("positioning_tags") or ["AI 工具实测"])[0]),
                "views": int(base_ref.get("views") or heat * 800),
                "collects": int(base_ref.get("collects") or heat * 5),
                "creators_count": int(base_ref.get("creators_count") or max(2, 16 - idx)),
                "posts_count": int(base_ref.get("posts_count") or max(4, 30 - idx * 2)),
                "heat_score": heat,
                "heat_ratio": max(15, min(100, int(round(heat / max_heat * 100)))),
                "platforms": base_ref.get("platforms") or ["x", "yt", "tt"],
                "suitable_video": bool(it.get("suitable_video", True)),
                "sponsor_friendly": bool(it.get("sponsor_friendly", idx <= 5)),
                "done": False,
                "why_worth": str(it.get("why_worth") or ""),
                "representative_posts": base_ref.get("representative_posts") or [],
                "angles": it.get("angles") or [{"type": "实测", "content": "结合一手测试数据拆解亮点与坑点"}],
                "opening_example": str(it.get("opening_example") or ""),
                "audience_questions": it.get("audience_questions") or [],
            })
        snapshot["topics"] = built
        snapshot["distill_mode"] = mode_used
    else:
        # Refresh locally from raw data if non-sample, otherwise keep sample topics refreshed
        if not snapshot.get("is_sample") and any(platforms_raw.get(k) for k in ("yt", "tt", "x", "rd", "xhs", "dy")):
            snapshot["topics"] = _heuristic_distill_topics(platforms_raw, cfg)
        snapshot["distill_mode"] = "heuristic"

    snapshot["version_label"] = _version_badge()
    snapshot["plan_estimate"] = estimate_plan_cost(cfg)
    return snapshot


async def generate_topic_draft(
    topic: dict[str, Any],
    draft_type: str,
    cfg: dict[str, Any],
) -> dict[str, Any]:
    """Generate a tailored content draft for one of the 4 quick-action buttons."""
    type_labels = {
        "short_post": "小号短帖（X / 小红书速发）",
        "long_article": "大号深度长文（公众号 / X 长文）",
        "video_script": "短视频口播与分镜脚本（抖音 / 小红书 / YouTube Shorts）",
        "sponsored": "商单借势软广方案（品牌自然植入）",
    }
    label = type_labels.get(draft_type, "内容草稿")
    pos_str = "、".join(cfg.get("positioning_tags") or ["AI 工具实测"])
    angles_txt = "\n".join(f"- {a.get('type')}: {a.get('content')}" for a in topic.get("angles") or [])
    qs_txt = "\n".join(f"- {q.get('question')} ({q.get('count', 0)}人问)" for q in topic.get("audience_questions") or [])

    ai_cfg = get_ai_settings()
    if ai_cfg.get("enabled") and ai_cfg.get("api_key"):
        try:
            base_url = str(ai_cfg.get("base_url") or "https://api.openai.com/v1").rstrip("/")
            user_prompt = (
                f"请基于以下爆款选题数据，直接写一份可直接发布的【{label}】。\n"
                f"我的定位：{pos_str}\n"
                f"选题标题：{topic.get('title')}\n"
                f"为什么值得做：{topic.get('why_worth')}\n"
                f"推荐角度：\n{angles_txt}\n"
                f"开头示例：{topic.get('opening_example')}\n"
                f"评论区追问：\n{qs_txt}\n\n"
                "要求：口语化、有干货、开头前 3 秒/前两行有强钩子，结尾带互动引导，使用清晰 Markdown 排版。"
            )
            async with httpx.AsyncClient(timeout=45.0) as client:
                resp = await client.post(
                    f"{base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {ai_cfg['api_key']}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": ai_cfg.get("model") or "gpt-4o-mini",
                        "temperature": 0.65,
                        "messages": [
                            {"role": "system", "content": "你是资深爆款内容创作者，擅长把热点数据转化为高完播、高收藏的爆款作品。"},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                )
                if resp.status_code < 400:
                    txt = resp.json()["choices"][0]["message"]["content"]
                    return {
                        "mode": "llm",
                        "draft_type": draft_type,
                        "draft_label": label,
                        "title": topic.get("title", ""),
                        "content": txt,
                        "created_at": utc_now_iso(),
                    }
        except Exception:
            pass

    # Local structured draft fallback
    opening = topic.get("opening_example") or f"「{topic.get('title')}，我实测完直接惊了。」"
    first_angle = (topic.get("angles") or [{}])[0].get("content", "实测核心表现与对比")
    first_q = (topic.get("audience_questions") or [{}])[0].get("question", "普通设备能不能直接上手？")

    if draft_type == "short_post":
        content = (
            f"### 标题备选\n"
            f"1. {topic.get('title')}｜实测结果太意外了\n"
            f"2. {opening.strip('「」')}\n\n"
            f"### 正文草稿\n"
            f"{opening.strip('「」')}\n\n"
            f"今天全网都在刷这个话题（累计阅读 {_fmt_cn(topic.get('views'))}，收藏 {_fmt_cn(topic.get('collects'))}），我第一时间跑了一轮实测：\n"
            f"1️⃣ **核心亮点**：{first_angle}\n"
            f"2️⃣ **大家最关心的「{first_q}」**：实测下来完全有解，关键在于参数与流程搭配。\n"
            f"3️⃣ **适合谁用**：特别适合关注「{pos_str}」的同学直接抄作业。\n\n"
            f"👉 想要我整理好的实测参数表/命令清单，评论区扣「1」我直接发你！"
        )
    elif draft_type == "long_article":
        content = (
            f"# {topic.get('title')}：为什么全网都在跟进？完整实测与避坑指南\n\n"
            f"> {opening.strip('「」')}\n\n"
            f"## 一、为什么这个选题值得立刻关注？\n"
            f"{topic.get('why_worth')}\n\n"
            f"## 二、核心拆解与多维实测\n"
            f"{angles_txt or '- 一手实测核心效果与横向对比'}\n\n"
            f"## 三、评论区高频追问逐一解答\n"
            f"{qs_txt or '- 针对上手门槛与性价比的实测回答'}\n\n"
            f"## 四、总结与行动建议\n"
            f"结合「{pos_str}」方向，建议今天先用最小闭环跑通第一版 Demo，再根据评论区反馈迭代第二篇深挖。"
        )
    elif draft_type == "video_script":
        content = (
            f"### 🎬 短视频分镜脚本（建议时长 45~60 秒 · 9:16 竖屏）\n\n"
            f"- **0-3s｜黄金 Hook（大字花字 + 结果画面）**\n"
            f"  口播：{opening.strip('「」')}\n"
            f"- **3-15s｜热度佐证 + 痛点拉满**\n"
            f"  口播：最近外网和圈内全在刷「{topic.get('title')}」，阅读已经破 {_fmt_cn(topic.get('views'))}，但大家都在问：{first_q}\n"
            f"- **15-40s｜核心实测演示（录屏快切 1.15x + 关键数据标黄）**\n"
            f"  要点：{first_angle}\n"
            f"- **40-55s｜避坑总结 + CTA 引导**\n"
            f"  口播：我已经把完整操作步骤和踩坑清单打包好了，点个收藏防止划走，评论区告诉我你想看哪一项深度对比！\n\n"
            f"💡 **提示**：点击下方「发送到剪辑工坊」，可直接带入标题与热点上下文进行自动剪辑！"
        )
    else:
        content = (
            f"### 💼 商单借势植入方案：{topic.get('title')}\n\n"
            f"- **借势逻辑**：借助当前热度分 `{topic.get('heat_score')}` 的高关注话题做免费流量入口，在前 30% 内容提供纯干货实测，中段自然切入效率工具/硬件/云算力产品。\n"
            f"- **黄金切入点**：当讲解到观众追问「{first_q}」时，顺势引出合作品牌如何一键解决该痛点。\n"
            f"- **开场钩子**：{opening}\n"
            f"- **转化口令**：在评论区置顶「同款实测环境 / 专属福利入口」，兼顾自然完播率与商单点击率。"
        )

    return {
        "mode": "heuristic",
        "draft_type": draft_type,
        "draft_label": label,
        "title": topic.get("title", ""),
        "content": content,
        "created_at": utc_now_iso(),
    }
