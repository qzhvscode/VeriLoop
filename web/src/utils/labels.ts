/**
 * 面向用户的可读标签：模型和运行没有名称字段，用导入/开始时间与概况代替 UUID 前缀。
 * 完整 ID 仍放在 title 或详情中，便于核对。
 */

/** ISO 时间转为本地 “MM-DD HH:mm”；无法解析时原样返回 */
export function shortTime(iso: string | null | undefined): string {
  if (!iso) return "时间未知";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}`;
}

export function modelLabel(model: {
  id: string;
  imported_at: string | null;
  requirement_count: number;
  latest_baseline_id: string | null;
}): string {
  const baseline = model.latest_baseline_id ? `最新 ${model.latest_baseline_id}` : "未封版";
  return `${shortTime(model.imported_at)} 导入 · ${model.requirement_count} 条需求 · ${baseline}`;
}

export function runLabel(run: { id: string; started_at: string; executor?: string }): string {
  const executor = run.executor === "script" ? " · 脚本" : "";
  return `运行 ${shortTime(run.started_at)}${executor}（#${run.id.slice(0, 4)}）`;
}
