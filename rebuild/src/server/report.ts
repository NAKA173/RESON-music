import type { Plan } from '../types';
import { calculateScore, distributePool, monthKey } from '../domain/finance';
import { requireUser } from './auth';
import { all, one } from './db';
import { monthStart, n, s, type Row } from './catalog';
import { json, requireThat } from './http';

type TrackSummary = { id:string;artistId:string;title:string;plays:number;listeningSeconds:number;weightedSeconds:number;completionRate:number;score:number;listeningPoints:number;supportRate:number;supports:number;boosts:number;completedPlays:number };

export function reportRequest(request: Request):Response {
  const user=requireUser(request);
  const owner=one<Row>('SELECT * FROM artists WHERE user_id=? AND deleted_at IS NULL AND status IN (?,?)',user.id,'active','pending');
  requireThat(owner,403,'月次レポートは、ご自身のアーティストアカウントで確認できます。');
  const start=monthStart();
  const tracks=all<Row>('SELECT t.*,a.founding,a.founding_until FROM tracks t JOIN artists a ON a.id=t.artist_id WHERE t.deleted_at IS NULL AND a.deleted_at IS NULL');
  const summaries:TrackSummary[]=tracks.map(track=>{
    const id=s(track,'id'),duration=n(track,'duration');
    const logs=all<Row>('SELECT e.session_id,e.plan,SUM(e.delta_seconds) AS seconds,MAX(e.completed) AS completed FROM listening_events e WHERE e.track_id=? AND e.created_at>=? AND e.status=? GROUP BY e.session_id,e.plan',id,start,'active');
    const valid=logs.filter(log=>n(log,'seconds')>=30),completed=valid.filter(log=>n(log,'completed')>0).length;
    const likes=Number(one<{count:number}>('SELECT COUNT(*) AS count FROM likes WHERE track_id=? AND status=? AND created_at>=?',id,'active',start)?.count||0);
    const tips=Number(one<{count:number}>('SELECT COUNT(*) AS count FROM supports WHERE track_id=? AND kind=? AND status=? AND created_at>=?',id,'tip','active',start)?.count||0);
    const boosts=Number(one<{count:number}>('SELECT COUNT(*) AS count FROM supports WHERE track_id=? AND kind=? AND status=? AND created_at>=?',id,'boost','active',start)?.count||0);
    const points=logs.reduce((sum,log)=>sum+calculateScore({playedSeconds:Math.min(duration,n(log,'seconds')),duration,plan:s(log,'plan') as Plan,isAi:Boolean(n(track,'is_ai')),founding:Boolean(n(track,'founding') && s(track,'founding_until')>new Date().toISOString())}).playTimeScore,0);
    const supportRate=valid.length?(likes+tips+boosts*2)/valid.length:0,completionRate=valid.length?completed/valid.length:0;
    return {id,artistId:s(track,'artist_id'),title:s(track,'title'),plays:valid.length,listeningSeconds:logs.reduce((sum,log)=>sum+n(log,'seconds'),0),weightedSeconds:points*3600,completionRate,score:points*0.4+supportRate*0.35+completionRate*0.25,listeningPoints:points,supportRate,supports:likes+tips,boosts,completedPlays:completed};
  });
  const artistIds=[...new Set(summaries.map(t=>t.artistId))];
  const scores=artistIds.map(id=>{
    const ownTracks=summaries.filter(t=>t.artistId===id),valid=ownTracks.reduce((sum,t)=>sum+t.plays,0),completed=ownTracks.reduce((sum,t)=>sum+t.completedPlays,0),supports=ownTracks.reduce((sum,t)=>sum+t.supports,0),boosts=ownTracks.reduce((sum,t)=>sum+t.boosts,0),points=ownTracks.reduce((sum,t)=>sum+t.listeningPoints,0);
    const lifetime=Number(one<{count:number}>('SELECT COUNT(*) AS count FROM playback_sessions p JOIN tracks t ON t.id=p.track_id WHERE t.artist_id=? AND p.accepted_seconds>=30',id)?.count||0);
    return {id,score:points*0.4+(valid?(supports+boosts*2)/valid:0)*0.35+(valid?completed/valid:0)*0.25,eligible:lifetime>=100};
  });
  // The local experience has no settled subscription/ad revenue. Never turn fixtures into a payable pool.
  const allocation=distributePool(0,scores).find(a=>a.artistId===s(owner,'id'));
  const owned=summaries.filter(t=>t.artistId===s(owner,'id'));
  const plays=owned.reduce((sum,t)=>sum+t.plays,0),completed=owned.reduce((sum,t)=>sum+t.completedPlays,0);
  const tips=one<{gross:number;net:number}>('SELECT COALESCE(SUM(amount),0) AS gross,COALESCE(SUM(artist_amount),0) AS net FROM supports WHERE artist_id=? AND kind=? AND status=? AND created_at>=?',s(owner,'id'),'tip','active',start);
  const breakdown=all<Row>('SELECT e.plan,SUM(e.delta_seconds) AS seconds FROM listening_events e JOIN tracks t ON t.id=e.track_id WHERE t.artist_id=? AND e.created_at>=? AND e.status=? GROUP BY e.plan',s(owner,'id'),start,'active').map(row=>({plan:s(row,'plan'),seconds:n(row,'seconds')}));
  const payoutRequests=all<Row>('SELECT * FROM payout_requests WHERE user_id=? ORDER BY created_at DESC LIMIT 50',user.id).map(row=>({id:s(row,'id'),amount:n(row,'amount'),status:s(row,'status'),createdAt:s(row,'created_at')}));
  return json({artist:{id:s(owner,'id'),name:s(owner,'name')},period:monthKey(new Date()),simulated:true,payoutEnabled:false,pool:{amount:0,label:'ローカル記録からの試算・実収益なし'},totals:{plays,listeningSeconds:owned.reduce((sum,t)=>sum+t.listeningSeconds,0),weightedSeconds:owned.reduce((sum,t)=>sum+t.weightedSeconds,0),supports:owned.reduce((sum,t)=>sum+t.supports+t.boosts,0),tipGross:Number(tips?.gross||0),tipNet:Number(tips?.net||0),completionRate:plays?completed/plays:0,score:scores.find(a=>a.id===s(owner,'id'))?.score||0,share:allocation?.share||0,estimatedDistribution:0,confirmedBalance:0},tracks:owned,breakdown,payoutRequests,notes:['カタログの再生数・フォロワー数は架空の表示サンプルです。このレポートには、この環境で保存した再生・応援だけを集計しています。','応援金額はローカル体験の仮記録です。実入金・確定残高・送金可能額ではありません。','再生はサーバー経過時間で記録し、30秒以上を有効再生とします。100回の実記録に達するまでプール参加対象にしません。','Support+手数料は、同じ利用者・日本時間の同じ月の総額で再計算するため、月中の受取見込額は変動します。','実際の分配プール・本人確認・Stripe Connect・出金残高審査・送金は未接続です。']});
}
