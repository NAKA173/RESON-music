import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { AppProvider } from '@/components/app-context';
import { Shell } from '@/components/shell';
import './globals.css';
export const metadata:Metadata={title:{default:'RESON — 音楽を見つけて、つくり手を応援',template:'%s | RESON'},description:'再生時間と応援が、音楽のつくり手に届く。インディー音楽を発見して、好きなアーティストを応援するRESON。',robots:{index:false,follow:false}};
export const viewport:Viewport={width:'device-width',initialScale:1,themeColor:'#f7f6f1'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="ja"><body><AppProvider><Suspense fallback={<div className="app-loading">RESONを読み込んでいます…</div>}><Shell>{children}</Shell></Suspense></AppProvider></body></html>;}
