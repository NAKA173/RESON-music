import type { Plan } from '../types';
import { calculateTip, settleSupportPlus } from '../domain/finance';
import { all, one, run, transaction } from './db';
import { requireUser, type UserRow } from './auth';
import { accessiblePost, accessibleTrack, blocked, listeningSeconds, monthStart, n, s, type Row } from './catalog';
import { assertOrigin, entityId, int, isLocal, json, jsonBody, newId, now, rateLimit, requireThat, str, tags, visibility } from './http';

function toggle(table: 'likes' | 'follows' | 'post_likes', column: 'track_id' | 'target_user_id' | 'post_id', userId: string, targetId: string) {
  // Identifiers come exclusively from the fixed union above; all input values are bound parameters.
  const previous=one<Row>(`SELECT status FROM ${table} WHERE user_id=? AND ${column}=?`,userId,targetId);
  const active=!previous || s(previous,'status')!=='active';
  run(`INSERT INTO ${table}(user_id,${column},created_at,updated_at,status,deleted_at) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,${column}) DO UPDATE SET status=excluded.status,updated_at=excluded.updated_at,deleted_at=excluded.deleted_at`,userId,targetId,now(),now(),active?'active':'removed',active?null:now());
  return active;
}
function addNotification(userId: string, content: string) { run('INSERT INTO notifications(id,user_id,content,created_at,updated_at) VALUES(?,?,?,?,?)',newId('n'),userId,content,now(),now()); }
function ownArtist(user: UserRow): Row {
  const artist=one<Row>('SELECT * FROM artists WHERE user_id=? AND deleted_at IS NULL AND status IN (?,?)',user.id,'active','pending');
  requireThat(artist,403,'先にアーティスト登録を申請してください。'); return artist;
}
function idempotency(value: unknown) { const key=str(value,'重複防止キー',8,100); requireThat(/^[A-Za-z0-9_-]+$/.test(key),400,'重複防止キーが正しくありません。'); return key; }

function resettleSupportPlus(userId: string) {
  const entries=all<Row>('SELECT * FROM supports WHERE user_id=? AND plan=? AND kind=? AND status=? AND created_at>=? ORDER BY id',userId,'support_plus','tip','active',monthStart());
  const settlement=settleSupportPlus(entries.map(r=>({id:s(r,'id'),artistId:s(r,'artist_id'),amount:n(r,'amount')})));
  for(const allocation of settlement.allocations) {
    const byArtist=entries.filter(r=>s(r,'artist_id')===allocation.artistId);
    const apportioned=byArtist.map(r=>{
      const numerator=BigInt(n(r,'amount'))*BigInt(allocation.fee), denominator=BigInt(allocation.gross);
      return {row:r,fee:Number(numerator/denominator),remainder:numerator%denominator};
    }).sort((a,b)=>a.remainder===b.remainder?s(a.row,'id').localeCompare(s(b.row,'id')):a.remainder>b.remainder?-1:1);
    let remaining=allocation.fee-apportioned.reduce((sum,item)=>sum+item.fee,0);
    for(const item of apportioned) { const fee=item.fee+(remaining-->0?1:0); run('UPDATE supports SET fee=?,artist_amount=?,updated_at=? WHERE id=?',fee,n(item.row,'amount')-fee,now(),s(item.row,'id')); }
  }
  return settlement;
}

export function performAction(request: Request, user: UserRow, input: Record<string, unknown>): Record<string, unknown> {
  const type=str(input.type,'操作',1,40);
  return transaction(()=>{
    switch(type) {
      case 'like': {
        const track=accessibleTrack(entityId(input.trackId,'楽曲'),user);
        return {ok:true,liked:toggle('likes','track_id',user.id,s(track,'id'))};
      }
      case 'follow': {
        const artist=one<Row>('SELECT * FROM artists WHERE id=? AND status=? AND deleted_at IS NULL',entityId(input.artistId,'アーティスト'),'active');
        requireThat(artist && !blocked(user.id,s(artist,'user_id')),404,'アーティストが見つかりません。');
        requireThat(s(artist,'user_id')!==user.id,400,'自分自身はフォローできません。');
        return {ok:true,followed:toggle('follows','target_user_id',user.id,s(artist,'user_id'))};
      }
      case 'boost': {
        const track=accessibleTrack(entityId(input.trackId,'楽曲'),user);
        requireThat(s(track,'status')==='active',400,'審査待ちの楽曲には応援できません。');
        const count=Number(one<{count:number}>('SELECT COUNT(*) AS count FROM supports WHERE user_id=? AND kind=? AND amount=0 AND status=? AND created_at>=?',user.id,'boost','active',monthStart())?.count||0);
        requireThat(count<3,402,'今月の無料ブースト3回を使い切りました。追加ブーストの決済は未接続です。');
        run('INSERT INTO supports(id,user_id,artist_id,track_id,kind,amount,artist_amount,fee,plan,simulated,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',newId('b'),user.id,s(track,'artist_id'),s(track,'id'),'boost',0,0,0,user.plan,1,now(),now());
        return {ok:true,boostRemaining:2-count,simulated:true};
      }
      case 'tip': {
        requireThat(isLocal(request),503,'決済サービスは未接続です。実際の投げ銭はまだ受け付けていません。');
        const track=accessibleTrack(entityId(input.trackId,'楽曲'),user);
        requireThat(s(track,'status')==='active',400,'審査待ちの楽曲には応援できません。');
        const amount=int(input.amount,'応援額',100,100000), key=idempotency(input.idempotencyKey);
        const old=one<Row>('SELECT * FROM supports WHERE user_id=? AND idempotency_key=?',user.id,key);
        if(old) { requireThat(s(old,'track_id')===s(track,'id') && n(old,'amount')===amount && s(old,'kind')==='tip',409,'同じ重複防止キーを別の応援には使えません。'); return {ok:true,id:s(old,'id'),simulated:true,duplicate:true}; }
        const estimate=calculateTip(amount,user.plan), id=newId('tip');
        run('INSERT INTO supports(id,user_id,artist_id,track_id,kind,amount,artist_amount,fee,plan,simulated,idempotency_key,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',id,user.id,s(track,'artist_id'),s(track,'id'),'tip',amount,estimate.net,estimate.fee,user.plan,1,key,now(),now());
        if(user.plan==='support_plus') resettleSupportPlus(user.id);
        addNotification(s(track,'owner_id'),`「${s(track,'title')}」に${amount.toLocaleString('ja-JP')}円の応援体験が届きました。ローカルの記録で、実際の入金はありません。`);
        const saved=one<Row>('SELECT * FROM supports WHERE id=?',id)!;
        return {ok:true,id,simulated:true,amount,artistAmount:n(saved,'artist_amount'),message:'応援の体験を記録しました。請求・送金は発生していません。'};
      }
      case 'create_post': {
        const content=str(input.content,'投稿',1,1000), scope=visibility(input.visibility||'public');
        const trackId=input.trackId?entityId(input.trackId,'楽曲'):null;
        if(trackId) { const track=accessibleTrack(trackId,user); requireThat(s(track,'status')==='active' || scope==='private',400,'審査待ちの楽曲への投稿は非公開で保存してください。'); }
        const id=newId('p'); run('INSERT INTO posts(id,user_id,content,track_id,visibility,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',id,user.id,content,trackId,scope,now(),now()); return {ok:true,id};
      }
      case 'like_post': { const post=accessiblePost(entityId(input.postId,'投稿'),user); return {ok:true,liked:toggle('post_likes','post_id',user.id,s(post,'id'))}; }
      case 'comment': {
        const post=accessiblePost(entityId(input.postId,'投稿'),user), content=str(input.content,'コメント',1,500), id=newId('c');
        run('INSERT INTO comments(id,user_id,post_id,content,visibility,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',id,user.id,s(post,'id'),content,s(post,'visibility'),now(),now());
        if(s(post,'user_id')!==user.id) addNotification(s(post,'user_id'),`${user.display_name}さんがあなたの投稿にコメントしました。`);
        return {ok:true,id};
      }
      case 'create_playlist': {
        const name=str(input.name,'プレイリスト名',1,80),description=input.description?str(input.description,'説明',0,500):'',scope=visibility(input.visibility||'private',true),id=newId('pl');
        run('INSERT INTO playlists(id,user_id,name,description,visibility,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',id,user.id,name,description,scope,now(),now()); return {ok:true,id};
      }
      case 'playlist_add':
      case 'playlist_remove': {
        const playlistId=entityId(input.playlistId,'プレイリスト'), trackId=entityId(input.trackId,'楽曲');
        const playlist=one<Row>('SELECT * FROM playlists WHERE id=? AND status=? AND deleted_at IS NULL',playlistId,'active');
        requireThat(playlist && s(playlist,'user_id')===user.id,404,'編集できるプレイリストが見つかりません。');
        if(type==='playlist_add') {
          const track=accessibleTrack(trackId,user);
          requireThat(s(track,'status')==='active' || s(playlist,'visibility')==='private',400,'審査待ちの楽曲は非公開プレイリストに保存してください。');
          run('INSERT INTO playlist_tracks(playlist_id,track_id,position,created_at) VALUES(?,?,(SELECT COALESCE(MAX(position),-1)+1 FROM playlist_tracks WHERE playlist_id=?),?) ON CONFLICT(playlist_id,track_id) DO NOTHING',playlistId,trackId,playlistId,now());
        } else run('DELETE FROM playlist_tracks WHERE playlist_id=? AND track_id=?',playlistId,trackId);
        run('UPDATE playlists SET updated_at=? WHERE id=?',now(),playlistId); return {ok:true};
      }
      case 'update_profile': {
        const displayName=str(input.displayName,'表示名',1,50),bio=str(input.bio??'','プロフィール',0,1000),musicTags=tags(input.musicTags??[]);
        run('UPDATE users SET display_name=?,bio=?,music_tags=?,updated_at=? WHERE id=?',displayName,bio,JSON.stringify(musicTags),now(),user.id); return {ok:true};
      }
      case 'settings': { requireThat(typeof input.hideAi==='boolean',400,'表示設定が正しくありません。'); run('UPDATE users SET hide_ai=?,updated_at=? WHERE id=?',input.hideAi?1:0,now(),user.id); return {ok:true}; }
      case 'read_notifications': { run('UPDATE notifications SET read=1,updated_at=? WHERE user_id=? AND status=?',now(),user.id,'active'); return {ok:true}; }
      case 'block': {
        const target=entityId(input.userId,'ユーザー'); requireThat(target!==user.id && one('SELECT id FROM users WHERE id=? AND status=?',target,'active'),400,'ブロックするユーザーを確認してください。');
        const existing=one('SELECT 1 FROM blocks WHERE user_id=? AND target_user_id=?',user.id,target);
        if(existing) run('DELETE FROM blocks WHERE user_id=? AND target_user_id=?',user.id,target);
        else { run('INSERT INTO blocks(user_id,target_user_id,created_at) VALUES(?,?,?)',user.id,target,now()); run('UPDATE follows SET status=?,deleted_at=?,updated_at=? WHERE (user_id=? AND target_user_id=?) OR (user_id=? AND target_user_id=?)','removed',now(),now(),user.id,target,target,user.id); }
        return {ok:true,blocked:!existing};
      }
      case 'report': {
        const targetId=entityId(input.targetId,'通報対象'),reason=str(input.reason,'通報理由',5,1000),id=newId('report');
        const post=one<Row>('SELECT id FROM posts WHERE id=?',targetId),track=one<Row>('SELECT id FROM tracks WHERE id=?',targetId),targetUser=one<Row>('SELECT id FROM users WHERE id=? AND status=?',targetId,'active');
        requireThat(post||track||targetUser,404,'通報対象が見つかりません。');
        if(post) accessiblePost(targetId,user); if(track) accessibleTrack(targetId,user);
        run('INSERT INTO reports(id,user_id,target_id,reason,created_at) VALUES(?,?,?,?,?)',id,user.id,targetId,reason,now()); return {ok:true,id,message:'通報を記録しました。ローカル環境のため運営への外部通知は未接続です。'};
      }
      case 'artist_apply': {
        const name=str(input.name,'アーティスト名',1,80),bio=str(input.bio??'','紹介文',0,1500),location=str(input.location??'','活動拠点',0,80);
        requireThat(input.rightsAccepted===true,400,'権利者であることと、非独占的配信・分配・AI開示条件への同意が必要です。');
        requireThat(!one('SELECT id FROM artists WHERE user_id=? AND deleted_at IS NULL',user.id),409,'アーティストプロフィールは作成済みです。');
        const id=newId('a'),applicationId=newId('application');
        run('INSERT INTO artist_applications(id,user_id,name,bio,location,rights_accepted,created_at) VALUES(?,?,?,?,?,?,?)',applicationId,user.id,name,bio,location,1,now());
        run('INSERT INTO artists(id,user_id,name,slug,bio,location,cover,avatar,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',id,user.id,name,id,bio,location,'/artwork/t01.svg',user.avatar,'pending',now(),now());
        run('UPDATE users SET role=?,updated_at=? WHERE id=?','artist',now(),user.id);
        return {ok:true,id,applicationId,status:'pending',message:'申請を保存しました。審査・権利確認・登録料決済は未接続です。公開や審査済み認定は行っていません。'};
      }
      case 'student_apply': {
        const address=str(input.email,'学校メールアドレス',3,254).toLowerCase();
        requireThat(/^[^\s@]+@(?:[a-z0-9-]+\.)+ed\.jp$/.test(address),400,'学校メールの .ed.jp アドレスを入力してください。その他の学生証確認は未接続です。');
        const old=one<Row>('SELECT id FROM student_applications WHERE user_id=? AND status=?',user.id,'pending_connection');
        if(old) return {ok:true,id:s(old,'id'),status:'pending_connection',message:'学生認証は未接続です。申請済みの内容を保管しています。認証はまだ完了していません。'};
        const id=newId('student');run('INSERT INTO student_applications(id,user_id,email,created_at) VALUES(?,?,?,?)',id,user.id,address,now());
        return {ok:true,id,status:'pending_connection',verified:false,message:'学生認証の申請を保存しました。学校へのメール送信と認証は未接続のため、Studentプランにはまだ移行できません。'};
      }
      case 'payout': {
        const artist=ownArtist(user),amount=int(input.amount,'出金申請額',1000,10000000),key=idempotency(input.idempotencyKey);
        const old=one<Row>('SELECT * FROM payout_requests WHERE user_id=? AND idempotency_key=?',user.id,key);
        if(old) { requireThat(n(old,'amount')===amount,409,'同じ重複防止キーで申請額は変更できません。');return {ok:true,id:s(old,'id'),status:s(old,'status'),duplicate:true,payoutEnabled:false}; }
        requireThat(!one('SELECT id FROM payout_requests WHERE user_id=? AND status=?',user.id,'pending_connection'),409,'確認待ちの申請があります。送金・本人確認サービスへの接続後に確認が必要です。');
        const id=newId('payout');run('INSERT INTO payout_requests(id,user_id,artist_id,amount,idempotency_key,created_at) VALUES(?,?,?,?,?,?)',id,user.id,s(artist,'id'),amount,key,now());
        return {ok:true,id,status:'pending_connection',payoutEnabled:false,confirmedBalance:0,message:'出金の相談申請として保存しました。実入金・本人確認・残高審査・送金は未接続です。支払いの確定や残高の引き落としは行っていません。'};
      }
      case 'plan': {
        requireThat(isLocal(request),503,'定期決済は未接続です。プラン変更はまだ受け付けていません。');
        requireThat(['free','standard','student','support_plus'].includes(String(input.plan)),400,'プランを選択してください。');
        const target=input.plan as Plan; requireThat(target!=='student'||Boolean(user.student_verified),403,'Studentプランには学生認証が必要です。現在は申請保存まで対応しています。');
        const shifted=new Date(Date.now()+9*3600000),scheduledAt=new Date(Date.UTC(shifted.getUTCFullYear(),shifted.getUTCMonth()+1,1)-9*3600000).toISOString();
        run('UPDATE users SET scheduled_plan=?,scheduled_at=?,updated_at=? WHERE id=?',target===user.plan?null:target,target===user.plan?null:scheduledAt,now(),user.id);
        return {ok:true,simulated:true,scheduledPlan:target===user.plan?null:target,scheduledAt:target===user.plan?null:scheduledAt,message:target===user.plan?'プラン変更の予約を解除しました。':'翌月からの体験プラン変更を予約しました。実際の請求は発生しません。'};
      }
      case 'playback_start': {
        const track=accessibleTrack(entityId(input.trackId,'楽曲'),user);
        requireThat(user.plan!=='free'||listeningSeconds(user.id)<15*3600,402,'Freeプランの今月の再生上限15時間に達しました。');
        run('UPDATE playback_sessions SET closed=1 WHERE user_id=? AND closed=0',user.id);
        const id=newId('play'),time=Date.now();
        run('INSERT INTO playback_sessions(id,user_id,track_id,plan,started_ms,last_ping_ms) VALUES(?,?,?,?,?,?)',id,user.id,s(track,'id'),user.plan,time,time);
        return {ok:true,sessionId:id};
      }
      case 'playback_progress': {
        const id=entityId(input.sessionId,'再生記録');
        const session=one<Row>('SELECT * FROM playback_sessions WHERE id=? AND user_id=?',id,user.id);
        requireThat(session && !n(session,'closed'),404,'再生記録が見つかりません。曲を再生し直してください。');
        const track=accessibleTrack(s(session,'track_id'),user);
        requireThat(typeof input.seconds==='number' && Number.isFinite(input.seconds) && input.seconds>=0 && input.seconds<=24*3600,400,'再生秒数を確認してください。');
        requireThat(input.completed===undefined || typeof input.completed==='boolean',400,'完聴情報を確認してください。');
        const time=Date.now(),accepted=n(session,'accepted_seconds'),duration=n(track,'duration');
        // Each heartbeat earns only elapsed server time (max 30s), never the browser's seek position.
        const budget=user.plan==='free'?Math.max(0,15*3600-listeningSeconds(user.id)):Infinity;
        const delta=Math.max(0,Math.min(input.seconds-accepted,(time-n(session,'last_ping_ms'))/1000,30,duration-accepted,budget));
        const total=accepted+delta,complete=Boolean(input.completed && total>=duration-0.25 && input.seconds>=duration-0.25);
        run('UPDATE playback_sessions SET accepted_seconds=?,last_ping_ms=?,completed=?,closed=? WHERE id=?',total,time,complete?1:n(session,'completed'),complete||budget<=delta?1:0,id);
        if(delta>0 || complete) run('INSERT INTO listening_events(session_id,user_id,track_id,delta_seconds,total_seconds,completed,plan,created_at) VALUES(?,?,?,?,?,?,?,?)',id,user.id,s(track,'id'),delta,total,complete?1:0,user.plan,now());
        return {ok:true,acceptedSeconds:total,completed:complete,remainingSeconds:user.plan==='free'?Math.max(0,budget-delta):null};
      }
      default: requireThat(false,400,'この操作は利用できません。');
    }
  });
}

export async function actionRequest(request: Request): Promise<Response> {
  assertOrigin(request); const user=requireUser(request); rateLimit(`actions:${user.id}`,180);
  const input=await jsonBody(request);
  if(input.type==='playback_start') rateLimit(`starts:${user.id}`,20);
  if(input.type==='create_post'||input.type==='comment'||input.type==='report') rateLimit(`content:${user.id}`,20);
  return json(performAction(request,user,input));
}
