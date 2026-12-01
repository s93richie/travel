import type { Metadata } from "next";
import "./globals.css";
import "./notebook.css";
import "./split.css";
import { AppearanceProvider } from "./appearance";

export const metadata: Metadata = {
  title: "旅途手帳｜旅行規劃",
  description: "一起安排每日行程、景點、行李清單和旅費。",
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return <html lang="zh-Hant" data-appearance="notebook"><body><AppearanceProvider>{children}</AppearanceProvider></body></html>;
}
