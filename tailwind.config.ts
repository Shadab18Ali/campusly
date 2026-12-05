import type { Config } from "tailwindcss";
const config: Config = { content: ["./app/**/*.{js,ts,jsx,tsx,mdx}"], theme: { extend: { colors: { violet: { 50:"#eef2ff",100:"#e0e7ff",200:"#c7d2fe",500:"#3b64e0",600:"#1749d1",700:"#123aa8",800:"#0e2d85",DEFAULT:"#1749d1" }, lavender: "#A78BFA", blush: "#FF78A8", canvas: "#F8F7FC", ink: "#191627" } } }, plugins: [] };
export default config;
