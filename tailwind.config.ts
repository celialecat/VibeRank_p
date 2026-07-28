import type { Config } from "tailwindcss";

export default {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--color-background)",
        foreground: "var(--color-foreground)",
        surface: {
          DEFAULT: "var(--color-surface)",
          raised: "var(--color-surface-2)",
        },
        primary: {
          DEFAULT: "var(--color-primary)",
          foreground: "var(--color-on-primary)",
        },
        secondary: "var(--color-secondary)",
        accent: "var(--color-accent)",
        red: {
          DEFAULT: "var(--color-red)",
          deep: "var(--color-red-deep)",
        },
        muted: {
          DEFAULT: "var(--color-muted)",
          foreground: "var(--color-muted-foreground)",
        },
        border: "var(--color-border)",
        destructive: "var(--color-destructive)",
        success: "var(--color-success)",
        warn: "var(--color-warn)",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      borderRadius: {
        "4xl": "2rem",
      },
      boxShadow: {
        bento:
          "0 1px 0 0 rgb(255 255 255 / 0.06) inset, 0 30px 60px -30px rgb(0 0 0 / 0.9)",
        halo: "0 0 0 1px rgb(255 255 255 / 0.14), 0 18px 50px -18px rgb(255 255 255 / 0.28)",
      },
      keyframes: {
        "glow-drift": {
          "0%, 100%": {
            transform: "translate3d(0,0,0) scale(1)",
            opacity: "0.75",
          },
          "50%": {
            transform: "translate3d(0, -3%, 0) scale(1.06)",
            opacity: "1",
          },
        },
        "shimmer-x": {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(100%)" },
        },
        "border-spin": {
          "0%": { transform: "rotate(0deg)" },
          "100%": { transform: "rotate(360deg)" },
        },
        "pulse-soft": {
          "0%, 100%": { opacity: "0.55" },
          "50%": { opacity: "1" },
        },
        marquee: {
          "0%": { transform: "translateX(0)" },
          "100%": { transform: "translateX(-50%)" },
        },
      },
      animation: {
        "glow-drift": "glow-drift 18s ease-in-out infinite",
        "shimmer-x": "shimmer-x 2.4s ease-in-out infinite",
        "border-spin": "border-spin 6s linear infinite",
        "pulse-soft": "pulse-soft 2.8s ease-in-out infinite",
        marquee: "marquee 32s linear infinite",
      },
      transitionTimingFunction: {
        expo: "cubic-bezier(0.16, 1, 0.3, 1)",
      },
    },
  },
  plugins: [],
} satisfies Config;
