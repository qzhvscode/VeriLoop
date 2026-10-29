/**
 * API 基地址配置与网络请求包装
 */

// 优先读取 VITE_API_BASE，若未显式配置则在开发和预览环境默认走代理 /api
const rawBase = import.meta.env.VITE_API_BASE;
export const API_BASE_URL: string =
  rawBase !== undefined && rawBase.trim() !== ""
    ? rawBase.trim().replace(/\/+$/, "")
    : "/api";

export class ApiError extends Error {
  constructor(
    message: string,
    public status?: number,
    public statusText?: string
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
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const fullUrl = `${API_BASE_URL}${cleanPath}`;

  const res = await fetch(fullUrl, {
    headers: {
      Accept: "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!res.ok) {
    throw new ApiError(
      `请求失败: ${res.status} ${res.statusText}`,
      res.status,
      res.statusText
    );
  }

  return (await res.json()) as T;
}
