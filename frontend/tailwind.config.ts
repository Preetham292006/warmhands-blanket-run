import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        surface: "#FAF9F7",
        "surface-elevated": "#FFFFFF",
        "surface-muted": "#F4F2EE",
        "on-surface": "#0F172A",
        "on-surface-secondary": "#475569",
        "on-surface-muted": "#64748B",
        outline: "#EAE7E1",
        "outline-strong": "#D6D1C7",
        primary: "#D94E28",
        "primary-hover": "#B83E1D",
        "on-primary": "#FFFFFF",
        "primary-container": "#FFF2EE",
        "on-primary-container": "#8C290E",
        secondary: "#0F172A",
        "on-secondary": "#FFFFFF",
        "dark-band": "#0B1120",
        success: "#059669",
        "on-success": "#064E3B",
        "success-container": "#ECFDF5",
        "on-success-container": "#065F46",
        warning: "#D97706",
        "on-warning": "#78350F",
        "warning-container": "#FFFBEB",
        "on-warning-container": "#92400E",
        error: "#E11D48",
        "on-error": "#FFFFFF",
        "error-container": "#FFF1F2",
        "on-error-container": "#9F1239",
        "code-surface": "#0B1120",
        "on-code-surface": "#F8FAFC",
        "code-muted": "#94A3B8",
      },
      boxShadow: {
        card: "0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px -12px rgba(15, 23, 42, 0.08)",
        "card-hover":
          "0 2px 6px rgba(15, 23, 42, 0.06), 0 14px 32px -12px rgba(15, 23, 42, 0.12)",
      },
      fontFamily: {
        display: [
          "var(--font-display)",
          "var(--font-sans)",
          "system-ui",
          "sans-serif",
        ],
        sans: [
          "var(--font-sans)",
          "var(--font-telugu)",
          "var(--font-devanagari)",
          "system-ui",
          "sans-serif",
        ],
        headline: [
          "var(--font-display)",
          "var(--font-sans)",
          "system-ui",
          "sans-serif",
        ],
        title: [
          "var(--font-display)",
          "var(--font-sans)",
          "system-ui",
          "sans-serif",
        ],
        body: [
          "var(--font-sans)",
          "var(--font-telugu)",
          "var(--font-devanagari)",
          "system-ui",
          "sans-serif",
        ],
        label: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
