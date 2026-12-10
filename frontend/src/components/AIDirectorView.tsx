import { useState } from "react";
import {
  Sparkles,
  Upload,
  Film,
  Trash2,
  Loader2,
  Download,
  FolderOpen,
  CheckCircle2,
  Wand2,
  Music,
  Clock,
  Layers,
} from "lucide-react";
import { api } from "../api";
import type { AIDirectorPlan, EditJobItem } from "../types";

interface AIDirectorViewProps {
  jobs: EditJobItem[];
  onJobCreated: (job: EditJobItem) => void;
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / 1024).toFixed(0)} KB`;
}

const PROMPT_PRESETS = [
  {
    label: "抖音 15s 爆款快切",
    prompt: "帮我剪成一条 15 秒抖音强节奏快切爆款，自动挑最高能画面放前 3 秒，配霓虹吸睛标题和轻快音乐",
  },
  {
    label: "小红书 3:4 氛围种草",
    prompt: "帮我剪成 18 秒小红书 3:4 舒缓氛围种草合集，柔和叠化转场，杂志风标题卡片和轻音乐铺底",
  },
  {
    label: "10s 纯音乐卡点切片",
    prompt: "帮我剪成 10 秒纯音乐卡点高能引流切片，静音原声，闪白转场快节奏",
  },
  {
    label: "横屏 16:9 数码评测",
    prompt: "帮我剪成 20 秒数码科技干货横屏 16:9 评测混剪，左滑切镜，黑金极简标题与科技脉冲配乐",
  },
];

export function AIDirectorView({ jobs, onJobCreated }: AIDirectorViewProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [bgmFile, setBgmFile] = useState<File | null>(null);
  const [prompt, setPrompt] = useState(PROMPT_PRESETS[0].prompt);
  const [dragOver, setDragOver] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [plan, setPlan] = useState<AIDirectorPlan | null>(null);
  const [resultJob, setResultJob] = useState<EditJobItem | null>(
    jobs.find((j) => j.video_id.startsWith("ai-") && j.status === "completed") || null
  );

  function addFiles(incoming: FileList | File[] | null) {
    if (!incoming) return;
    const valid = Array.from(incoming).filter(
      (f) => f.type.startsWith("video/") || /\.(mp4|mov|webm|mkv|avi)$/i.test(f.name)
    );
    if (valid.length === 0) return;
    setFiles((prev) => [...prev, ...valid]);
    setError("");
  }

  async function handleGenerate() {
    if (files.length === 0) {
      setError("请先拖入或选择至少 1 个本地视频片段");
      return;
    }
    setRunning(true);
    setError("");
    try {
      const fd = new FormData();
      for (const f of files) fd.append("files", f);
      if (bgmFile) fd.append("bgm_file", bgmFile);
      fd.append("prompt", prompt.trim() || PROMPT_PRESETS[0].prompt);

      const res = await api.runAIDirectorEdit(fd);
      setPlan(res.plan);
      setResultJob(res.job);
      onJobCreated(res.job);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI 智能剪辑失败");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left Column (7/12): Prompt Composer + Media Drop + AI Decision Sheet */}
      <div className="space-y-5 xl:col-span-7">
        {/* Composer Card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-md shadow-indigo-500/20">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">AI 智能剪辑</h2>
                <p className="text-xs text-slate-400">
                  输入剪辑需求并上传素材，AI 自动挑高光、排顺序、配转场音乐并成片
                </p>
              </div>
            </div>
            <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-[11px] font-medium text-indigo-300">
              大模型 / 本地高光双引擎
            </span>
          </div>

          <div className="mt-4 space-y-3">
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="描述你想要的成片风格、时长、节奏和配乐..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm leading-relaxed text-white focus:border-indigo-500 focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-2">
              {PROMPT_PRESETS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setPrompt(item.prompt)}
                  className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs font-medium text-slate-300 transition hover:border-indigo-500 hover:text-indigo-300"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Drag & Drop Clip Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              addFiles(e.dataTransfer.files);
            }}
            className={`mt-5 rounded-xl border-2 border-dashed p-5 transition ${
              dragOver
                ? "border-indigo-400 bg-indigo-500/10"
                : "border-slate-700 bg-slate-950/60 hover:border-indigo-500/60"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Upload className="h-5 w-5 text-indigo-400" />
                <div>
                  <div className="text-sm font-semibold text-white">
                    拖入原始视频片段（已选 {files.length} 个）
                  </div>
                  <div className="text-xs text-slate-400">支持 MP4 / MOV / WebM，建议 2~6 段</div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-cyan-500/50">
                  <Music className="h-3.5 w-3.5 text-cyan-400" />
                  {bgmFile ? bgmFile.name.slice(0, 12) : "指定本地 BGM"}
                  <input
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a"
                    className="hidden"
                    onChange={(e) => setBgmFile(e.target.files?.[0] || null)}
                  />
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500">
                  <Upload className="h-3.5 w-3.5" />
                  选择片段
                  <input
                    type="file"
                    accept="video/*"
                    multiple
                    className="hidden"
                    onChange={(e) => addFiles(e.target.files)}
                  />
                </label>
              </div>
            </div>

            {files.length > 0 && (
              <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {files.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-indigo-600 text-[11px] font-bold text-white">
                        {idx + 1}
                      </span>
                      <Film className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-white">{f.name}</div>
                        <div className="text-[10px] text-slate-400">{formatSize(f.size)}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded p-1 text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={running || files.length === 0}
            onClick={handleGenerate}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:brightness-110 disabled:opacity-50"
          >
            {running ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                正在分析高光、排镜并自动渲染成片...
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" />
                开始 AI 智能剪辑
              </>
            )}
          </button>
        </div>

        {/* AI Decision Sheet Card */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Layers className="h-4 w-4 text-indigo-400" />
              AI 剪辑方案与镜头排布
            </div>
            {plan && (
              <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-medium text-indigo-300">
                {plan.mode === "llm" ? "大模型决策" : "本地高光决策"}
              </span>
            )}
          </div>

          {!plan ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/60 py-10 text-center text-xs text-slate-400">
              点击「开始 AI 智能剪辑」后，这里会展示 AI 自动选定的镜头顺序、每段高光截取秒数与配乐策略。
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl bg-slate-950/70 p-3.5 text-xs leading-relaxed text-slate-300">
                <div className="mb-2 flex flex-wrap gap-2">
                  <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 font-medium text-cyan-300">
                    画幅 {plan.aspect_ratio}
                  </span>
                  <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 font-medium text-indigo-300">
                    倍速 {plan.speed}x
                  </span>
                  <span className="rounded-md bg-amber-500/15 px-2 py-0.5 font-medium text-amber-300">
                    转场 {plan.transition}
                  </span>
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-300">
                    配乐 {plan.bgm_preset}
                  </span>
                </div>
                <p>{plan.director_note}</p>
              </div>

              <div className="space-y-2">
                {plan.clip_plan.map((step, idx) => (
                  <div
                    key={`${step.clip_index}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-[11px] font-bold text-white">
                        镜头 {idx + 1}
                      </span>
                      <span className="font-semibold text-amber-400">{step.role}</span>
                      <span className="text-white">{step.filename}</span>
                    </div>
                    <span className="flex items-center gap-1 font-mono text-cyan-300">
                      <Clock className="h-3.5 w-3.5" />
                      {step.start.toFixed(1)}s → {step.end.toFixed(1)}s
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Column (5/12): Tall Sleek Result Stage */}
      <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 xl:col-span-5">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <span className="text-sm font-semibold text-white">AI 成片预览</span>
          <div className="flex items-center gap-2">
            {window.clipPulseDesktop?.isDesktop && resultJob?.output_url && (
              <button
                type="button"
                onClick={() => {
                  const fname = resultJob.output_url.split("/").pop() || "";
                  window.clipPulseDesktop?.revealExportFile(fname);
                }}
                className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:border-indigo-500/50"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                打开目录
              </button>
            )}
            {resultJob?.output_url && (
              <a
                href={resultJob.output_url}
                download={`${resultJob.title}.mp4`}
                className="flex items-center gap-1 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
              >
                <Download className="h-3.5 w-3.5" />
                下载 MP4
              </a>
            )}
          </div>
        </div>

        <div className="studio-canvas-dark flex flex-1 flex-col items-center justify-center p-5">
          {resultJob?.output_url ? (
            <video
              key={resultJob.id}
              src={resultJob.output_url}
              controls
              playsInline
              className="max-h-[540px] w-full rounded-xl bg-black object-contain"
            />
          ) : (
            <div className="py-24 text-center">
              <Sparkles className="mx-auto mb-3 h-10 w-10 text-indigo-400/70" />
              <div className="text-sm font-semibold text-white">等待生成 AI 成片</div>
              <p className="mt-1.5 max-w-xs text-xs text-slate-400">
                在左侧上传片段并点击「开始 AI 智能剪辑」，生成的成片会直接在此高清播放
              </p>
            </div>
          )}
        </div>

        {resultJob?.output_url && (
          <div className="flex items-center justify-between border-t border-slate-800 px-5 py-3 text-xs text-slate-400">
            <span className="flex items-center gap-1.5 truncate font-medium text-white">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              {resultJob.title}
            </span>
            <span className="shrink-0">
              {resultJob.aspect_ratio} · {resultJob.output_duration.toFixed(1)}s
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
