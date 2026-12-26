import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "#0F1D36",
          dark: "#091224",
          light: "#1A2D4F",
          50: "#EEF3F9",
        },
        gold: {
          DEFAULT: "#2563EB",
          dark: "#1D4ED8",
          light: "#EFF6FF",
        },
        accent: {
          DEFAULT: "#2563EB",
          dark: "#1D4ED8",
          light: "#EFF6FF",
          50: "#EFF6FF",
          100: "#DBEAFE",
          200: "#BFDBFE",
          300: "#93C5FD",
          400: "#60A5FA",
          500: "#3B82F6",
          600: "#2563EB",
          700: "#1D4ED8",
          800: "#1E40AF",
          900: "#1E3A8A",
        },
        surface: {
          page: "#F8FAFF",
          card: "#FFFFFF",
          warm: "#EFF6FF",
          muted: "#F8FAFC",
          hero: "#EFF6FF",
          heroDark: "#DBEAFE",
        },
      },
      borderRadius: {
        btn: "30px",
        card: "14px",
      },
      fontFamily: {
        display: ["Inter", "system-ui", "sans-serif"],
        serif: ["Inter", "system-ui", "sans-serif"],
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
      boxShadow: {
        subtle: "0 1px 3px rgba(15,29,54,.04)",
        card: "0 4px 14px rgba(15,29,54,.07)",
        elevated: "0 12px 32px rgba(15,29,54,.12)",
      },
    },
  },
  plugins: [],
};

export default config;
