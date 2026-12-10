'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import { useApp, request } from './app-context';
import type { Track } from '@/types';
export const money=(n:number)=>`¥${Math.round(n).toLocaleString('ja-JP')}`;
export const time=(n:number)=>{const s=Math.max(0,Math.floor(Number.isFinite(n)?n:0));return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;};
export function Modal({open,onClose,title,children,wide=false}:{open:boolean;onClose:()=>void;title:string;children:ReactNode;wide?:boolean}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=ref.current;if(open&&!d?.open)d?.showModal();if(!open&&d?.open)d.close();},[open]);
  return <dialog ref={ref} className={`modal ${wide?'modal-wide':''}`} onClose={onClose} onClick={e=>{if(e.target===e.currentTarget)onClose();}} aria-label={title}>
    <div className="modal-body"><header className="modal-heading"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="閉じる"><Icon name="close"/></button></header>{children}</div>
  </dialog>;
}
export function Avatar({name,src,size='normal'}:{name:string;src?:string;size?:'small'|'normal'|'large'}){
  return <span className={`avatar avatar-${size}`} style={src?.startsWith('#')?{background:src}:undefined}>{src?.startsWith('/')?<img src={src} alt=""/>:name.slice(0,1)}</span>;
}
export function Section({title,eyebrow,href,linkLabel='すべて見る',children,className=''}:{title:string;eyebrow?:string;href?:string;linkLabel?:string;children:ReactNode;className?:string}){
  return <section className={`section ${className}`}><header className="section-heading"><div>{eyebrow&&<p className="eyebrow">{eyebrow}</p>}<h2>{title}</h2></div>{href&&<Link className="text-link" href={href}>{linkLabel}<Icon name="arrow" size={17}/></Link>}</header>{children}</section>;
}
export function Empty({icon='music',title,description,children}:{icon?:IconName;title:string;description:string;children?:ReactNode}){
  return <div className="empty"><span className="empty-icon"><Icon name={icon} size={32}/></span><h2>{title}</h2><p>{description}</p>{children}</div>;
}
export function TrackCard({track,queue}:{track:Track;queue?:Track[]}){
  const {play,act,track:current,playing}=useApp();
  const active=current?.id===track.id&&playing;
  return <article className="track-card"><div className="cover-wrap"><Link href={`/tracks/${track.id}`} tabIndex={-1} aria-hidden="true"><img className="cover" src={track.cover} alt="" loading="lazy"/></Link>{track.isAi&&<span className="ai-label">AI生成を含む</span>}<button className="cover-play" onClick={()=>play(track,queue)} aria-label={`${track.title}を${active?'一時停止':'再生'}`}><Icon name={active?'pause':'play'} filled={!active} size={22}/></button></div><div className="track-card-caption"><div><Link href={`/tracks/${track.id}`} className="track-name">{track.title}</Link><Link href={`/artists/${track.artistId}`} className="artist-name">{track.artist}</Link></div><button className={`icon-button like-button ${track.liked?'is-liked':''}`} aria-label={`${track.title}のいいねを${track.liked?'取り消す':'つける'}`} aria-pressed={track.liked} onClick={()=>void act({type:'like',trackId:track.id})}><Icon name="heart" size={18} filled={track.liked}/></button></div><p className="track-tags">{track.tags.slice(0,2).join(' · ')}</p></article>;
}
export function TrackRow({track,index,queue,extra}:{track:Track;index?:number;queue?:Track[];extra?:ReactNode}){
  const {play,act,track:current,playing}=useApp();const active=current?.id===track.id&&playing;
  return <div className={`track-row ${active?'is-playing':''}`}>
    <button className="row-play" onClick={()=>play(track,queue)} aria-label={`${track.title}を${active?'一時停止':'再生'}`}>{active?<span className="equalizer"><i/><i/><i/></span>:<><span className="row-number">{index!==undefined?String(index+1).padStart(2,'0'):<Icon name="play" size={16}/>}</span><Icon className="row-play-icon" name="play" size={16} filled/></>}</button>
    <img src={track.cover} alt="" className="row-cover"/>
    <div className="row-main"><Link className="track-name" href={`/tracks/${track.id}`}>{track.title}{track.isAi&&<span className="inline-ai">AI</span>}</Link><Link className="artist-name" href={`/artists/${track.artistId}`}>{track.artist}</Link></div>
    <span className="row-genre">{track.genre}</span><span className="row-duration">{time(track.duration)}</span>
    <button className={`icon-button like-button ${track.liked?'is-liked':''}`} onClick={()=>void act({type:'like',trackId:track.id})} aria-label={`${track.title}のいいねを${track.liked?'取り消す':'つける'}`} aria-pressed={track.liked}><Icon name="heart" filled={track.liked} size={18}/></button>{extra}
  </div>;
}
export function SupportDialog({track,onClose}:{track:Track|null;onClose:()=>void}){
  const {act,data}=useApp();const [amount,setAmount]=useState(100),[busy,setBusy]=useState(false);
  const rates={free:.15,standard:.08,student:.06,support_plus:.036};
  const plan=data?.user?.plan??'free';const fee=Math.ceil(amount*rates[plan]);
  return <Modal open={!!track} onClose={onClose} title="アーティストを応援する">{track&&<><div className="support-artist"><img src={track.cover} alt=""/><div><p className="eyebrow">この楽曲のアーティスト</p><h3>{track.artist}</h3><p>{track.title}</p></div></div><p className="body-copy">好きな音楽を続けてほしい。その気持ちを、任意の応援で届けられます。</p><div className="amount-options">{[100,300,500,1000].map(n=><button key={n} className={amount===n?'selected':''} onClick={()=>setAmount(n)}>{money(n)}</button>)}</div><label className="field">金額を入力（100〜100,000円）<input type="number" min="100" max="100000" step="1" value={amount||''} onChange={e=>setAmount(Number(e.target.value))}/></label><dl className="receipt"><div><dt>応援金額</dt><dd>{money(amount)}</dd></div><div><dt>手数料{plan==='support_plus'?'（月次確定前の目安）':''}</dt><dd>{money(fee)} <small>({rates[plan]*100}%)</small></dd></div><div className="receipt-total"><dt>アーティスト受取{plan==='support_plus'?'の目安':''}</dt><dd>{money(Math.max(0,amount-fee))}</dd></div></dl><p className="notice"><Icon name="info" size={16}/>体験用の記録です。請求・送金は発生しません。</p><button className="button primary full" disabled={busy||!Number.isSafeInteger(amount)||amount<100||amount>100000} onClick={async()=>{setBusy(true);const ok=await act({type:'tip',trackId:track.id,amount,idempotencyKey:crypto.randomUUID()},'応援を体験用の履歴に記録しました。請求はありません。');setBusy(false);if(ok)onClose();}}>{busy?'記録しています…':`${money(amount)}の応援を体験する`}<Icon name="heart" size={18}/></button><Link className="muted-link centered" href="/transparency" onClick={onClose}>手数料と分配の仕組みを見る</Link></>}</Modal>;
}
export function AuthPanel({initialTab='login',onDone}:{initialTab?:'login'|'register';onDone?:()=>void}){
  const {refresh,toast}=useApp();const [tab,setTab]=useState(initialTab),[busy,setBusy]=useState(false),[error,setError]=useState(''),[verifyUrl,setVerifyUrl]=useState('');
  const [name,setName]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState('');
  async function submit(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');try{const result=await request<{verifyUrl?:string;user?:unknown;message?:string}>(`/api/auth/${tab}`,{method:'POST',body:JSON.stringify({displayName:name,email,password,inviteCode:new URLSearchParams(location.search).get('invite')??undefined})});if(result.verifyUrl){setVerifyUrl(result.verifyUrl);return;}if(tab==='register'&&!result.user){setError(result.message||'登録を受け付けました。確認メールの配信設定は運営側での接続が必要です。');return;}await refresh();toast('ログインしました。');onDone?.();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <><div className="auth-tabs"><button onClick={()=>{setTab('login');setError('');}} className={tab==='login'?'active':''}>ログイン</button><button onClick={()=>{setTab('register');setError('');}} className={tab==='register'?'active':''}>アカウント作成</button></div>{verifyUrl?<div className="verification-box"><Icon name="check" size={30}/><h3>アカウントを作成しました</h3><p>メール送信は未接続です。このPCで動作を確認するためのリンクからメール認証を完了できます。</p><a className="button primary" href={verifyUrl}>ローカルでメール認証を確認</a></div>:<form onSubmit={submit} className="form-stack">{tab==='register'&&<label className="field">表示名<input required autoComplete="nickname" maxLength={40} value={name} onChange={e=>setName(e.target.value)}/></label>}<label className="field">メールアドレス<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="field">パスワード<input type="password" required minLength={10} maxLength={128} autoComplete={tab==='login'?'current-password':'new-password'} value={password} onChange={e=>setPassword(e.target.value)}/>{tab==='register'&&<small>10文字以上で入力してください。</small>}</label>{error&&<p className="form-error" role="alert">{error}</p>}<button className="button primary full" disabled={busy}>{busy?'確認しています…':tab==='login'?'ログイン':'アカウントを作成' }<Icon name="arrow" size={18}/></button>{tab==='register'&&<p className="form-hint"><Link href="/terms">利用にあたって</Link>と<Link href="/privacy">プライバシー</Link>を確認してから作成してください。</p>}</form>}<div className="auth-divider"><span>まずはRESONを試す</span></div><button className="button secondary full" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await request('/api/auth/demo',{method:'POST',body:'{}'});await refresh();toast('体験用アカウントでログインしました。実際の請求はありません。');onDone?.();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><Icon name="headphones" size={18}/>体験用アカウントで始める</button><p className="form-hint centered">架空のアーティストと試聴用音源で体験できます。</p></>;
}
