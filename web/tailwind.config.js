/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: [
    "./index.html",
    "./src/**/*.{ts,tsx,js,jsx}",
  ],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: [
          "PingFang SC",
          "Microsoft YaHei",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "Fira Code",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        verdict: {
          pass: {
            DEFAULT: "hsl(var(--verdict-pass))",
            fg: "hsl(var(--verdict-pass-fg))",
            bg: "hsl(var(--verdict-pass-bg))",
            border: "hsl(var(--verdict-pass-border))",
          },
          fail: {
            DEFAULT: "hsl(var(--verdict-fail))",
            fg: "hsl(var(--verdict-fail-fg))",
            bg: "hsl(var(--verdict-fail-bg))",
            border: "hsl(var(--verdict-fail-border))",
          },
          error: {
            DEFAULT: "hsl(var(--verdict-error))",
            fg: "hsl(var(--verdict-error-fg))",
            bg: "hsl(var(--verdict-error-bg))",
            border: "hsl(var(--verdict-error-border))",
          },
          blocked: {
            DEFAULT: "hsl(var(--verdict-blocked))",
            fg: "hsl(var(--verdict-blocked-fg))",
            bg: "hsl(var(--verdict-blocked-bg))",
            border: "hsl(var(--verdict-blocked-border))",
          },
          inconclusive: {
            DEFAULT: "hsl(var(--verdict-inconclusive))",
            fg: "hsl(var(--verdict-inconclusive-fg))",
            bg: "hsl(var(--verdict-inconclusive-bg))",
            border: "hsl(var(--verdict-inconclusive-border))",
          },
          skipped: {
            DEFAULT: "hsl(var(--verdict-skipped))",
            fg: "hsl(var(--verdict-skipped-fg))",
            bg: "hsl(var(--verdict-skipped-bg))",
            border: "hsl(var(--verdict-skipped-border))",
          },
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [],
};
