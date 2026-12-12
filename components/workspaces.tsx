"use client";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowUpRight, Headphones, Heart, LockKeyhole, MessageCircle, ShieldCheck } from "lucide-react";
import { scenes, tracks as sampleTracks, type Artist } from "@/lib/catalog";
import { type Act, type Snapshot, day } from "./contracts";

const values = (form:HTMLFormElement) => Object.fromEntries(new FormData(form));
const login = <Link href="/account">アカウント画面を開く</Link>;
function Field({name,label,type="text",required=true,maxLength=140,defaultValue}:{name:string;label:string;type?:string;required?:boolean;maxLength?:number;defaultValue?:string}) {
  return <label>{label}<input name={name} type={type} required={required} maxLength={maxLength} defaultValue={defaultValue}/></label>;
}
function ActionForm({children,submit,onSubmit,reset=true}:{children:ReactNode;submit:string;onSubmit:(form:HTMLFormElement)=>Promise<boolean>;reset?:boolean}) {
  const [pending,setPending]=useState(false);
  const [success,setSuccess]=useState(false);
  async function send(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form=e.currentTarget;
    setPending(true);setSuccess(false);
    try { if(await onSubmit(form)) {if(reset) form.reset();setSuccess(true);} }
    finally{setPending(false);}
  }
  return <form className="fields" onSubmit={send}>
    <fieldset disabled={pending}>{children}<button className="primary" type="submit">{pending?"処理中…":submit}</button></fieldset>
    {success && <p role="status" className="success">保存しました。</p>}
  </form>;
}
function Panel({title,children}:{title:string;children:ReactNode}) {return <section className="panel section"><h2>{title}</h2>{children}</section>;}

export function Account({data,act}:{data:Snapshot;act:Act}) {
  const [mode,setMode]=useState<"login"|"register">("login");
  const demoButtons = <div className="demo-buttons">
    <button className="primary" onClick={()=>void act("demo",{role:"listener"})}><Headphones size={17}/> リスナーで入る</button>
    {(data.demoAccess==="local" || data.demoAllRoles) && <>
      {data.artists.slice(0,2).map(artist=><button key={artist.id} className="secondary" onClick={()=>void act("demo",{role:"artist",artistId:artist.id})}>{artist.name}で入る</button>)}
      <button className="secondary" onClick={()=>void act("demo",{role:"admin"})}><ShieldCheck size={17}/> 運営で入る</button>
    </>}
  </div>;
  if(data.user) return <><h1>アカウント<span>.</span></h1><Panel title={data.user.name}><p>{({listener:"リスナー",artist:"アーティスト",admin:"運営"})[data.user.role]}</p>
    <div className="buttons">{data.user.role==="artist" && <Link className="primary" href="/studio">スタジオを開く</Link>}{data.user.role==="admin" && <Link className="primary" href="/moderation">運営画面を開く</Link>}<button className="secondary" onClick={()=>void act("logout")}>ログアウト</button></div></Panel>
    {data.demoAllRoles && <Panel title="デモアカウントを切り替える">{demoButtons}</Panel>}
    {data.support.records.some(item=>item.own) && <Panel title="支援の記録">{data.support.records.filter(item=>item.own).map(item=><p key={item.id}>{data.artists.find(artist=>artist.id===item.artistId)?.name} · {item.kind==="tip"?"投げ銭":"メンバーシップ"} · {item.amount.toLocaleString()}円（模擬）</p>)}</Panel>}</>;
  if(data.demoAccess==="shared") return <><h1>アカウント<span>.</span></h1><Panel title="共有デモ"><p>{data.demoAllRoles ? "同じブラウザーでアカウントを切り替えると、登録した曲の審査やDMのやり取りを試せます。" : "登録なしで、曲の試聴、フォロー、ポイントの分配を体験できます。"}</p>{demoButtons}</Panel></>;
  if(!data.demoAccess) return <><h1>アカウント<span>.</span></h1><p className="empty">利用できるログイン方法を確認しています。</p></>;
  return <><h1>アカウント<span>.</span></h1><p className="lede">フォロー、再生の記録、メッセージを使うにはログインしてください。</p>
    <div className="work-grid"><Panel title="デモアカウント"><p>架空のアカウントに切り替えて、リスナー・アーティスト・運営の操作を試せます。</p>{demoButtons}</Panel><Panel title={mode==="login"?"ログイン":"アカウントを作成"}>
      <div className="filters"><button type="button" aria-pressed={mode==="login"} onClick={()=>setMode("login")}>ログイン</button><button type="button" aria-pressed={mode==="register"} onClick={()=>setMode("register")}>新規登録</button></div>
      <ActionForm key={mode} submit={mode==="login"?"ログイン":"登録する"} onSubmit={async form=>!!await act(mode,values(form))}>
        {mode==="register" && <><Field label="表示名" name="name" maxLength={70}/><Field label="生年月日" name="birthDate" type="date"/><label>アカウントの種類<select name="role"><option value="listener">リスナー</option><option value="artist">アーティスト</option></select></label></>}
        <Field name="email" label="メールアドレス" type="email" maxLength={250}/>
        <label>パスワード<input name="password" type="password" minLength={8} maxLength={128} required autoComplete={mode==="login"?"current-password":"new-password"}/></label>
      </ActionForm></Panel></div>
  </>;
}

export function Report({data}:{data:Snapshot}) {
  const [selected,setSelected]=useState("");
  const [historical,setHistorical]=useState<Snapshot["report"]>(null);
  const [error,setError]=useState("");
  const report=selected ? historical : data.report;
  async function select(month:string) {
    setSelected(month);setHistorical(null);setError("");
    if(!month) return;
    try {
      const response=await fetch("/api/reson?month="+encodeURIComponent(month),{cache:"no-store"});
      if(!response.ok) throw new Error();
      const snapshot:Snapshot=await response.json();
      setHistorical(snapshot.report);
    } catch {setError("レポートを取得できませんでした。");}
  }
  return <><h1>分配レポート<span>.</span></h1>{!data.user?<p className="empty">自分が聴いた曲への分配を見るには、ログインしてください。 {login}</p>:<>
    <p className="lede">1回30秒以上聴いた曲を集計し、各アーティストに再生時間の割合で割り振ります。</p>
    {!!data.reportsAvailable?.length && <label className="month">対象月<select value={selected} onChange={e=>void select(e.target.value)}><option value="">今月</option>{data.reportsAvailable.filter(month=>month!==data.report?.month).map(month=><option key={month}>{month}</option>)}</select></label>}
    {error && <p role="alert">{error}</p>}{selected && !report && !error && <p>レポートを読み込んでいます。</p>}
    {report && <>
      <div className="metrics"><div><span>対象月</span><strong>{report.month}</strong></div><div><span>分配原資</span><strong>{report.budget ?? report.total} <small>pt</small></strong></div><div><span>有効再生時間</span><strong>{Math.floor(report.seconds/60)}<small>分</small> {report.seconds%60}<small>秒</small></strong></div></div>
      <Panel title="ポイントの行き先">{!report.lines.length?<p>有効再生の記録がありません。今月の配分先は新人支援の基金です。</p>:<div className="report-lines">{report.lines.map(line=><div key={line.artistId}><Link href={"/artist/"+line.artistId}>{data.artists.find(item=>item.id===line.artistId)?.name ?? line.artistId}</Link><meter min="0" max={report.seconds} value={line.seconds} aria-label="再生時間の割合"/><strong>{line.amount} pt{line.held? `（うち保留 ${line.held} pt）`:""}</strong></div>)}</div>}
      <p>新人支援の基金 {report.fund} pt</p><p className="muted">ポイントは換金や譲渡ができません。計算ルール {report.version}</p></Panel>
    </>}
  </>}</>;
}

export function Studio({data,act,onError}:{data:Snapshot;act:Act;onError:(message:string)=>void}) {
  const artist=data.artists.find(item=>item.id===data.user?.artistId);
  const otherArtists=data.artists.filter(item=>item.id!==artist?.id);
  const [recommendTo,setRecommendTo]=useState("");
  if(data.user?.role!=="artist") return <><h1>スタジオ<span>.</span></h1><p className="empty">アーティストアカウントで利用できます。 {login}</p></>;
  const publish=async(form:HTMLFormElement)=>{
    const input=new FormData(form);
    const rights=Object.fromEntries(["directRights","noExclusiveRights","consent","notifyOfChanges","acceptLiability"].map(key=>[key,input.get(key)==="on"]));
    const fields={title:input.get("title"),rights,ai:input.get("ai")==="on",guardianEmail:input.get("guardianEmail") ?? ""};
    if(data.demoAccess==="shared") return !!await act("submitTrack",{...fields,sampleTrackId:input.get("sampleTrackId")});
    const audio=input.get("audio");
    if(!(audio instanceof File) || !audio.size) return false;
    try {
      const response=await fetch("/api/media",{method:"POST",body:audio});
      const result=await response.json();
      if(!response.ok) {onError(result.error ?? "音源を登録できませんでした。"); return false;}
      return !!await act("submitTrack",{...fields,fileKey:result.fileKey});
    } catch {onError("音源を送信できませんでした。接続を確認して再試行してください。");return false;}
  };
  const targetOptions=<><option value="">選んでください</option>{otherArtists.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</>;
  return <><h1>スタジオ<span>.</span></h1><p className="lede">{artist?.name ?? "プロフィールを作ると、楽曲がなくてもシーンに参加できます。"}</p>
    {artist && <div className="buttons"><Link className="plain" href={"/artist/"+artist.id}>公開ページを見る <ArrowUpRight size={16}/></Link>{data.demoAccess==="local" && <a href="/api/reson?export=artist" className="secondary" download>活動データを書き出す</a>}</div>}
    {data.artistReport && <Panel title="今月の受け取り"><p>{data.artistReport.listeners}人 · {data.artistReport.points} pt{data.artistReport.held>0?" · 保留 "+data.artistReport.held+" pt":""}</p><p className="muted">換金できない仮想ポイントの集計です。</p>{data.artistReport.tracks.map(track=><p key={track.trackId}>{track.title} · {track.listeners}人 · {track.seconds}秒</p>)}</Panel>}
    <div className="work-grid">
      <Panel title="プロフィール"><ActionForm key={artist?.id ?? "new"} submit={artist?"プロフィールを保存":"ページを作成"} onSubmit={async form=>!!await act(artist?"updateArtist":"createArtist",values(form))} reset={false}>
        <Field label="アーティスト名" name="name" maxLength={70} defaultValue={artist?.name}/>
        <label>シーン<select name="scene" defaultValue={artist?.scene}>{scenes.map(scene=><option key={scene.id} value={scene.id}>{scene.name}</option>)}</select></label>
        <Field label="ジャンル" name="genre" maxLength={80} defaultValue={artist?.genre}/>
        <label>プロフィール<textarea name="bio" maxLength={800} defaultValue={artist?.bio}/></label>
        <Field label="公式リンク（任意）" name="url" type="url" required={false} maxLength={800} defaultValue={artist?.links?.[0]?.url}/>
      </ActionForm></Panel>
      {artist && <>
        <Panel title="楽曲を審査に出す"><ActionForm submit="楽曲を登録する" onSubmit={publish}>
          <Field name="title" label="曲名"/>{data.demoAccess==="shared"
            ? <label>デモ用のサンプル音源<select name="sampleTrackId" required><option value="">選んでください</option>{sampleTracks.map(track=><option value={track.id} key={track.id}>{track.title}</option>)}</select></label>
            : <label>音源（PCM WAV、20 MB以下）<input required name="audio" type="file" accept=".wav,audio/wav"/></label>}
          {[
            ["directRights","作詞・作曲・原盤・演奏の配信を許諾する権利があります"],
            ["noExclusiveRights","管理団体・出版管理への委託、譲渡、独占許諾がありません"],
            ["consent","共作者とバンドメンバー全員の同意があります"],
            ["notifyOfChanges","権利関係が変わった場合は速やかに知らせます"],
            ["acceptLiability","虚偽の申告による損害は責任のある範囲で補償します"],
          ].map(([name,label])=><label className="check" key={name}><input type="checkbox" name={name} required/>{label}</label>)}
          <label className="check"><input type="checkbox" name="ai"/>AI生成曲</label>
          {data.user.minor && <Field label="保護者のメールアドレス" name="guardianEmail" type="email"/>}
        </ActionForm>{data.library.tracks.map(item=><p className="small-row" key={item.id}>{item.title}<span>{{approved:"公開中",pending:"審査待ち",held:"保留中",rejected:"非承認"}[item.status??""] ?? item.status}</span></p>)}</Panel>
        <Panel title="バンドを推薦"><p className="muted">推薦先と理由は公開プロフィールに表示されます。</p><ActionForm submit="推薦を公開" onSubmit={async form=>{const ok=!!await act("recommend",values(form));if(ok)setRecommendTo("");return ok;}}>
          <label>推薦先<select required name="to" value={recommendTo} onChange={e=>setRecommendTo(e.target.value)}>{targetOptions}</select></label>
          <label>理由<select name="reason"><option>共演した</option><option>影響を受けた</option><option>単純に好き</option></select></label>
          <label>コメント（任意）<textarea name="comment" maxLength={140}/></label>
          <label>おすすめの曲（任意）<select name="trackId"><option value="">選ばない</option>{data.tracks.filter(item=>item.artistId===recommendTo).map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        </ActionForm></Panel>
        <Panel title="関係性を登録"><ActionForm submit="関係性を公開" onSubmit={async form=>!!await act("relate",values(form))}><label>相手のバンド<select required name="to">{targetOptions}</select></label><label>関係<select name="kind"><option>共演した</option><option>影響を受けた</option><option>一緒にやりたい</option></select></label></ActionForm></Panel>
        <Panel title="活動報告"><ActionForm submit="活動報告を投稿" onSubmit={async form=>!!await act("post",values(form))}><label>内容<textarea required name="body" maxLength={500}/></label><label>公開範囲<select name="visibility"><option value="followers">フォロワーのみ</option><option value="public">全体に公開</option></select></label></ActionForm></Panel>
        <Panel title="ライブ予定"><ActionForm submit="ライブを登録" onSubmit={async form=>{const fd=new FormData(form);return !!await act("event",{...Object.fromEntries(fd),date:String(fd.get("date"))+":00+09:00",artistIds:fd.getAll("artistIds")});}}>
          <Field label="イベント名" name="title"/><Field label="会場" name="venue"/><Field label="開催日時（日本時間）" name="date" type="datetime-local"/>
          <label>共演するバンド（任意。複数選択可）<select name="artistIds" multiple>{otherArtists.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><Field label="外部の詳細リンク（任意）" name="url" type="url" required={false}/>
        </ActionForm></Panel>
        <Panel title="メンバーシップ"><ActionForm submit="プランを追加" onSubmit={async form=>!!await act("createOffer",values(form))}><Field label="プラン名" name="name"/><label>プランの説明<textarea name="description" maxLength={600}/></label><label>月額（0円または150円以上）<input name="price" type="number" min="0" max="100000" required/></label></ActionForm>
        {data.support.offers.filter(item=>item.artistId===artist.id).map(item=><p className="small-row" key={item.id}>{item.name}<span>{item.price.toLocaleString()}円</span></p>)}</Panel>
      </>}
    </div>
  </>;
}

export function Inbox({data,act}:{data:Snapshot;act:Act}) {
  const [threadId,setThreadId]=useState("");
  const [recipientId,setRecipientId]=useState("");
  const user=data.user;
  const thread=data.threads.find(item=>item.id===threadId) ?? data.threads[0];
  const contact=(id:string)=>data.contacts.find(item=>item.id===id)?.name ?? "利用者";
  const peer=thread && (thread.requesterId===user?.id?thread.recipientId:thread.requesterId);
  if(data.demoAccess==="shared" && !data.demoAllRoles) return <><h1>メッセージ<span>.</span></h1><p className="empty">メッセージはアーティストが使えるデモで体験できます。</p></>;
  return <><h1>メッセージ<span>.</span></h1>{!user?<p className="empty">メッセージを使うには、ログインしてください。 {login}</p>:<>
    {user.minor && <p className="notice"><LockKeyhole size={17}/> 会ったことのない相手に連絡先や学校名を伝える前に、信頼できる大人に相談してください。</p>}
    <div className="work-grid"><section className="panel section"><h2>会話</h2>{data.threads.map(item=><button className="thread-button" key={item.id} aria-pressed={thread?.id===item.id} onClick={()=>setThreadId(item.id)}><MessageCircle size={17}/>{contact(item.requesterId===user.id?item.recipientId:item.requesterId)}<small>{{pending:"承認待ち",accepted:"会話中",rejected:"拒否済み"}[item.status]}</small></button>)}
      {!data.threads.length && <p>会話はまだありません。</p>}
      {user.role!=="admin" && <><h3>リクエストを送る</h3><ActionForm submit="リクエストを送る" onSubmit={async form=>!!await act("requestDm",values(form))}><label>相手<select name="recipientId" required value={recipientId} onChange={e=>setRecipientId(e.target.value)}><option value="">選んでください</option>{data.contacts.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>最初のメッセージ<textarea name="body" required maxLength={1000}/></label></ActionForm>
      {recipientId && <div className="buttons"><button className="secondary" onClick={()=>void act("toggleContactFollow",{userId:recipientId})}>{data.contacts.find(item=>item.id===recipientId)?.following?"人物フォローを解除":"人物をフォロー"}</button></div>}</>}
    </section><section className="panel section"><h2>{peer?contact(peer):"メッセージ内容"}</h2>
      {!thread && <p>会話を選ぶと、内容が表示されます。</p>}
      {thread && <>
        {thread.messages.map(message=><article className="message" key={message.id}><strong>{message.userId===user.id?"自分":contact(message.userId)}</strong> <time>{day(message.date)}</time><p>{message.hidden?"通報を確認しています。":message.body}</p>
          {!message.hidden && message.userId!==user.id && <details><summary>通報</summary><ActionForm submit="通報を送る" onSubmit={async form=>!!await act("report",{targetType:"message",targetId:message.id,...values(form)})}><Field label="通報理由" name="reason" maxLength={500}/></ActionForm></details>}
        </article>)}
        {thread.status==="pending" && thread.recipientId===user.id && <div className="buttons"><button className="primary" onClick={()=>void act("respondDm",{threadId:thread.id,accept:true})}>承認する</button><button className="secondary" onClick={()=>void act("respondDm",{threadId:thread.id,accept:false})}>拒否する</button></div>}
        {thread.status==="accepted" && <ActionForm key={thread.id} submit="メッセージを送信" onSubmit={async form=>!!await act("sendDm",{threadId:thread.id,...values(form)})}><label>返信<textarea name="body" required maxLength={1000}/></label></ActionForm>}
        {peer && <button className="secondary" onClick={()=>void act("block",{userId:peer})}>相手をブロック</button>}
      </>}
    </section></div>
    <Panel title="受信設定"><ActionForm key={String(user.dmFromListeners)+String(user.showReadReceipts)} submit="設定を保存" reset={false} onSubmit={async form=>{const fd=new FormData(form);return !!await act("setDmPreferences",{dmFromListeners:fd.has("direct"),showReadReceipts:fd.has("receipts")});}}>
      {user.role==="artist" && <label className="check"><input type="checkbox" name="direct" defaultChecked={user.dmFromListeners}/> リスナーからのリクエストを受け取る</label>}
      <label className="check"><input type="checkbox" name="receipts" defaultChecked={user.showReadReceipts}/> 既読表示を許可する</label>
    </ActionForm>{data.library.blocks.map(id=><button className="secondary" key={id} onClick={()=>void act("unblock",{userId:id})}>{contact(id)}のブロックを解除</button>)}</Panel>
  </>}</>;
}

export function Support({data,artist,act}:{data:Snapshot;artist:Artist;act:Act}) {
  const offers=data.support.offers.filter(item=>item.artistId===artist.id);
  if(data.user?.artistId===artist.id || data.user?.role==="admin") return null;
  return <Panel title="このアーティストを支援"><p className="muted">デモでは確認用の支援記録を作成します。</p>{!data.user ? login : <>
    <ActionForm submit="投げ銭を試す" onSubmit={async form=>!!await act("support",{artistId:artist.id,kind:"tip",amount:Number(values(form).amount)})}><label>金額（円）<input name="amount" type="number" min="100" max="100000" required defaultValue="100" list="tip-values"/><datalist id="tip-values"><option value="100"/><option value="500"/></datalist></label></ActionForm>
    {offers.map(item=>{const joined=data.support.memberships?.find(record=>record.offerId===item.id);return <article className="offer" key={item.id}><h3><Heart size={16}/> {item.name}</h3><p>{item.description}</p><p>{item.price===0?"無料":item.price.toLocaleString()+"円／月"}</p><button className="secondary" onClick={()=>void (joined ? act("cancelMembership",{recordId:joined.id}) : act("support",{artistId:artist.id,kind:"membership",offerId:item.id}))}>{joined?"メンバーシップを解除":"参加を試す"}</button>{joined && <p role="status">参加中（デモ）</p>}</article>;})}
  </>}</Panel>;
}

export function Moderation({data,act}:{data:Snapshot;act:Act}) {
  if(data.user?.role!=="admin") return <><h1>運営<span>.</span></h1><p className="empty">運営アカウントで利用できます。 {login}</p></>;
  return <><h1>運営<span>.</span></h1>{data.analytics && <Panel title={data.analytics.month+"の活動"}><div className="metrics"><div><span>月間アクティブリスナー</span><strong>{data.analytics.monthlyActiveListeners}人</strong></div><div><span>推薦経由の発見</span><strong>{data.analytics.recommendationDiscoveries}組</strong></div><div><span>シーン間の移動</span><strong>{data.analytics.crossSceneListeners}人</strong></div></div><p>推薦したバンド {data.analytics.artistsRecommending}／{data.analytics.registeredArtists}組 · DMを始めたバンド {data.analytics.artistDmPairs}組</p></Panel>}<div className="work-grid">
    <Panel title="通報">{!data.moderation.reports.length && <p>通報はありません。</p>}{data.moderation.reports.map(item=><article className="post" key={item.id}><strong>{item.minorInvolved?"未成年関連 · ":""}{item.targetType==="message"?"メッセージ":item.targetType==="track"?"楽曲":"アーティスト"}</strong><p>{item.reason}</p>{item.body && <blockquote>{item.body}</blockquote>}{item.status==="pending"?<button className="secondary" onClick={()=>void act("resolveReport",{reportId:item.id})}>対応済みにする</button>:<small>対応済み</small>}</article>)}</Panel>
    <Panel title="楽曲・権利審査">{!data.moderation.tracks.length && <p>審査対象の楽曲はありません。</p>}{data.moderation.tracks.map(track=><article className="post" key={track.id}><strong>{track.title}</strong><p>{{approved:"公開中",pending:"審査待ち",held:"保留中",rejected:"非承認"}[track.status??""] ?? track.status}</p><div className="buttons">{[["approve","承認する"],["hold","非公開にして保留"],["reject","承認しない"]].map(([decision,label])=><button className="secondary" key={decision} onClick={()=>void act("reviewTrack",{trackId:track.id,decision})}>{label}</button>)}</div></article>)}</Panel>
  </div></>;
}
