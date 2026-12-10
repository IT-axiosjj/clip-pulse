import { useState } from "react";
import { Plus, Trash2, Wand2 } from "lucide-react";
import { api } from "../api";
import type { AspectRatioType, PlatformType, RecipeItem } from "../types";

interface RecipesViewProps {
  recipes: RecipeItem[];
  onRecipeCreated: (recipe: RecipeItem) => void;
  onRecipeDeleted: (id: string) => void;
  onUseRecipe: (recipe: RecipeItem) => void;
}

export function RecipesView({
  recipes,
  onRecipeCreated,
  onRecipeDeleted,
  onUseRecipe,
}: RecipesViewProps) {
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState<PlatformType>("douyin");
  const [description, setDescription] = useState("");
  const [aspectRatio, setAspectRatio] = useState<AspectRatioType>("9:16");
  const [speed, setSpeed] = useState(1.15);
  const [removeSilence, setRemoveSilence] = useState(true);
  const [hookSeconds, setHookSeconds] = useState(3.0);
  const [maxDuration, setMaxDuration] = useState(18.0);
  const [tags, setTags] = useState("爆款复用, 自动剪辑");
  const [saving, setSaving] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const created = await api.createRecipe({
        name: name.trim(),
        platform,
        description: description.trim() || "自定义爆款剪辑节奏配方",
        aspect_ratio: aspectRatio,
        speed,
        remove_silence: removeSilence,
        hook_seconds: hookSeconds,
        max_duration: maxDuration,
        tags: tags
          .replace("，", ",")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      });
      onRecipeCreated(created);
      setName("");
      setDescription("");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-8">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {recipes.map((r) => (
            <div
              key={r.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/70 p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        r.platform === "douyin"
                          ? "bg-cyan-500/15 text-cyan-300"
                          : "bg-rose-500/15 text-rose-300"
                      }`}
                    >
                      {r.platform === "douyin" ? "抖音适用" : "小红书适用"}
                    </span>
                    {r.is_builtin && (
                      <span className="ml-2 rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
                        内置模板
                      </span>
                    )}
                    <h4 className="mt-2 text-base font-semibold text-white">{r.name}</h4>
                  </div>
                  {!r.is_builtin && (
                    <button
                      onClick={async () => {
                        await api.deleteRecipe(r.id);
                        onRecipeDeleted(r.id);
                      }}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">{r.description}</p>
                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-950/70 p-2.5 text-center text-xs">
                  <div>
                    <div className="text-slate-500">画幅</div>
                    <div className="font-semibold text-slate-200">{r.aspect_ratio}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">倍速</div>
                    <div className="font-semibold text-indigo-300">{r.speed}x</div>
                  </div>
                  <div>
                    <div className="text-slate-500">去静音</div>
                    <div className="font-semibold text-emerald-300">{r.remove_silence ? "开启" : "关闭"}</div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {r.tags.map((t) => (
                    <span key={t} className="rounded-md bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-300">
                      #{t}
                    </span>
                  ))}
                </div>
              </div>

              <button
                onClick={() => onUseRecipe(r)}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600/20 py-2 text-xs font-medium text-indigo-300 transition hover:bg-indigo-600 hover:text-white"
              >
                <Wand2 className="h-3.5 w-3.5" />
                立即套用到自动剪辑台
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Create custom recipe */}
      <form
        onSubmit={handleCreate}
        className="h-fit space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-4"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Plus className="h-4 w-4 text-indigo-400" />
          沉淀新的剪辑配方
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">配方名称</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如：口播干货 1.2x 快切模板"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs text-slate-400">适用平台</label>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as PlatformType)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="douyin">抖音</option>
              <option value="xiaohongshu">小红书</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">目标画幅</label>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as AspectRatioType)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="9:16">9:16</option>
              <option value="3:4">3:4</option>
              <option value="16:9">16:9</option>
              <option value="original">原比例</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="mb-1 block text-xs text-slate-400">倍速</label>
            <input
              type="number"
              step="0.05"
              min="0.5"
              max="2.0"
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Hook(秒)</label>
            <input
              type="number"
              step="0.5"
              value={hookSeconds}
              onChange={(e) => setHookSeconds(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">上限(秒)</label>
            <input
              type="number"
              value={maxDuration}
              onChange={(e) => setMaxDuration(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">配方说明</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="描述适用赛道与节奏特点"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">标签（逗号分隔）</label>
          <input
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={removeSilence}
            onChange={(e) => setRemoveSilence(e.target.checked)}
            className="accent-indigo-500"
          />
          默认开启自动切除静音停顿
        </label>

        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
        >
          保存为可复用配方
        </button>
      </form>
    </div>
  );
}
