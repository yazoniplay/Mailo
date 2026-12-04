import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#1b1723",
        muted: "#7a7782",
        line: "#e9e8ec",
        canvas: "#f6f5f8",
        accent: "#41287b",
        "accent-soft": "#ebe8f3"
      },
      boxShadow: {
        panel: "0 12px 40px rgba(31, 25, 45, 0.055)"
      }
    }
  },
  plugins: []
};

export default config;
