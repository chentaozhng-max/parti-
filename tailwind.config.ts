import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "var(--paper)",
        "paper-soft": "var(--paper-soft)",
        surface: "var(--surface)",
        ink: "var(--ink)",
        "ink-soft": "var(--ink-soft)",
        "ink-3": "var(--ink-3)",
        "ink-4": "var(--ink-4)",
        moss: "var(--moss)",
        "moss-deep": "var(--moss-deep)",
        "moss-tint": "var(--moss-tint)",
        clay: "var(--clay)",
        "clay-tint": "var(--clay-tint)",
        line: "var(--line)",
        "line-soft": "var(--line-soft)",
        "line-strong": "var(--line-strong)",
        mist: "var(--mist)",
        warn: "var(--warn)",
        danger: "var(--danger)",
        "danger-tint": "var(--danger-tint)",
        verify: "var(--verify)",
        "verify-tint": "var(--verify-tint)",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        serif: ["var(--font-serif)"],
        mono: ["var(--font-mono)"],
      },
      fontSize: {
        "2xs": ["11px", { lineHeight: "15px" }],
        xs: ["12px", { lineHeight: "17px" }],
        sm: ["13px", { lineHeight: "19px" }],
        base: ["15px", { lineHeight: "23px" }],
        lg: ["17px", { lineHeight: "25px" }],
        xl: ["20px", { lineHeight: "28px" }],
        "2xl": ["24px", { lineHeight: "32px" }],
        "3xl": ["30px", { lineHeight: "37px" }],
        "4xl": ["38px", { lineHeight: "42px", letterSpacing: "-0.02em" }],
      },
      borderRadius: {
        // 连续圆角：内圆角 = 外圆角 − 内边距（外 18 + 内边距 6 → 内 12）
        card: "18px",
        inner: "12px",
        btn: "14px",
        ticket: "20px",
        pill: "999px",
      },
      boxShadow: {
        // 常规卡片只有 1px 级阴影，不允许大范围柔光（反模式 A1）
        lift: "0 1px 2px rgba(23,27,25,.04)",
        outline: "0 0 0 1px rgba(23,27,25,.045)",
        float: "0 12px 32px -14px rgba(23,27,25,.22), 0 1px 2px rgba(23,27,25,.05)",
      },
      keyframes: {
        "rise-in": {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "pulse-ring": {
          "0%": { boxShadow: "0 0 0 0 var(--moss-tint)" },
          "70%": { boxShadow: "0 0 0 6px transparent" },
          "100%": { boxShadow: "0 0 0 0 transparent" },
        },
      },
      animation: {
        "rise-in": "rise-in .32s cubic-bezier(.2,.7,.3,1) both",
        "pulse-ring": "pulse-ring 2.4s ease-out infinite",
      },
    },
  },
  plugins: [],
};

export default config;
