import { AnimatePresence, motion } from "motion/react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";

/* ---------- 按钮 ---------- */
type Tone = "primary" | "ghost" | "danger" | "soft";
export function Button({
  tone = "ghost",
  busy,
  children,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; busy?: boolean }) {
  const base =
    "inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45";
  const tones: Record<Tone, string> = {
    primary: "bg-ink text-paper hover:bg-ink2",
    ghost: "border border-ink/15 bg-panel text-ink hover:border-ink/40",
    danger: "bg-fail text-white hover:brightness-110",
    soft: "bg-signal/10 text-signal hover:bg-signal/15",
  };
  return (
    <button {...rest} disabled={rest.disabled || busy} className={`${base} ${tones[tone]} ${className}`}>
      {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />}
      {children}
    </button>
  );
}

/* ---------- 徽标 ---------- */
export function Badge({ hex, children, title }: { hex: string; children: ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium"
      style={{ background: `${hex}1a`, color: hex }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: hex }} aria-hidden="true" />
      {children}
    </span>
  );
}

/* ---------- 表单字段 ---------- */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-ink">{label}</span>
      {hint && <span className="note ml-2 text-xs">{hint}</span>}
      <div className="mt-1.5">{children}</div>
    </label>
  );
}
export const inputCls =
  "w-full rounded-xl border border-line bg-panel px-3 py-2 text-sm text-ink outline-none transition focus:border-signal focus:ring-2 focus:ring-signal/15";

/* ---------- 对话框 ---------- */
export function Dialog({
  open,
  onClose,
  title,
  en,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  en?: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    ref.current?.querySelector<HTMLElement>("input,textarea,select,button")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/25 p-6 pt-[8vh] backdrop-blur-[2px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`card w-full ${wide ? "max-w-4xl" : "max-w-xl"} !bg-panel p-7`}
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 8, opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
          >
            <div className="flex items-baseline gap-3">
              <h2 className="font-display text-2xl font-bold">{title}</h2>
              {en && <span className="eyebrow">{en}</span>}
              <button type="button" onClick={onClose} className="ml-auto rounded-full px-2 text-muted hover:text-ink" aria-label="关闭">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            <div className="mt-5 space-y-4">{children}</div>
            {footer && <div className="mt-6 flex justify-end gap-3">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------- 提示条 ---------- */
interface ToastItem { id: number; kind: "ok" | "err"; text: string }
const ToastCtx = createContext<(kind: "ok" | "err", text: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastHost({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const close = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const push = useCallback((kind: "ok" | "err", text: string) => {
    const id = Date.now() + Math.random();
    // 错误提示留到用户关闭；同一条错误重复出现时只保留最新的一条。
    setItems((xs) => [...xs.filter((x) => !(x.kind === "err" && x.text === text)), { id, kind, text }]);
    if (kind === "ok") window.setTimeout(() => close(id), 3500);
  }, [close]);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-6 right-6 z-[60] flex w-[min(28rem,90vw)] flex-col gap-2" aria-live="polite">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, x: 30 }}
              className="card pointer-events-auto flex items-start gap-3 !bg-panel p-4"
            >
              <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${t.kind === "ok" ? "bg-pass" : "bg-fail"}`} />
              <span className="max-h-[40vh] min-w-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words text-sm">{t.text}</span>
              {t.kind === "err" && (
                <button type="button" onClick={() => close(t.id)} className="shrink-0 text-muted hover:text-ink" aria-label="关闭提示">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- 区块 ---------- */
export function Section({ no, title, en, actions, children }: { no?: string; title: string; en?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-baseline gap-3">
        {no && <span className="font-display text-lg italic text-signal">{no}</span>}
        <h2 className="font-display text-xl font-bold">{title}</h2>
        {en && <span className="eyebrow">{en}</span>}
        {actions && <div className="ml-auto flex flex-wrap gap-2">{actions}</div>}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="note rounded-xl border border-dashed border-line px-4 py-6 text-center">{children}</p>;
}

export function JsonBlock({ value, max = "24rem" }: { value: unknown; max?: string }) {
  return (
    <pre className="overflow-auto rounded-xl bg-[#f3f2fa] p-4 font-mono text-[12px] leading-relaxed text-ink2" style={{ maxHeight: max }}>
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}

export function errText(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}
