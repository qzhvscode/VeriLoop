/**
 * API 基地址配置与网络请求包装
 */

// 优先读取 VITE_API_BASE，若未显式配置则在开发和预览环境默认走同源相对路径（由 Vite 代理）
const rawBase = import.meta.env.VITE_API_BASE;
export const API_BASE_URL: string =
  rawBase !== undefined && rawBase.trim() !== ""
    ? rawBase.trim().replace(/\/+$/, "")
    : "";

export class ApiError extends Error {
  constructor(
    message: string,
    public status?: number,
    public statusText?: string,
    public data?: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * 基础 fetch 封装
 */
export async function apiFetch<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  let normalizedPath = path.startsWith("/") ? path : `/${path}`;
  if (!normalizedPath.startsWith("/api") && !normalizedPath.startsWith("/health")) {
    normalizedPath = `/api${normalizedPath}`;
  }
  const fullUrl = `${API_BASE_URL}${normalizedPath}`;

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };

  // 默认如果 body 存在且不是 FormData 且未提供 Content-Type，则补充 application/json
  if (
    init?.body &&
    !(init.body instanceof FormData) &&
    !headers["Content-Type"] &&
    !headers["content-type"]
  ) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(fullUrl, {
    ...init,
    headers,
  });

  if (!res.ok) {
    let errorData: unknown = null;
    let detailMsg = "";
    try {
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        errorData = await res.json();
        const jsonRecord = errorData as Record<string, unknown> | null;
        if (typeof jsonRecord?.detail === "string") {
          detailMsg = jsonRecord.detail;
        } else if (
          jsonRecord?.detail &&
          typeof jsonRecord.detail === "object" &&
          Array.isArray((jsonRecord.detail as Record<string, unknown>).missing_case_ids)
        ) {
          const missing = (jsonRecord.detail as { missing_case_ids: string[] }).missing_case_ids;
          detailMsg = `缺失用例: ${missing.join(", ")}`;
        } else if (Array.isArray(jsonRecord?.errors)) {
          detailMsg = (jsonRecord.errors as Array<{ path?: string; message?: string }>)
            .map((e) => (e.path ? `${e.path}: ${e.message}` : e.message || JSON.stringify(e)))
            .join("; ");
        }
      } else {
        detailMsg = await res.text();
      }
    } catch {
      // 忽略响应体解析异常
    }

    throw new ApiError(
      detailMsg || `请求失败: ${res.status} ${res.statusText}`,
      res.status,
      res.statusText,
      errorData
    );
  }

  return (await res.json()) as T;
}
