'use client';
export default function ErrorPage({reset}:{reset:()=>void}){return <div className="empty"><h1>画面を表示できませんでした</h1><p>もう一度読み込んでください。保存済みのデータはそのまま残ります。</p><button className="button primary" onClick={reset}>再読み込み</button></div>;}
