/** @type {import('tailwindcss').Config} */
const rgb = (v) => `rgb(var(${v}) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: rgb("--ink"),
        ink2: rgb("--ink2"),
        muted: rgb("--muted"),
        paper: rgb("--paper"),
        panel: rgb("--panel"),
        line: rgb("--line"),
        signal: rgb("--signal"),
        pass: rgb("--pass"),
        fail: rgb("--fail"),
        warn: rgb("--warn"),
        kreq: rgb("--k-req"),
        kcon: rgb("--k-con"),
        kcase: rgb("--k-case"),
        kexe: rgb("--k-exe"),
        kdef: rgb("--k-def"),
      },
      // 五套字体，各司其职：
      // display 标题（粗宋 + Fraunces）、sans 正文（Outfit + 思源黑体）、
      // kai 引言与说明（霞鹜文楷）、mono 编号与代码、caption 英文小标（Instrument Serif 斜体）
      fontFamily: {
        display: ['"Fraunces Variable"', '"Noto Serif SC Variable"', "serif"],
        sans: ['"Outfit Variable"', '"Noto Sans SC Variable"', "system-ui", "sans-serif"],
        kai: ['"LXGW WenKai Screen"', '"Noto Serif SC Variable"', "serif"],
        mono: ['"JetBrains Mono Variable"', "Consolas", "monospace"],
        caption: ['"Instrument Serif"', '"LXGW WenKai Screen"', "serif"],
      },
    },
  },
  plugins: [],
};
