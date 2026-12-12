import type { Metadata } from "next";
import { Suspense } from "react";
import Reson from "@/components/reson";
import "./globals.css";
export const metadata: Metadata = { title: "RESON | インディーズ音楽とシーン", description: "バンドの推薦をたどり、関西のインディーズ音楽を聴く。", manifest: "/manifest.webmanifest" };
export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="ja"><body><Suspense fallback={<p>RESONを読み込んでいます。</p>}><Reson>{children}</Reson></Suspense></body></html>;
}
