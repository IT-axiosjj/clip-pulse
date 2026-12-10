# ClipPulse — 抖音 & 小红书视频分析与自动剪辑聚合平台

ClipPulse 是一个面向短视频创作者、运营与内容团队的 **爆款聚合 → 智能拆解 → 自动剪辑** 一体化工作台。

## 核心能力

1. **双平台素材聚合中心（Aggregation Hub）**
   - 统一聚合抖音（Douyin）与小红书（Xiaohongshu）视频素材。
   - 支持本地视频上传、分享链接/口令元数据解析录入、内置爆款示例库（含真实可播放/可剪辑演示视频）。
   - 支持按平台、赛道、爆款指数、互动率筛选与横向对比。

2. **智能视频拆解分析（Video Intelligence）**
   - **真实音视频特征分析**：基于 FFmpeg/FFprobe 提取分辨率、帧率、时长、静音区间、画面切换点与节奏密度。
   - **爆款结构拆解**：自动划分「黄金前 3 秒 Hook → 痛点铺垫 → 核心卖点/干货 → 情绪高潮 → CTA 引导」分镜时间轴。
   - **双模式 AI 引擎**：支持配置 OpenAI 兼容接口（含 Gemini OpenAI 兼容端点）生成深度脚本文案与二创建议；未配置 API Key 时自动启用本地启发式分析引擎兜底。

3. **自动化剪辑工坊（Auto-Editing Studio）**
   - 一键套用预设或从爆款沉淀的 **剪辑配方（Recipe）**。
   - 真实 FFmpeg 剪辑管线：片段裁剪与重组、高光片段提取、静音自动跳过、倍速节奏调整、画幅自适应转换（抖音 `9:16` / 小红书 `3:4` / 横屏 `16:9`）、可视化时间轴微调与 MP4 成片导出。

## 目录结构

```text
clip-pulse/
├── docs/
│   ├── PRODUCT_DESIGN.md     # 完整产品方案与架构设计
│   └── AUTO_EDIT_RESEARCH.md # 短视频自动剪辑调研与升级方案
├── desktop/                  # Windows Electron 桌面端壳（自动守护本地后端 + 原生目录能力）
│   ├── main.cjs
│   ├── preload.cjs
│   └── package.json
├── backend/                  # Python FastAPI + SQLite + FFmpeg 后端
│   ├── app/
│   ├── requirements.txt
│   └── run-backend.ps1
├── frontend/                 # React + TypeScript + Vite + Tailwind CSS 前端
│   ├── src/
│   └── run-frontend.ps1
├── start-desktop.ps1         # 一键启动 Windows 桌面端
├── start-pc-web.ps1          # 一键启动 PC 网页端（单服务一体访问）
└── README.md
```

## 快速启动（支持桌面端与 PC 网页端双模式）

### 方式一：一键启动 Windows 桌面端（推荐）

自动拉起并守护本地 FastAPI + FFmpeg 后端，打开独立桌面窗口，支持一键定位成片导出目录：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\clip-pulse\start-desktop.ps1
```

如需打包便携版 Windows `.exe`：
```powershell
cd .\clip-pulse\desktop
npm run dist
```

### 方式二：一键启动 PC 网页端（支持局域网团队共享）

单服务直接托管前端页面与 API，自动在浏览器打开 `http://127.0.0.1:8095`：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\clip-pulse\start-pc-web.ps1
```

### 方式三：前后端分离开发模式（热更新）

```powershell
# 终端 1：后端（8095）
powershell -NoProfile -ExecutionPolicy Bypass -File .\clip-pulse\backend\run-backend.ps1

# 终端 2：前端（5175）
powershell -NoProfile -ExecutionPolicy Bypass -File .\clip-pulse\frontend\run-frontend.ps1
```
