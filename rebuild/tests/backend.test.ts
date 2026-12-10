import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import test from 'node:test';
import { bootstrap, playlistDetail } from '../src/server/catalog';
import { authAction, SESSION_COOKIE, verifyEmail, viewer } from '../src/server/auth';
import { actionRequest } from '../src/server/actions';
import { audioResponse, inspectAudio, synthesizeWav, uploadRequest } from '../src/server/audio';
import { all, closeDatabases, one, run, dataDirectory } from '../src/server/db';
import { api, now } from '../src/server/http';
import { reportRequest } from '../src/server/report';

const ORIGIN='http://127.0.0.1:3200';
const testDirectory=path.resolve('.data',`test-${randomUUID()}`);
process.env.RESON_DATA_DIR=testDirectory;
process.env.RESON_LOCAL_MODE='true';
function request(route:string,body?:Record<string,unknown>,cookie='',origin:string|null=ORIGIN) {
  return new Request(ORIGIN+route,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(origin?{Origin:origin}:{}),...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
}
function session(response:Response) { return response.headers.get('set-cookie')!.split(';')[0]; }
async function auth(action:string,body:Record<string,unknown>,cookie='',origin:string|null=ORIGIN) { return api(()=>authAction(request(`/api/auth/${action}`,body,cookie,origin),action)); }
async function action(body:Record<string,unknown>,cookie='',origin:string|null=ORIGIN) { return api(()=>actionRequest(request('/api/actions',body,cookie,origin))); }
async function upload(cookie:string,data:Buffer=synthesizeWav('test',2),overrides:Record<string,string>={},mime='audio/wav') {
  const form=new FormData();form.set('title','非公開のテスト曲');form.set('genre','Ambient');form.set('tags','静かな朝,試作');form.set('isAi','false');form.set('rightsAccepted','true');
  for(const [key,value] of Object.entries(overrides))form.set(key,value);
  form.set('audio',new File([new Uint8Array(data)],'original.wav',{type:mime}));
  return api(()=>uploadRequest(new Request(ORIGIN+'/api/upload',{method:'POST',headers:{Origin:ORIGIN,Cookie:cookie},body:form})));
}

test('独立RESONバックエンドの統合と安全境界',async t=>{
  t.after(()=>{closeDatabases();});
  let demo='',listener='',listenerId='';
  await t.test('匿名カタログとデータ分離',()=>{
    const result=bootstrap(request('/api/bootstrap'));assert.equal(result.user,null);assert.equal(result.artists.length,6);assert.equal(result.tracks.length,12);assert.equal(result.tracks[0].title,'水面の向こう');assert.equal(result.supports.length,0);assert.equal(result.inviteCode,null);assert.equal(result.catalogIsFictional,true);assert.equal(dataDirectory(),testDirectory);
  });
  await t.test('同一Origin必須と未ログイン拒否',async()=>{
    assert.equal((await auth('demo',{},'',null)).status,403);assert.equal((await auth('demo',{},'','https://other.example')).status,403);assert.equal((await action({type:'like',trackId:'t01'})).status,401);
  });
  await t.test('実HTTPのループバックホストを復元し別オリジンを拒否', async () => {
    const post = (origin: string) => new Request('http://localhost:3200/api/auth/demo', {
      method: 'POST', headers: { Host: '127.0.0.1:3200', Origin: origin, 'Content-Type': 'application/json' }, body: '{}',
    });
    assert.equal((await api(() => authAction(post(ORIGIN), 'demo'))).status, 200);
    assert.equal((await api(() => authAction(post('http://localhost:3200'), 'demo'))).status, 403);
  });
  await t.test('明示デモログインとHTTPOnlyセッション',async()=>{
    const response=await auth('demo',{});assert.equal(response.status,200);assert.match(response.headers.get('set-cookie')!,/HttpOnly/);assert.match(response.headers.get('set-cookie')!,/SameSite=Lax/);demo=session(response);
    assert.equal(bootstrap(request('/api/bootstrap',undefined,demo)).user?.role,'artist');assert.equal(viewer(request('/',undefined,demo))?.id,'u_demo');
    const token=demo.split('=')[1];assert.equal(one('SELECT token_hash FROM sessions WHERE token_hash=?',token),undefined);
  });
  await t.test('いいね・フォローの永続化と自己フォロー拒否',async()=>{
    assert.equal((await action({type:'like',trackId:'t02'},demo)).status,200);closeDatabases();assert.ok(bootstrap(request('/api/bootstrap',undefined,demo)).likes.includes('t02'));
    assert.equal((await action({type:'like',trackId:'t02'},demo)).status,200);assert.ok(!bootstrap(request('/api/bootstrap',undefined,demo)).likes.includes('t02'));
    assert.equal((await action({type:'follow',artistId:'a02'},demo)).status,200);assert.ok(bootstrap(request('/api/bootstrap',undefined,demo)).following.includes('a02'));assert.equal((await action({type:'follow',artistId:'a01'},demo)).status,400);
  });
  await t.test('登録・ローカル確認・トークン使い捨て・パスワード認証',async()=>{
    const registration=await auth('register',{displayName:'テストリスナー',email:'listener@example.test',password:'test-password-123'});const body=await registration.json();assert.equal(body.emailEnabled,false);assert.equal(body.user,null);assert.match(body.verifyUrl,/\/api\/auth\/verify\?token=/);
    assert.equal((await auth('login',{email:'listener@example.test',password:'test-password-123'})).status,403);
    const verified=await api(()=>verifyEmail(new Request(body.verifyUrl)));assert.equal(verified.status,303);listener=session(verified);listenerId=viewer(request('/',undefined,listener))!.id;
    assert.equal((await api(()=>verifyEmail(new Request(body.verifyUrl)))).status,400);
    assert.equal((await auth('login',{email:'listener@example.test',password:'wrong-password-123'})).status,401);
    assert.equal((await auth('login',{email:'listener@example.test',password:'test-password-123'})).status,200);
    const stored=one<{password_hash:string}>('SELECT password_hash FROM users WHERE id=?',listenerId)!.password_hash;assert.ok(!stored.includes('test-password'));assert.match(stored,/^[a-f0-9]{32}:[a-f0-9]{128}$/);
  });
  await t.test('privateとfollowersの投稿・コメントをサーバーで制御',async()=>{
    const privatePost=await (await action({type:'create_post',content:'本人限定の記録',visibility:'private'},demo)).json();
    assert.ok(!bootstrap(request('/api/bootstrap',undefined,listener)).posts.some(p=>p.id===privatePost.id));assert.equal((await action({type:'comment',postId:privatePost.id,content:'見えてはいけない'},listener)).status,404);
    const followersPost=await (await action({type:'create_post',content:'フォロワーへの便り',visibility:'followers'},demo)).json();assert.ok(!bootstrap(request('/api/bootstrap',undefined,listener)).posts.some(p=>p.id===followersPost.id));
    await action({type:'follow',artistId:'a01'},listener);assert.ok(bootstrap(request('/api/bootstrap',undefined,listener)).posts.some(p=>p.id===followersPost.id));
    assert.equal((await action({type:'comment',postId:followersPost.id,content:'読めました'},listener)).status,200);assert.equal((await action({type:'like_post',postId:followersPost.id},listener)).status,200);
  });
  await t.test('supporter_onlyは金額付き応援後に公開',async()=>{
    const post=await (await action({type:'create_post',content:'応援してくれた方への便り',visibility:'supporter_only'},demo)).json();assert.ok(!bootstrap(request('/api/bootstrap',undefined,listener)).posts.some(p=>p.id===post.id));
    const response=await action({type:'tip',trackId:'t01',amount:100,idempotencyKey:'supporter-first-tip'},listener);assert.equal(response.status,200);assert.equal((await response.json()).simulated,true);assert.ok(bootstrap(request('/api/bootstrap',undefined,listener)).posts.some(p=>p.id===post.id));
  });
  await t.test('ブロックを双方の表示とフォローへ反映',async()=>{
    await action({type:'block',userId:listenerId},demo);assert.ok(!bootstrap(request('/api/bootstrap',undefined,listener)).artists.some(a=>a.id==='a01'));assert.equal((await action({type:'like',trackId:'t01'},listener)).status,404);assert.ok(!bootstrap(request('/api/bootstrap',undefined,listener)).following.includes('a01'));await action({type:'block',userId:listenerId},demo);
  });
  await t.test('プレイリスト編集は所有者限定',async()=>{
    const created=await (await action({type:'create_playlist',name:'自分のプレイリスト',visibility:'private'},demo)).json();assert.equal((await action({type:'playlist_add',playlistId:created.id,trackId:'t02'},listener)).status,404);
    await action({type:'playlist_add',playlistId:created.id,trackId:'t02'},demo);await action({type:'playlist_add',playlistId:created.id,trackId:'t02'},demo);const list=bootstrap(request('/api/bootstrap',undefined,demo)).playlists.find(p=>p.id===created.id)!;assert.deepEqual(list.trackIds,['t02']);assert.ok(!bootstrap(request('/api/bootstrap',undefined,listener)).playlists.some(p=>p.id===created.id));
    await action({type:'playlist_remove',playlistId:created.id,trackId:'t02'},demo);assert.equal(bootstrap(request('/api/bootstrap',undefined,demo)).playlists.find(p=>p.id===created.id)!.trackIds.length,0);
  });
  await t.test('限定公開は共有URLだけで開け、非公開は所有者だけが開ける', async () => {
    const create = async (visibility: string) =>
      (await action({ type: 'create_playlist', name: '共有範囲の確認', visibility }, demo)).json();
    const unlisted = await create('unlisted');
    const privateList = await create('private');
    await action({ type: 'playlist_add', playlistId: unlisted.id, trackId: 't02' }, demo);
    const guestRequest = request('/api/bootstrap');
    assert.ok(!bootstrap(guestRequest).playlists.some(list => list.id === unlisted.id));
    assert.deepEqual(playlistDetail(guestRequest, unlisted.id).trackIds, ['t02']);
    assert.equal((await api(() => Response.json(playlistDetail(guestRequest, privateList.id)))).status, 404);
    assert.equal(playlistDetail(request('/api/bootstrap', undefined, demo), privateList.id).id, privateList.id);
  });
  await t.test('無料ブーストは月3回、未接続の追加決済は拒否',async()=>{
    for(let i=0;i<3;i++)assert.equal((await action({type:'boost',trackId:'t02'},demo)).status,200);assert.equal((await action({type:'boost',trackId:'t02'},demo)).status,402);assert.equal(bootstrap(request('/api/bootstrap',undefined,demo)).boostRemaining,0);
  });
  await t.test('投げ銭の金額境界・冪等性・未接続本番拒否',async()=>{
    assert.equal((await action({type:'tip',trackId:'t02',amount:99,idempotencyKey:'tip-too-small'},demo)).status,400);assert.equal((await action({type:'tip',trackId:'t02',amount:100001,idempotencyKey:'tip-too-large'},demo)).status,400);assert.equal((await action({type:'tip',trackId:'t02',amount:100.5,idempotencyKey:'tip-non-integer'},demo)).status,400);
    const input={type:'tip',trackId:'t02',amount:100,idempotencyKey:'tip-idempotent'};const first=await (await action(input,demo)).json();const second=await (await action(input,demo)).json();assert.equal(first.id,second.id);assert.equal(second.duplicate,true);assert.equal((await action({...input,amount:500},demo)).status,409);assert.equal(one<{count:number}>('SELECT COUNT(*) AS count FROM supports WHERE user_id=? AND idempotency_key=?','u_demo','tip-idempotent')!.count,1);
    const remote=new Request('https://example.test/api/actions',{method:'POST',headers:{Origin:'https://example.test','Content-Type':'application/json',Cookie:demo},body:JSON.stringify({...input,idempotencyKey:'remote-tip-attempt'})});assert.equal((await api(()=>actionRequest(remote))).status,503);
  });
  await t.test('Support+月間850円は手数料31円・受取819円',async()=>{
    run('UPDATE users SET plan=? WHERE id=?','support_plus',listenerId);
    for(const [index,amount] of [100,100,150,500].entries())assert.equal((await action({type:'tip',trackId:index===2?'t02':'t01',amount,idempotencyKey:`monthly-tip-${index}`},listener)).status,200);
    const totals=one<{gross:number;fee:number;net:number}>('SELECT SUM(amount) AS gross,SUM(fee) AS fee,SUM(artist_amount) AS net FROM supports WHERE user_id=? AND plan=? AND kind=?',listenerId,'support_plus','tip')!;assert.equal(totals.gross,850);assert.equal(totals.fee,31);assert.equal(totals.net,819);run('UPDATE users SET plan=? WHERE id=?','free',listenerId);
  });
  await t.test('学生認証は申請のみ、翌月プラン予約は当月を変更しない',async()=>{
    assert.equal((await action({type:'plan',plan:'student'},listener)).status,403);assert.equal((await action({type:'student_apply',email:'person@school.example.com'},listener)).status,400);
    const application=await (await action({type:'student_apply',email:'person@school.ed.jp'},listener)).json();assert.equal(application.verified,false);assert.equal(application.status,'pending_connection');assert.equal((await action({type:'plan',plan:'student'},listener)).status,403);
    assert.equal((await action({type:'plan',plan:'standard'},listener)).status,200);const state=bootstrap(request('/api/bootstrap',undefined,listener));assert.equal(state.user?.plan,'free');assert.equal(state.scheduledPlan,'standard');assert.ok(state.scheduledAt);await action({type:'plan',plan:'free'},listener);
  });
  await t.test('月替わりの予約適用とStudent未認証の補正',async()=>{
    run('UPDATE users SET scheduled_plan=?,scheduled_at=? WHERE id=?','standard','2000-01-01T00:00:00.000Z',listenerId);
    let state=bootstrap(request('/api/bootstrap',undefined,listener));assert.equal(state.user?.plan,'standard');assert.equal(state.scheduledPlan,null);
    run('UPDATE users SET scheduled_plan=?,scheduled_at=? WHERE id=?','student','2000-01-01T00:00:00.000Z',listenerId);
    state=bootstrap(request('/api/bootstrap',undefined,listener));assert.equal(state.user?.plan,'standard');run('UPDATE users SET plan=? WHERE id=?','free',listenerId);
  });
  await t.test('シークによる即時の再生秒数・完聴を拒否',async()=>{
    const started=await (await action({type:'playback_start',trackId:'t01'},listener)).json();const immediate=await (await action({type:'playback_progress',sessionId:started.sessionId,seconds:186,completed:true},listener)).json();assert.ok(immediate.acceptedSeconds<1);assert.equal(immediate.completed,false);
    run('UPDATE playback_sessions SET last_ping_ms=? WHERE id=?',Date.now()-120000,started.sessionId);const progressed=await (await action({type:'playback_progress',sessionId:started.sessionId,seconds:186,completed:true},listener)).json();assert.ok(progressed.acceptedSeconds<=30.1);assert.equal(progressed.completed,false);
    const totalBefore=one<{seconds:number}>('SELECT SUM(delta_seconds) AS seconds FROM listening_events WHERE session_id=?',started.sessionId)!.seconds;
    for(let i=0;i<3;i++)await action({type:'playback_progress',sessionId:started.sessionId,seconds:progressed.acceptedSeconds,completed:false},listener);
    const totalAfter=one<{seconds:number}>('SELECT SUM(delta_seconds) AS seconds FROM listening_events WHERE session_id=?',started.sessionId)!.seconds;assert.equal(totalAfter,totalBefore);
    await action({type:'playback_start',trackId:'t02'},listener);assert.equal((await action({type:'playback_progress',sessionId:started.sessionId,seconds:186,completed:true},listener)).status,404);
  });
  await t.test('Free月15時間の境界と音源アクセス制限',async()=>{
    const started=await (await action({type:'playback_start',trackId:'t02'},listener)).json();
    const previous=Number(one<{sum:number}>('SELECT COALESCE(SUM(delta_seconds),0) AS sum FROM listening_events WHERE user_id=?',listenerId)!.sum);
    run('INSERT INTO listening_events(session_id,user_id,track_id,delta_seconds,total_seconds,plan,created_at) VALUES(?,?,?,?,?,?,?)',started.sessionId,listenerId,'t02',54000-previous,204,'free',now());
    assert.equal((await action({type:'playback_start',trackId:'t01'},listener)).status,402);assert.equal((await api(()=>audioResponse(request('/api/audio/t01',undefined,listener),'t01'))).status,402);run('UPDATE users SET plan=? WHERE id=?','standard',listenerId);
  });
  await t.test('本物のWAV、Range、末尾Range、HEAD、416、パス検証',async()=>{
    const full=audioResponse(request('/api/audio/t01'),'t01');assert.equal(full.status,200);const bytes=Buffer.from(await full.arrayBuffer());assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WAVE');assert.equal(bytes.length,44+186*16000*2);assert.equal(inspectAudio(bytes).duration,186);
    const range=audioResponse(new Request(ORIGIN+'/api/audio/t01',{headers:{Range:'bytes=0-43'}}),'t01');assert.equal(range.status,206);assert.equal((await range.arrayBuffer()).byteLength,44);assert.equal(range.headers.get('content-range'),`bytes 0-43/${bytes.length}`);
    const tail=audioResponse(new Request(ORIGIN+'/api/audio/t01',{headers:{Range:'bytes=-12'}}),'t01');assert.equal((await tail.arrayBuffer()).byteLength,12);assert.equal(audioResponse(new Request(ORIGIN+'/api/audio/t01',{headers:{Range:'bytes=999999999-'}}),'t01').status,416);
    assert.equal((await audioResponse(new Request(ORIGIN+'/api/audio/t01',{method:'HEAD'}),'t01').arrayBuffer()).byteLength,0);assert.equal((await api(()=>audioResponse(request('/api/audio/invalid'),'../secret'))).status,400);
  });
  await t.test('所有者限定の非公開アップロードと構造検査',async()=>{
    const response=await upload(demo);assert.equal(response.status,200);const body=await response.json();assert.equal(body.status,'pending');assert.ok(bootstrap(request('/api/bootstrap',undefined,demo)).tracks.some(t=>t.id===body.id&&t.status==='pending'));assert.ok(!bootstrap(request('/api/bootstrap',undefined,listener)).tracks.some(t=>t.id===body.id));
    assert.equal(audioResponse(request(`/api/audio/${body.id}`,undefined,demo),body.id).status,200);assert.equal((await api(()=>audioResponse(request(`/api/audio/${body.id}`,undefined,listener),body.id))).status,404);
    assert.equal((await upload(demo,Buffer.alloc(100))).status,400);assert.equal((await upload(demo,synthesizeWav('test',2),{rightsAccepted:'false'})).status,400);assert.equal((await upload(listener)).status,403);
    const mismatched=await upload(demo,synthesizeWav('test',2),{},'image/png');assert.equal(mismatched.status,200);const mismatchBody=await mismatched.json();assert.equal(audioResponse(request(`/api/audio/${mismatchBody.id}`,undefined,demo),mismatchBody.id).headers.get('content-type'),'audio/wav');
  });
  await t.test('アーティスト申請は自動審査済みにせず本人だけに表示',async()=>{
    const response=await action({type:'artist_apply',name:'未審査アーティスト',bio:'テスト用',location:'東京',rightsAccepted:true},listener);assert.equal(response.status,200);const body=await response.json();assert.equal(body.status,'pending');assert.ok(!bootstrap(request('/api/bootstrap')).artists.some(a=>a.id===body.id));const own=bootstrap(request('/api/bootstrap',undefined,listener)).artists.find(a=>a.id===body.id);assert.equal(own?.verified,false);assert.equal((await upload(listener)).status,200);
  });
  await t.test('月次レポートは本人限定・架空件数を実収益にしない',async()=>{
    assert.equal((await api(()=>reportRequest(request('/api/report')))).status,401);const response=reportRequest(request('/api/report',undefined,demo));const body=await response.json();assert.equal(body.artist.id,'a01');assert.equal(body.simulated,true);assert.equal(body.pool.amount,0);assert.equal(body.totals.confirmedBalance,0);assert.equal(body.totals.estimatedDistribution,0);assert.ok(body.totals.plays<100);assert.equal(body.payoutEnabled,false);
  });
  await t.test('出金は下限と冪等性を検査し、送金未接続の相談だけ保存',async()=>{
    assert.equal((await action({type:'payout',amount:999,idempotencyKey:'payout-test-000'},demo)).status,400);const input={type:'payout',amount:1000,idempotencyKey:'payout-test-001'};const first=await (await action(input,demo)).json();assert.equal(first.status,'pending_connection');assert.equal(first.payoutEnabled,false);const second=await (await action(input,demo)).json();assert.equal(first.id,second.id);assert.equal(second.duplicate,true);assert.equal((await action({...input,idempotencyKey:'payout-test-002'},demo)).status,409);
  });
  await t.test('入力形式・SQLのようなID・設定とログアウト',async()=>{
    assert.equal((await action({type:'like',trackId:"t01' OR 1=1 --"},demo)).status,400);assert.equal((await action({type:'settings',hideAi:'false'},demo)).status,400);await action({type:'settings',hideAi:true},demo);assert.ok(!bootstrap(request('/api/bootstrap',undefined,demo)).tracks.some(t=>t.isAi));
    const invalid=new Request(ORIGIN+'/api/actions',{method:'POST',headers:{Origin:ORIGIN,Cookie:demo,'Content-Type':'application/json'},body:'{bad'});assert.equal((await api(()=>actionRequest(invalid))).status,400);
    const response=await auth('logout',{},demo);assert.equal(response.status,200);assert.match(response.headers.get('set-cookie')!,/Max-Age=0/);assert.equal(viewer(request('/',undefined,demo)),null);assert.equal((await action({type:'like',trackId:'t01'},demo)).status,401);
  });
});
