import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#172321",
        muted: "#77827E",
        line: "#E8ECE8",
        canvas: "#F7F8F5",
        accent: "#287B68",
        "accent-soft": "#E8F3EF"
      },
      boxShadow: {
        panel: "0 12px 40px rgba(25, 45, 37, 0.055)"
      }
    }
  },
  plugins: []
};

export default config;
