/// <reference types="vitest" />
import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// 后端地址：默认与主线 web/ 相同，指向项目后端 8000；可用 VITE_LAB_API 覆盖。
const target = process.env.VITE_LAB_API ?? "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    host: "127.0.0.1",
    port: 4190,
    proxy: { "/api": target, "/health": target },
  },
  preview: {
    host: "127.0.0.1",
    proxy: { "/api": target, "/health": target },
  },
  test: {
    environment: "node",
  },
});
