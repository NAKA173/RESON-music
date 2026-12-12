"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, AudioLines, CalendarDays, ChevronRight, CircleUserRound, Compass, Heart, House, MapPin, MessageCircle, Mic2, Music2, Pause, Play, Search, ShieldCheck, Volume2, X } from "lucide-react";
import { artists, events, posts, recommendations, relations, scenes, tracks, type Artist, type Track } from "@/lib/catalog";
import { type Act, type Snapshot, day, eventDate, time } from "./contracts";
import { Account, Inbox, Moderation, Report, Studio, Support } from "./workspaces";

const initial:Snapshot={user:null,artists,tracks,events,posts,recommendations,relations,contacts:[],threads:[],follows:[],report:null,moderation:{tracks:[],reports:[]},library:{tracks:[],blocks:[]},support:{offers:[],records:[]}};
const nav = [
  {path:"/",icon:House,label:"ホーム"},{path:"/discover",icon:Compass,label:"みつける"},
  {path:"/following",icon:Heart,label:"フォロー"},{path:"/report",icon:Activity,label:"分配レポート"},{path:"/messages",icon:MessageCircle,label:"メッセージ"},
];
function sceneName(id:string) { return scenes.find(scene=>scene.id===id)?.name ?? id; }
export function Cover({artist,className=""}:{artist?:Artist;className?:string}) {
  return <span className={"cover "+className}>{artist?.image ? <img src={artist.image} alt="" /> : <Music2 aria-hidden />}</span>;
}
const artistPath = (id:string) => "/artist/"+encodeURIComponent(id);

export default function Reson({children}:{children:React.ReactNode}) {
  const [data,setData]=useState(initial);
  const [loaded,setLoaded]=useState(false);
  const [notice,setNotice]=useState("");
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("");
  const [active,setActive]=useState<Track>();
  const [playing,setPlaying]=useState(false);
  const [position,setPosition]=useState(0);
  const [volume,setVolume]=useState(.68);
  const audio=useRef<HTMLAudioElement>(null);
  const playLog=useRef({id:"",generation:0,seconds:0,last:0});
  const pathname=usePathname();
  const router=useRouter();
  const q=useSearchParams().get("q") ?? "";
  const recId=useSearchParams().get("via") ?? "";
  const [page,slug]=pathname.split("/").slice(1).map(decodeURIComponent);
  const featured=data.artists.find(a=>a.id==="yoake") ?? data.artists[0];
  const getArtist=(id:string)=>data.artists.find(a=>a.id===id);
  const signedIn=!!data.user;
  const fetchData=useCallback(async()=>{
    try {
      const response=await fetch("/api/reson",{cache:"no-store"});
      if(!response.ok) throw new Error();
      setData(await response.json());
    } catch { setNotice("最新の情報を取得できませんでした。ページを再読み込みしてください。"); }
    finally {setLoaded(true);}
  },[]);
  useEffect(()=>{void fetchData();},[fetchData]);
  useEffect(()=>{setSearch(q);},[q]);
  useEffect(()=>{if(audio.current) audio.current.volume=volume;},[volume]);

  const act:Act=async(action,fields={})=>{
    try {
      const response=await fetch("/api/reson",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,...fields})});
      const result:Snapshot=await response.json();
      if(!response.ok || result.error){setNotice(result.error ?? "操作を完了できませんでした。");return;}
      setData(result);
      setNotice("");
      return result;
    } catch { setNotice("接続できませんでした。もう一度試してください。"); }
  };
  const flush=useCallback((refresh=false)=>{
    const {id,seconds}=playLog.current;
    if(!id || seconds<1) return;
    void fetch("/api/reson",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"finishPlay",playId:id,seconds:Math.floor(seconds)}),keepalive:true})
      .then(response=>{if(response.ok && refresh) void fetchData();}).catch(()=>{});
  },[fetchData]);
  useEffect(()=>{
    const onHide=()=>flush();
    window.addEventListener("pagehide",onHide);
    return ()=>window.removeEventListener("pagehide",onHide);
  },[flush]);
  useEffect(()=>{if(page==="report") flush(true);},[page,flush]);

  async function play(track:Track, via?:string) {
    const element=audio.current;
    if(!element || !track.audio) return;
    if(active?.id===track.id && !element.ended) {
      if(element.paused) void element.play().catch(()=>setNotice("音源を再生できませんでした。"));
      else element.pause();
      return;
    }
    element.pause();
    flush();
    const generation=playLog.current.generation+1;
    playLog.current={id:"",generation,seconds:0,last:0};
    setPosition(0);
    setActive(track);
    element.src=track.audio;
    void element.play().catch(()=>setNotice("音源を再生できませんでした。"));
    if(signedIn) {
      try {
        const response=await fetch("/api/reson",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"startPlay",trackId:track.id,recommendationId:via || undefined})});
        const result=await response.json();
        if(response.ok && playLog.current.generation===generation) playLog.current.id=result.playId ?? "";
      } catch { /* the sample can still play */ }
    }
  }
  const onProgress=()=>{
    const element=audio.current;
    if(!element) return;
    const current=element.currentTime;
    const delta=current-playLog.current.last;
    if(!element.seeking && delta>0 && delta<1.6) {
      const before=Math.floor(playLog.current.seconds/10);
      playLog.current.seconds+=delta;
      if(Math.floor(playLog.current.seconds/10)>before) flush();
    }
    playLog.current.last=current;
    setPosition(current);
  };

  const artist=getArtist(slug);
  const artistTracks=data.tracks.filter(track=>track.artistId===slug);
  const heroTrack=data.tracks.find(track=>track.artistId===featured?.id);
  const following=data.artists.filter(item=>data.follows.includes(item.id));
  const eventList=(items:Snapshot["events"])=><div className="event-list">{items.length===0 && <p className="empty">公開中のライブ予定はありません。</p>}{items.map(item=>
    <article key={item.id} className="event"><time className="date-box" dateTime={item.date}>{day(item.date)}</time><div><h3>{item.title}</h3><p>{eventDate(item.date)} · {item.venue}</p><div className="event-artists">{item.artistIds.map(id=><Link key={id} href={artistPath(id)}>{getArtist(id)?.name ?? id}</Link>)}</div>{item.url && <a href={item.url} target="_blank" rel="noreferrer">外部の詳細 <ArrowUpRight size={13}/></a>}</div></article>)}</div>;
  const artistGrid=(items:Artist[])=><div className="artist-grid">{items.map(item=>
    <Link className="artist-card" key={item.id} href={artistPath(item.id)}><Cover artist={item}/><div className="artist-card-label"><div><h3>{item.name}</h3><p>{sceneName(item.scene)} <span>·</span> {item.genre}</p></div><ArrowUpRight size={18}/></div></Link>)}</div>;
  const songList=(items:Track[])=><div className="song-list">{items.map(track=><button key={track.id} className="song" onClick={()=>void play(track,recId)}><Cover artist={getArtist(track.artistId)}/><span><strong>{track.title}</strong><small>{getArtist(track.artistId)?.name}{track.ai?" · AI生成":""}</small></span><time>{time(track.duration)}</time>{active?.id===track.id && playing?<Pause size={17}/>:<Play size={17}/>}</button>)}</div>;
  const recList=(id:string,reverse=false)=><div className="recommendations">{data.recommendations.filter(row=>reverse?row.to===id:row.from===id).slice(0,10).map(row=>{
    const a=getArtist(reverse?row.from:row.to);
    const track=data.tracks.find(item=>item.id===row.trackId);
    if(!a) return null;
    return <article key={row.id} className="recommendation"><Cover artist={a}/><div><span className="tag">{row.reason}</span><Link href={artistPath(a.id)+(reverse?"":"?via="+encodeURIComponent(row.id))}><h3>{a.name} <ArrowUpRight size={16}/></h3></Link>{row.comment && <p>{row.comment}</p>}{!reverse && track && <button className="plain" onClick={()=>void play(track,row.id)}><Play size={15}/> {track.title}を聴く</button>}</div></article>;
  })}</div>;
  const sceneList=<div className="scene-list">{scenes.map((scene,i)=><Link href={"/scene/"+scene.id} className={"scene scene-"+i} key={scene.id}><MapPin size={21}/><span><strong>{scene.name}</strong><small>{data.artists.filter(item=>item.scene===scene.id).length}組のアーティスト</small></span><ArrowUpRight size={20}/></Link>)}</div>;

  return <div className="shell">
    <a className="skip" href="#main">本文へ移動</a>
    <aside className="sidebar">
      <Link href="/" className="brand" aria-label="RESON ホーム"><AudioLines size={28}/> <span>RESON</span></Link>
      <nav aria-label="メインメニュー">{nav.filter(item=>data.demoAccess!=="shared" || data.demoAllRoles || item.path!=="/messages").map(item=><Link key={item.path} href={item.path} aria-current={pathname===item.path?"page":undefined}><item.icon size={19}/><span>{item.label}</span></Link>)}
      {data.user?.role==="artist" && <Link href="/studio" aria-current={page==="studio"?"page":undefined}><Mic2 size={19}/> <span>スタジオ</span></Link>}
      {data.user?.role==="admin" && <Link href="/moderation" aria-current={page==="moderation"?"page":undefined}><ShieldCheck size={19}/> <span>運営</span></Link>}
      </nav>
      <div className="sidebar-scenes"><p>シーン</p>{scenes.map(item=><Link href={"/scene/"+item.id} key={item.id} aria-current={slug===item.id?"page":undefined}><span className="dot"/> {item.name}</Link>)}</div>
      <Link href="/about" className="sidebar-footer">RESONについて <ArrowUpRight size={14}/></Link>
    </aside>
    <div className="content">
      <header className="topbar">
        <Link href="/" className="brand mobile-brand" aria-label="RESON ホーム"><AudioLines size={23}/><span>RESON</span></Link>
        <form className="search" role="search" onSubmit={e=>{e.preventDefault();router.push("/discover"+(search.trim()?"?q="+encodeURIComponent(search.trim()):""));}}>
          <button type="submit" aria-label="検索"><Search size={18}/></button><input aria-label="アーティスト・曲・シーンを検索" placeholder="アーティスト、曲、シーンを検索" value={search} onChange={e=>setSearch(e.target.value)}/>
        </form>
        <Link className="account-button" href="/account"><CircleUserRound size={19}/><span>{data.user?.name ?? "ログイン"}</span></Link>
      </header>
      <main id="main" className={"main "+(!page?"home":"interior")}>
        {children}
        {notice && <div className="notice" role="alert">{notice}<button aria-label="閉じる" onClick={()=>setNotice("")}><X size={17}/></button></div>}
        {!page && <>
          <div className="home-top"><h1>音楽をみつける<span>.</span></h1><Link className="plain" href="/about"><span className="pill"><span className="dot"/> 無料βデモ</span></Link></div>
          <div className="hero" style={{backgroundImage:featured?.image?`linear-gradient(90deg, #11150ef5, #151b10d4 31%, #20281a2c 72%), url(${featured.image})`:undefined}}>
            <div className="hero-content"><p className="hero-label"><span className="dot"/> 奈良・大阪のインディーズ</p><h2>{featured?.name}</h2><p className="hero-desc">{featured?.bio}</p>
              <div className="buttons">{heroTrack && <button className="primary" onClick={()=>void play(heroTrack)}><Play size={16} fill="currentColor"/> {active?.id===heroTrack.id?(playing?"一時停止":"再生する"):"曲を聴く"}</button>}{featured && <Link className="secondary" href={artistPath(featured.id)}>バンドを見る <ArrowUpRight size={15}/></Link>}</div>
            </div>
          </div>
          <div className="home-columns"><section><div className="section-title"><div><p className="eyebrow"><ArrowDownRight size={15}/> バンドからバンドへ</p><h2>おすすめのバンド</h2></div><Link className="plain" href="/discover">すべて見る <ArrowRight size={16}/></Link></div>
            {artistGrid(data.recommendations.slice(0,3).map(row=>getArtist(row.to)).filter((a):a is Artist=>!!a))}
          </section><section><div className="section-title"><div><p className="eyebrow"><CalendarDays size={14}/> ライブ</p><h2>近日の予定</h2></div></div>{eventList(data.events.slice(0,2))}</section></div>
          <section className="section"><div className="section-title"><h2>シーンを探す</h2></div>{sceneList}</section>
        </>}
        {page==="discover" && <>
          <h1>みつける<span>.</span></h1>
          <div className="filters"><button aria-pressed={!filter} onClick={()=>setFilter("")}>すべて</button>{scenes.map(item=><button key={item.id} aria-pressed={filter===item.id} onClick={()=>setFilter(item.id)}>{item.name}</button>)}</div>
          {(()=>{
            const term=q.trim().normalize("NFKC").toLocaleLowerCase("ja");
            const match=(value:string)=>value.normalize("NFKC").toLocaleLowerCase("ja").includes(term);
            const matchedArtists=data.artists.filter(item=>(!filter || item.scene===filter) && match([item.name,item.genre,sceneName(item.scene),item.bio].join(" ")));
            const matchedTracks=data.tracks.filter(item=>(!filter || getArtist(item.artistId)?.scene===filter) && match(item.title+" "+getArtist(item.artistId)?.name));
            return <>{!matchedArtists.length && !matchedTracks.length && <p className="empty">一致するアーティストや曲がありません。検索語やシーンを変更してください。</p>}{matchedArtists.length>0 && <section className="section"><h2>アーティスト</h2>{artistGrid(matchedArtists)}</section>}{matchedTracks.length>0 && <section className="section"><h2>曲</h2>{songList(matchedTracks)}</section>}</>;
          })()}
          {!q && !filter && <section className="section"><h2>シーン</h2>{sceneList}</section>}
        </>}
        {page==="scene" && (()=>{const scene=scenes.find(item=>item.id===slug);return scene?<><Link href="/discover" className="plain">みつける <ChevronRight size={15}/></Link><h1>{scene.name}<span>.</span></h1><p className="lede">{scene.description}</p><section className="section"><h2>アーティスト</h2>{artistGrid(data.artists.filter(item=>item.scene===slug))}</section><section className="section"><h2>ライブ予定</h2>{eventList(data.events.filter(item=>item.artistIds.some(id=>getArtist(id)?.scene===slug)))}</section></>:<p className="empty">シーンが見つかりません。</p>;})()}
        {page==="artist" && (artist?<><Link className="plain" href={"/scene/"+artist.scene}>{sceneName(artist.scene)} <ChevronRight size={15}/></Link>
          <div className="profile"><Cover artist={artist}/><div><p className="eyebrow">{artist.genre}</p><h1>{artist.name}<span>.</span></h1><p className="lede">{artist.bio}</p><div className="buttons">
            <button className={data.follows.includes(artist.id)?"secondary":"primary"} onClick={()=>signedIn?void act("toggleFollow",{artistId:artist.id}):router.push("/account")} aria-pressed={data.follows.includes(artist.id)}><Heart size={17}/> {data.follows.includes(artist.id)?"フォロー中":"フォロー"}</button>
            {artist.links?.map(link=><a className="secondary" target="_blank" rel="noreferrer" key={link.url} href={link.url}>{link.label} <ArrowUpRight size={15}/></a>)}</div></div></div>
          <section className="section"><h2>曲</h2>{artistTracks.length?songList(artistTracks):<p className="empty">このアーティストはプロフィールで参加しています。</p>}</section>
          <section className="section"><h2>おすすめのバンド</h2>{data.recommendations.some(row=>row.from===slug)?recList(slug):<p className="empty">公開中の推薦はありません。</p>}</section>
          {data.recommendations.some(row=>row.to===slug) && <section className="section"><h2>推薦してくれたバンド</h2>{recList(slug,true)}</section>}
          {data.relations.some(row=>row.from===slug || row.to===slug) && <section className="section"><h2>バンドとの関係</h2><div className="relationship-list">{data.relations.filter(row=>row.from===slug || row.to===slug).map(row=>{const other=row.from===slug?row.to:row.from;return <Link key={row.id} href={artistPath(other)}>{getArtist(other)?.name ?? other}<span>{row.kind}</span></Link>;})}</div></section>}
          <section className="section"><h2>ライブ予定</h2>{eventList(data.events.filter(item=>item.artistIds.includes(slug)))}</section>
          {data.posts.some(item=>item.artistId===slug) && <section className="section"><h2>活動報告</h2>{data.posts.filter(item=>item.artistId===slug).map(item=><article className="post" key={item.id}><time>{day(item.date)}</time><p>{item.body}</p></article>)}</section>}
          <Support data={data} artist={artist} act={act}/>
          {signedIn && (data.demoAccess==="local" || data.demoAllRoles) && <details className="panel section"><summary>アーティストを通報する</summary><form className="fields" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;const reason=new FormData(form).get("reason");if(await act("report",{targetType:"artist",targetId:artist.id,reason})) form.reset();}}><label>通報理由<textarea name="reason" required maxLength={500}/></label><button className="secondary">通報を送る</button></form></details>}
        </>:<p className="empty">{loaded?"アーティストが見つかりません。":"アーティストを読み込んでいます。"}</p>)}
        {page==="following" && <><h1>フォロー<span>.</span></h1>{signedIn?<><section className="section"><h2>新着</h2>{data.posts.filter(item=>data.follows.includes(item.artistId)).map(item=><article className="post" key={item.id}><Link href={artistPath(item.artistId)}>{getArtist(item.artistId)?.name}</Link><time>{day(item.date)}</time><p>{item.body}</p></article>)}{songList(data.tracks.filter(item=>data.follows.includes(item.artistId)).slice(0,6))}{eventList(data.events.filter(item=>item.artistIds.some(id=>data.follows.includes(id))))}</section><section className="section"><h2>フォロー中</h2>{following.length?artistGrid(following):<p className="empty">フォロー中のアーティストがいません。<Link href="/discover">アーティストを探す</Link></p>}</section></>:<p className="empty"><Link href="/account">ログイン</Link>して好きなアーティストの新着をまとめて見られます。</p>}</>}
        {page==="report" && <Report data={data}/>}
        {page==="account" && <Account data={data} act={act}/>}
        {page==="messages" && <Inbox data={data} act={act}/>}
        {page==="studio" && <Studio data={data} act={act} onError={setNotice}/>}
        {page==="moderation" && <Moderation data={data} act={act}/>}
        {page==="about" && <><h1>RESONについて<span>.</span></h1><p className="lede">バンドの推薦をたどってインディーズ音楽に出会い、聴いた時間に応じてアーティストを支援するサービスです。</p><section className="section panel"><h2>無料βデモ</h2><p>架空のバンドと試聴音源で、推薦・フォロー・再生・分配を体験できます。分配は換金や譲渡ができないポイントで表示します。</p><p>投げ銭とメンバーシップは確認用の記録として保存されます。支払い手段や個人の情報を入力する必要はありません。</p></section><section className="section panel"><h2>会費と分配の考え方</h2><p>税抜会費から決済手数料と権利使用料を引いた残額の80%が分配原資です。各リスナーが聴いた有効再生時間の割合で分けます。</p><p>このデモに実際の会費売上や月次の費用公開データはありません。</p></section></>}
      </main>
    </div>
    <audio ref={audio} preload="none" onTimeUpdate={onProgress} onSeeked={()=>{playLog.current.last=audio.current?.currentTime??0;}} onPlay={()=>setPlaying(true)} onPause={()=>{setPlaying(false);flush(true);}} onEnded={()=>{setPlaying(false);flush(true);}}/>
    <div className="player" aria-label="プレイヤー">
      <div className="player-title"><Cover artist={active?getArtist(active.artistId):undefined}/><div><strong>{active?.title ?? "再生する曲を選ぶ"}</strong><small>{active?getArtist(active.artistId)?.name:"RESON プレイヤー"}</small></div></div>
      <div className="play-controls"><button aria-label={playing?"一時停止":"再生"} disabled={!active && !heroTrack} onClick={()=>{const track=active ?? heroTrack;if(track) void play(track);}}>{playing?<Pause size={18} fill="currentColor"/>:<Play size={18} fill="currentColor"/>}</button>
        <span>{time(position)}</span><input aria-label="再生位置" type="range" min="0" max={active?.duration ?? 0} step=".1" value={position} disabled={!active} onChange={e=>{if(audio.current){audio.current.currentTime=Number(e.target.value);playLog.current.last=Number(e.target.value);setPosition(Number(e.target.value));}}}/><span>{time(active?.duration ?? 0)}</span></div>
      <div className="volume"><Volume2 size={18}/><input aria-label="音量" type="range" min="0" max="1" step=".01" value={volume} onChange={e=>setVolume(Number(e.target.value))}/></div>
    </div>
  </div>;
}
