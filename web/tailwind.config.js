import tailwindcssAnimate from "tailwindcss-animate";

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: [
    "./index.html",
    "./src/**/*.{ts,tsx,js,jsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        serif: [
          "'EB Garamond VL'",
          "'Noto Serif SC'",
          "'Songti SC'",
          "'SimSun'",
          "serif",
        ],
        display: [
          "'EB Garamond VL'",
          "'Noto Serif SC'",
          "'Songti SC'",
          "'SimSun'",
          "serif",
        ],
        sans: [
          "Inter",
          "'PingFang SC'",
          "'Microsoft YaHei'",
          "sans-serif",
        ],
        mono: [
          "'JetBrains Mono'",
          "ui-monospace",
          "'Cascadia Mono'",
          "monospace",
        ],
      },
      colors: {
        canvas: "var(--canvas)",
        surface: {
          DEFAULT: "var(--surface)",
          card: "var(--surface-card)",
          strong: "var(--surface-strong)",
        },
        hairline: "var(--hairline)",
        ink: "var(--ink)",
        body: "var(--body)",
        muted: {
          DEFAULT: "var(--muted)",
          foreground: "var(--muted-foreground)",
        },
        primary: {
          DEFAULT: "var(--primary)",
          hover: "var(--primary-hover)",
          foreground: "var(--primary-foreground)",
        },
        accent: "var(--accent)",
        "focus-ring": "var(--focus-ring)",
        "code-surface": "var(--code-surface)",
        "on-code": "var(--on-code)",

        // shadcn/ui 语义化令牌映射
        background: "var(--canvas)",
        foreground: "var(--ink)",
        border: "var(--hairline)",
        input: "var(--hairline)",
        ring: "var(--focus-ring)",
        card: {
          DEFAULT: "var(--surface-card)",
          foreground: "var(--ink)",
        },
        popover: {
          DEFAULT: "var(--surface-card)",
          foreground: "var(--ink)",
        },
        destructive: {
          DEFAULT: "var(--destructive)",
          foreground: "var(--destructive-foreground)",
        },
      },
      borderRadius: {
        sm: "6px",
        md: "8px",
        lg: "12px",
        pill: "9999px",
      },
      spacing: {
        sidebar: "232px",
        "sidebar-collapsed": "64px",
        topbar: "56px",
      },
      maxWidth: {
        content: "1440px",
      },
      transitionTimingFunction: {
        standard: "cubic-bezier(0.2, 0, 0, 1)",
      },
      transitionDuration: {
        fast: "150ms",
        base: "200ms",
        slow: "320ms",
      },
      keyframes: {
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        pulseSubtle: {
          "0%, 100%": { opacity: "1", transform: "scale(1)" },
          "50%": { opacity: "0.4", transform: "scale(0.92)" },
        },
      },
      animation: {
        shimmer: "shimmer 2s linear infinite",
        "pulse-subtle": "pulseSubtle 2s cubic-bezier(0.2, 0, 0, 1) infinite",
      },
    },
  },
  plugins: [tailwindcssAnimate],
};
