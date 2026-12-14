/** 斜纹进度条。样式来自 Uiverse.io by Bodyhc（MIT），定义在 index.css 的 .lab-loader。 */
export function Loader({ label = "正在读取" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-3 text-sm text-muted">
      <span className="lab-loader" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
