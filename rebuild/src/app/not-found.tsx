import Link from 'next/link';
export default function NotFound(){return <div className="empty"><p className="eyebrow">404</p><h1>ページが見つかりません</h1><p>URLを確認するか、音楽を見つける画面へお戻りください。</p><Link href="/" className="button primary">音楽を見つける</Link></div>;}
