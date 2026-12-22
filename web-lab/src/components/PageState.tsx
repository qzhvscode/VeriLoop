import { Link } from "react-router-dom";
import type { Source } from "../lib/useSource";
import { Loader } from "./uiverse/Loader";

export function PageState({ source }: { source: Source }) {
  if (source.status === "loading") return <div className="pt-20"><Loader label="正在连接后端" /></div>;
  if (source.status === "offline") return <p className="note pt-20 text-lg">后端未连接：{source.error ?? ""}</p>;
  const [to, text] = source.model ? ["/w/constraints", "去「02–03」评审条目并冻结基线"] : ["/w/requirements", "去「01」导入约束模型"];
  return (
    <p className="note pt-20 text-lg">
      还没有可展示的基线。
      <Link to={to} className="ml-2 text-signal hover:underline">{text}</Link>
    </p>
  );
}
