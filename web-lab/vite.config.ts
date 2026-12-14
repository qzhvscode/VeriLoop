/// <reference types="vitest" />
import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// 后端地址：默认指向实验用后端 8010，可用 VITE_LAB_API 覆盖。
const target = process.env.VITE_LAB_API ?? "http://127.0.0.1:8010";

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
