import { useState } from "react";
import { Link2, Upload, X, Loader2 } from "lucide-react";
import { api } from "../api";
import type { PlatformType, VideoItem } from "../types";

interface ImportModalProps {
  initialTab: "upload" | "link";
  onClose: () => void;
  onSuccess: (video: VideoItem) => void;
}

export function ImportModal({ initialTab, onClose, onSuccess }: ImportModalProps) {
  const [tab, setTab] = useState<"upload" | "link">(initialTab);
  const [platform, setPlatform] = useState<PlatformType>("douyin");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [category, setCategory] = useState("干货种草");
  const [tags, setTags] = useState("");
  const [likes, setLikes] = useState("12000");
  const [collects, setCollects] = useState("4500");
  const [shares, setShares] = useState("1800");
  const [file, setFile] = useState<File | null>(null);
  const [shareText, setShareText] = useState("");
  const [downloadVideo, setDownloadVideo] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (tab === "upload") {
        if (!file) {
          setError("请选择一个本地视频文件（MP4 / MOV / WebM）");
          setLoading(false);
          return;
        }
        const fd = new FormData();
        fd.append("file", file);
        fd.append("platform", platform);
        fd.append("title", title);
        fd.append("author", author || "本地创作者");
        fd.append("category", category);
        fd.append("tags", tags);
        fd.append("likes", String(Number(likes) || 0));
        fd.append("collects", String(Number(collects) || 0));
        fd.append("shares", String(Number(shares) || 0));
        const created = await api.uploadVideo(fd);
        onSuccess(created);
      } else {
        if (!shareText.trim()) {
          setError("请粘贴抖音或小红书的分享链接/口令文本");
          setLoading(false);
          return;
        }
        const created = await api.importLink({
          share_text: shareText.trim(),
          platform,
          title: title.trim() || undefined,
          author: author.trim() || undefined,
          category,
          likes: Number(likes) || 0,
          collects: Number(collects) || 0,
          shares: Number(shares) || 0,
          download_video: downloadVideo,
        });
        onSuccess(created);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "导入失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <h3 className="text-lg font-semibold text-white">导入视频素材</h3>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-slate-800 px-6 pt-4">
          <button
            type="button"
            onClick={() => setTab("upload")}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              tab === "upload"
                ? "border-indigo-500 text-indigo-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Upload className="h-4 w-4" />
            上传本地视频（支持自动剪辑）
          </button>
          <button
            type="button"
            onClick={() => setTab("link")}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              tab === "link"
                ? "border-indigo-500 text-indigo-400"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Link2 className="h-4 w-4" />
            粘贴抖音/小红书分享口令
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">目标平台</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPlatform("douyin")}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    platform === "douyin"
                      ? "border-cyan-500/60 bg-cyan-500/15 text-cyan-300"
                      : "border-slate-700 bg-slate-800/60 text-slate-400"
                  }`}
                >
                  抖音 Douyin
                </button>
                <button
                  type="button"
                  onClick={() => setPlatform("xiaohongshu")}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    platform === "xiaohongshu"
                      ? "border-rose-500/60 bg-rose-500/15 text-rose-300"
                      : "border-slate-700 bg-slate-800/60 text-slate-400"
                  }`}
                >
                  小红书 XHS
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">内容赛道</label>
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                placeholder="如：数码好物 / 美食 / AI工具"
              />
            </div>
          </div>

          {tab === "upload" ? (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">选择视频文件</label>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-950/60 px-4 py-6 text-center transition hover:border-indigo-500/70">
                <Upload className="mb-2 h-6 w-6 text-indigo-400" />
                <span className="text-sm text-slate-200">
                  {file ? file.name : "点击选择 MP4 / MOV / WebM 视频文件"}
                </span>
                <span className="mt-1 text-xs text-slate-500">
                  上传后自动通过 FFmpeg 探测分辨率、时长并提取封面帧
                </span>
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          ) : (
            <div className="space-y-2.5">
              <label className="mb-1.5 block text-xs font-medium text-slate-400">
                粘贴视频链接 / 分享口令（支持 YouTube / TikTok / X / 抖音 / 小红书）
              </label>
              <textarea
                rows={3}
                value={shareText}
                onChange={(e) => {
                  const val = e.target.value;
                  setShareText(val);
                  if (val.includes("xhslink") || val.includes("小红书")) setPlatform("xiaohongshu");
                  else if (val.includes("douyin") || val.includes("抖音")) setPlatform("douyin");
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                placeholder="例如：https://www.youtube.com/watch?v=... 或 抖音/小红书分享口令"
              />
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={downloadVideo}
                  onChange={(e) => setDownloadVideo(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-indigo-500"
                />
                <span>同时拉取原视频 MP4 到本地素材库（支持直接播放、拆解与剪辑）</span>
              </label>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">
                视频标题（留空自动提取）
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                placeholder="可选"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">作者 / 账号名</label>
              <input
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                placeholder="如：阿泽极简数码"
              />
            </div>
          </div>

          {tab === "upload" && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-400">
                话题标签（逗号分隔）
              </label>
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                placeholder="例如：爆款口播, 干货拆解, 效率提升"
              />
            </div>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs text-slate-400">点赞数</label>
              <input
                type="number"
                value={likes}
                onChange={(e) => setLikes(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">收藏数</label>
              <input
                type="number"
                value={collects}
                onChange={(e) => setCollects(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">转发数</label>
              <input
                type="number"
                value={shares}
                onChange={(e) => setShares(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {tab === "upload" ? "上传并入库" : "解析并入库"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
