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
        surface: "#F8F9FA",
        "surface-elevated": "#FFFFFF",
        "surface-muted": "#F1F5F9",
        "on-surface": "#0F172A",
        "on-surface-secondary": "#475569",
        "on-surface-muted": "#627188",
        outline: "#E2E8F0",
        "outline-strong": "#CBD5E1",
        primary: "#D95D39",
        "on-primary": "#1F0700",
        "primary-container": "#FFEDE8",
        "on-primary-container": "#601500",
        secondary: "#0F172A",
        "on-secondary": "#FFFFFF",
        success: "#059669",
        "on-success": "#1C1C1C",
        "success-container": "#ECFDF5",
        "on-success-container": "#003825",
        warning: "#D97706",
        "on-warning": "#1F0D00",
        "warning-container": "#FFFBEB",
        "on-warning-container": "#4D2600",
        error: "#DC2626",
        "on-error": "#FFFFFF",
        "error-container": "#FEF2F2",
        "on-error-container": "#690005",
        "code-surface": "#0F172A",
        "on-code-surface": "#F8FAFC",
        "code-muted": "#94A3B8",
      },
      borderRadius: {
        sm: "4px",
        DEFAULT: "6px",
        md: "8px",
        lg: "10px",
        full: "9999px",
      },
      spacing: {
        xs: "4px",
        sm: "8px",
        md: "12px",
        lg: "16px",
        xl: "24px",
        "2xl": "32px",
        topbar: "56px",
      },
      fontFamily: {
        headline: ['"Inter"', "sans-serif"],
        title: ['"Inter"', "sans-serif"],
        kpi: ['"Inter"', "sans-serif"],
        body: ['"Inter"', "sans-serif"],
        label: ['"Inter"', "sans-serif"],
        mono: ['"JetBrains Mono"', "monospace"],
      },
      fontSize: {
        "headline-lg": [
          "24px",
          { lineHeight: "32px", letterSpacing: "-0.4px", fontWeight: "600" },
        ],
        "headline-md": [
          "18px",
          { lineHeight: "24px", letterSpacing: "-0.25px", fontWeight: "600" },
        ],
        "title-md": [
          "15px",
          { lineHeight: "20px", letterSpacing: "-0.1px", fontWeight: "600" },
        ],
        "kpi-value": [
          "28px",
          { lineHeight: "34px", letterSpacing: "-0.5px", fontWeight: "700" },
        ],
        "body-md": [
          "13px",
          { lineHeight: "20px", letterSpacing: "0px", fontWeight: "400" },
        ],
        "body-sm": [
          "12px",
          { lineHeight: "16px", letterSpacing: "0px", fontWeight: "400" },
        ],
        "label-md": [
          "12px",
          { lineHeight: "16px", letterSpacing: "0.2px", fontWeight: "600" },
        ],
        "label-sm": [
          "11px",
          { lineHeight: "14px", letterSpacing: "0.4px", fontWeight: "600" },
        ],
        "mono-md": [
          "12px",
          { lineHeight: "18px", letterSpacing: "0px", fontWeight: "500" },
        ],
        "mono-sm": [
          "11px",
          { lineHeight: "16px", letterSpacing: "0px", fontWeight: "500" },
        ],
      },
      transitionDuration: {
        "state-change": "120ms",
        "panel-enter": "180ms",
      },
      transitionTimingFunction: {
        "state-change": "ease-out",
        "panel-enter": "cubic-bezier(0.2, 0, 0, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
