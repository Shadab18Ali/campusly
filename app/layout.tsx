import type { Metadata, Viewport } from "next";
import "./globals.css";
import PwaSetup from "./components/PwaSetup";

export const metadata: Metadata = {
  title: "Campusly — Campus feed",
  description: "A student community for your campus.",
  applicationName: "Campusly",
  appleWebApp: { capable: true, title: "Campusly", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon-192.png", apple: "/apple-touch-icon.png" },
};
export const viewport: Viewport = { themeColor: "#171915", width: "device-width", initialScale: 1 };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}<PwaSetup /></body></html>; }
