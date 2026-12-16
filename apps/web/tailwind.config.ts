import type { Config } from "tailwindcss";

/**
 * Everyday MTG design tokens.
 *
 * The table is the metaphor: a walnut frame around a spruce felt playmat.
 * Brass is spent on one thing only, "your action", so it always means
 * "the game is waiting on you". Opponents get a cool seafoam.
 */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        walnut: { DEFAULT: "#2A1E18", deep: "#1C140F", light: "#3A2A21", edge: "#4A372B" },
        felt: { DEFAULT: "#173B35", deep: "#10302B", light: "#1F4A42", line: "#2B5C52" },
        parchment: { DEFAULT: "#F1E9D8", dim: "#C9BFAA", faint: "#8F8775" },
        brass: { DEFAULT: "#F0B23C", deep: "#C98E1F", glow: "#FFD27A" },
        seafoam: { DEFAULT: "#7FB7C9", deep: "#4F8FA3" },
        danger: { DEFAULT: "#E0533D", deep: "#B63A27" },
        mana: { W: "#F4EBC9", U: "#3E8FD8", B: "#9A8DA8", R: "#E25A3A", G: "#3FA05A", C: "#B9B4AA" },
      },
      fontFamily: {
        display: ['"Bricolage Grotesque Variable"', "system-ui", "sans-serif"],
        body: ['"Atkinson Hyperlegible"', "system-ui", "sans-serif"],
        pixel: ['"Silkscreen"', "monospace"],
      },
      fontSize: {
        // A modular scale (1.25) set for reading, not for decoration.
        xs: ["0.75rem", { lineHeight: "1.1rem" }],
        sm: ["0.875rem", { lineHeight: "1.3rem" }],
        base: ["1rem", { lineHeight: "1.55rem" }],
        lg: ["1.25rem", { lineHeight: "1.75rem" }],
        xl: ["1.5625rem", { lineHeight: "2rem" }],
        "2xl": ["1.953rem", { lineHeight: "2.3rem" }],
        "3xl": ["2.441rem", { lineHeight: "2.7rem" }],
        "4xl": ["3.052rem", { lineHeight: "3.2rem" }],
        "5xl": ["3.815rem", { lineHeight: "3.9rem" }],
        "6xl": ["5.96rem", { lineHeight: "5.6rem" }],
      },
      boxShadow: {
        card: "0 2px 0 rgba(0,0,0,0.35), 0 8px 18px -6px rgba(0,0,0,0.55)",
        lift: "0 4px 0 rgba(0,0,0,0.35), 0 18px 30px -10px rgba(0,0,0,0.7)",
        brass: "0 0 0 2px #F0B23C, 0 0 22px 2px rgba(240,178,60,0.45)",
        inset: "inset 0 1px 0 rgba(255,255,255,0.05), inset 0 -2px 0 rgba(0,0,0,0.25)",
      },
      borderRadius: {
        card: "4.75% / 3.4%",
      },
      keyframes: {
        breathe: { "0%,100%": { boxShadow: "0 0 0 2px #F0B23C, 0 0 10px 0 rgba(240,178,60,0.25)" }, "50%": { boxShadow: "0 0 0 2px #FFD27A, 0 0 24px 4px rgba(240,178,60,0.5)" } },
      },
      animation: {
        breathe: "breathe 2.2s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};

export default config;
