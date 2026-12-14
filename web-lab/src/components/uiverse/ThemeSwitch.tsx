/**
 * 深浅主题开关。结构来自 Uiverse.io by alexruix（MIT），颜色改为主题变量，
 * 补上可见文字标签；原生复选框保留为 sr-only，键盘与读屏都可操作。
 */
export function ThemeSwitch({ dark, onChange }: { dark: boolean; onChange: (dark: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-muted [-webkit-tap-highlight-color:_transparent]">
      <span>深色</span>
      <span className="relative h-8 w-12">
        <input
          className="peer sr-only"
          type="checkbox"
          checked={dark}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="absolute inset-0 m-auto h-2 rounded-full bg-line" />
        <span className="absolute inset-y-0 start-0 m-auto size-6 rounded-full bg-muted transition-all peer-checked:start-6 peer-checked:bg-signal peer-focus-visible:ring-2 peer-focus-visible:ring-signal">
          <span className="absolute inset-0 m-auto size-4 rounded-full bg-panel transition" />
        </span>
      </span>
    </label>
  );
}
