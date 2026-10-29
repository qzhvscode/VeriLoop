import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "./client";

/**
 * 后端 /health 接口契约（对应 docs/api/openapi.yaml）
 */
export interface HealthResponse {
  status: string;
  version: string;
}

/**
 * 获取后端存活状态与版本
 */
export function useHealthQuery(options?: { refetchInterval?: number }) {
  return useQuery<HealthResponse, Error>({
    queryKey: ["health"],
    queryFn: () => apiFetch<HealthResponse>("/health"),
    retry: 1,
    refetchInterval: options?.refetchInterval ?? 15000,
    refetchOnWindowFocus: true,
  });
}
