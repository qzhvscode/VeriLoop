import type { Source } from "../lib/useSource";
import { Loader } from "./uiverse/Loader";

export function PageState({ source }: { source: Source }) {
  if (source.status === "loading") return <div className="pt-20"><Loader label="正在连接后端" /></div>;
  return (
    <p className="note pt-20 text-lg">
      {source.status === "offline" ? `后端未连接：${source.error ?? ""}` : "还没有可展示的基线。"}
    </p>
  );
}
