import type { Artist, Bootstrap, Comment, Notification, Playlist, Post, Support, Track } from '../types';
import { all, one } from './db';
import { type UserRow, userView, viewer } from './auth';
import { ApiError, entityId, requireThat } from './http';

export type Row = Record<string, string | number | null>;
export const s = (row: Row, key: string) => String(row[key] ?? '');
export const n = (row: Row, key: string) => Number(row[key] || 0);
export const array = (row: Row, key: string): string[] => JSON.parse(s(row,key) || '[]');
export function blocked(viewerId: string | null, ownerId: string): boolean {
  return Boolean(viewerId && one('SELECT 1 FROM blocks WHERE (user_id=? AND target_user_id=?) OR (user_id=? AND target_user_id=?)',viewerId,ownerId,ownerId,viewerId));
}
export function canSee(viewerId: string | null, ownerId: string, visibility: string): boolean {
  if(viewerId===ownerId) return true;
  if(blocked(viewerId,ownerId)) return false;
  if(visibility==='public') return true;
  if(!viewerId) return false;
  if(visibility==='followers') return Boolean(one('SELECT 1 FROM follows WHERE user_id=? AND target_user_id=? AND status=?',viewerId,ownerId,'active'));
  if(visibility==='supporter_only') return Boolean(one('SELECT 1 FROM supports p JOIN artists a ON a.id=p.artist_id WHERE p.user_id=? AND a.user_id=? AND p.amount>0 AND p.status=? AND p.deleted_at IS NULL',viewerId,ownerId,'active'));
  return false;
}
export function accessibleTrack(trackId: string, user: UserRow | null): Row {
  entityId(trackId,'楽曲');
  const track=one<Row>('SELECT t.*,a.user_id AS owner_id,a.name AS artist_name,a.status AS artist_status FROM tracks t JOIN artists a ON a.id=t.artist_id WHERE t.id=? AND t.deleted_at IS NULL AND a.deleted_at IS NULL',trackId);
  requireThat(track,404,'楽曲が見つかりません。');
  const own=user?.id===s(track,'owner_id');
  requireThat((s(track,'status')==='active' && s(track,'artist_status')==='active' && canSee(user?.id||null,s(track,'owner_id'),s(track,'visibility'))) || (own && s(track,'status')==='pending'),404,'この楽曲は公開されていません。');
  return track;
}
export function accessiblePost(postId: string, user: UserRow | null): Row {
  entityId(postId,'投稿');
  const post=one<Row>('SELECT * FROM posts WHERE id=? AND status=? AND deleted_at IS NULL',postId,'active');
  requireThat(post && canSee(user?.id||null,s(post,'user_id'),s(post,'visibility')),404,'投稿が見つからないか、公開範囲が変更されています。');
  return post;
}
export function monthStart(): string {
  const jst=new Date(Date.now()+9*3600000); return new Date(Date.UTC(jst.getUTCFullYear(),jst.getUTCMonth(),1)-9*3600000).toISOString();
}
export function listeningSeconds(userId: string): number {
  return Number(one<{seconds:number}>('SELECT COALESCE(SUM(delta_seconds),0) AS seconds FROM listening_events WHERE user_id=? AND created_at>=? AND status=?',userId,monthStart(),'active')?.seconds||0);
}
export function bootstrap(request: Request): Bootstrap & { demo: boolean; catalogIsFictional: true; audioSource: string } {
  const user=viewer(request), userId=user?.id||null;
  const likes=userId?all<{track_id:string}>('SELECT track_id FROM likes WHERE user_id=? AND status=?',userId,'active').map(r=>r.track_id):[];
  const followedUsers=userId?all<{target_user_id:string}>('SELECT target_user_id FROM follows WHERE user_id=? AND status=?',userId,'active').map(r=>r.target_user_id):[];
  const artistRows=all<Row>('SELECT * FROM artists WHERE deleted_at IS NULL AND (status=? OR user_id=?) ORDER BY id','active',userId);
  const artists:Artist[]=artistRows.filter(r=>canSee(userId,s(r,'user_id'),s(r,'visibility'))).map(row=>({
    id:s(row,'id'),userId:s(row,'user_id'),name:s(row,'name'),slug:s(row,'slug'),bio:s(row,'bio'),location:s(row,'location'),tags:array(row,'tags'),cover:s(row,'cover'),avatar:s(row,'avatar'),verified:Boolean(n(row,'verified')),founding:Boolean(n(row,'founding')),
    followers:n(row,'base_followers')+Number(one<{count:number}>('SELECT COUNT(*) AS count FROM follows WHERE target_user_id=? AND status=?',s(row,'user_id'),'active')?.count||0),followed:followedUsers.includes(s(row,'user_id')),
    plays:n(row,'base_plays')+Number(one<{count:number}>('SELECT COUNT(DISTINCT p.id) AS count FROM playback_sessions p JOIN tracks t ON t.id=p.track_id WHERE t.artist_id=? AND p.accepted_seconds>=30',s(row,'id'))?.count||0),monthlyListeners:n(row,'base_listeners'),
  }));
  const availableArtists=new Set(artists.map(a=>a.id));
  const trackRows=all<Row>('SELECT t.*,a.user_id AS owner_id,a.name AS artist_name,a.status AS artist_status FROM tracks t JOIN artists a ON a.id=t.artist_id WHERE t.deleted_at IS NULL AND a.deleted_at IS NULL ORDER BY t.id');
  const tracks:Track[]=trackRows.filter(row=>availableArtists.has(s(row,'artist_id')) && ((s(row,'status')==='active' && s(row,'artist_status')==='active' && canSee(userId,s(row,'owner_id'),s(row,'visibility'))) || (userId===s(row,'owner_id') && s(row,'status')==='pending')) && (!user?.hide_ai || !n(row,'is_ai'))).map(row=>({
    id:s(row,'id'),artistId:s(row,'artist_id'),title:s(row,'title'),artist:s(row,'artist_name'),album:s(row,'album'),duration:n(row,'duration'),genre:s(row,'genre'),tags:array(row,'tags'),cover:s(row,'cover'),color:s(row,'color'),isAi:Boolean(n(row,'is_ai')),
    plays:n(row,'base_plays')+Number(one<{count:number}>('SELECT COUNT(*) AS count FROM playback_sessions WHERE track_id=? AND accepted_seconds>=30',s(row,'id'))?.count||0),
    supports:n(row,'base_supports')+Number(one<{count:number}>('SELECT COUNT(*) AS count FROM likes WHERE track_id=? AND status=?',s(row,'id'),'active')?.count||0)+Number(one<{count:number}>('SELECT COUNT(*) AS count FROM supports WHERE track_id=? AND kind=? AND status=?',s(row,'id'),'tip','active')?.count||0),
    boosts:n(row,'base_boosts')+Number(one<{count:number}>('SELECT COUNT(*) AS count FROM supports WHERE track_id=? AND kind=? AND status=?',s(row,'id'),'boost','active')?.count||0),completionRate:n(row,'base_completion'),releaseDate:s(row,'release_date'),liked:likes.includes(s(row,'id')),status:s(row,'status') as Track['status'],
  }));
  const availableTracks=new Set(tracks.map(t=>t.id));
  const posts:Post[]=all<Row>('SELECT p.*,u.display_name,u.handle,u.avatar,a.id AS artist_id FROM posts p JOIN users u ON u.id=p.user_id LEFT JOIN artists a ON a.user_id=p.user_id WHERE p.status=? AND p.deleted_at IS NULL AND u.status=? ORDER BY p.created_at DESC LIMIT 200','active','active').filter(row=>canSee(userId,s(row,'user_id'),s(row,'visibility')) && (!s(row,'track_id') || availableTracks.has(s(row,'track_id')))).map(row=>{
    const comments:Comment[]=all<Row>('SELECT c.*,u.display_name FROM comments c JOIN users u ON u.id=c.user_id WHERE c.post_id=? AND c.status=? AND c.deleted_at IS NULL AND u.status=? ORDER BY c.created_at LIMIT 100',s(row,'id'),'active','active').filter(c=>!blocked(userId,s(c,'user_id'))).map(c=>({id:s(c,'id'),userId:s(c,'user_id'),author:s(c,'display_name'),content:s(c,'content'),createdAt:s(c,'created_at')}));
    return {id:s(row,'id'),userId:s(row,'user_id'),author:s(row,'display_name'),handle:s(row,'handle'),avatar:s(row,'avatar'),...(row.artist_id?{artistId:s(row,'artist_id')}:{}),content:s(row,'content'),...(row.track_id?{trackId:s(row,'track_id')}:{}),visibility:s(row,'visibility') as Post['visibility'],createdAt:s(row,'created_at'),likes:Number(one<{count:number}>('SELECT COUNT(*) AS count FROM post_likes WHERE post_id=? AND status=?',s(row,'id'),'active')?.count||0),liked:Boolean(userId && one('SELECT 1 FROM post_likes WHERE post_id=? AND user_id=? AND status=?',s(row,'id'),userId,'active')),comments};
  });
  const playlists: Playlist[] = all<Row>(
    'SELECT * FROM playlists WHERE status=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 200', 'active',
  ).filter(row => canSee(userId, s(row,'user_id'), s(row,'visibility')))
    .map(row => playlistView(row, availableTracks));
  const supports:Support[]=userId?all<Row>('SELECT p.*,a.name AS artist_name FROM supports p JOIN artists a ON a.id=p.artist_id WHERE p.user_id=? AND p.status=? AND p.deleted_at IS NULL ORDER BY p.created_at DESC LIMIT 200',userId,'active').map(row=>({id:s(row,'id'),artistId:s(row,'artist_id'),artist:s(row,'artist_name'),...(row.track_id?{trackId:s(row,'track_id')}:{}),kind:s(row,'kind') as Support['kind'],amount:n(row,'amount'),artistAmount:n(row,'artist_amount'),createdAt:s(row,'created_at'),simulated:Boolean(n(row,'simulated'))})):[];
  const notifications:Notification[]=userId?all<Row>('SELECT * FROM notifications WHERE user_id=? AND status=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 100',userId,'active').map(row=>({id:s(row,'id'),content:s(row,'content'),read:Boolean(n(row,'read')),createdAt:s(row,'created_at')})):[];
  const usedBoosts=userId?Number(one<{count:number}>('SELECT COUNT(*) AS count FROM supports WHERE user_id=? AND kind=? AND amount=0 AND status=? AND created_at>=?',userId,'boost','active',monthStart())?.count||0):0;
  return {user:user?userView(user):null,artists,tracks,posts,playlists,supports,notifications,likes,following:artists.filter(a=>a.followed).map(a=>a.id),boostRemaining:Math.max(0,3-usedBoosts),listeningSeconds:userId?listeningSeconds(userId):0,settings:{hideAi:Boolean(user?.hide_ai)},mode:'local',paymentsEnabled:false,emailEnabled:false,inviteCode:user?.invite_code||null,inviteCount:userId?Number(one<{count:number}>('SELECT COUNT(*) AS count FROM users u WHERE u.invited_by=? AND u.verified=1 AND EXISTS(SELECT 1 FROM listening_events e WHERE e.user_id=u.id AND e.created_at>=?)',userId,new Date(Date.now()-7*86400000).toISOString())?.count||0):0,scheduledPlan:user?.scheduled_plan||null,scheduledAt:user?.scheduled_at||null,demo:Boolean(user?.is_demo),catalogIsFictional:true,audioSource:'すべてのサンプル音源は、コードで合成した試聴音源です。アーティスト・曲名・表示実績は架空です。'};
}

function playlistView(row: Row, availableTracks: Set<string>): Playlist {
  const id = s(row, 'id');
  const tracks = all<{ track_id: string }>(
    'SELECT track_id FROM playlist_tracks WHERE playlist_id=? ORDER BY position', id,
  );
  return {
    id,
    userId: s(row, 'user_id'),
    name: s(row, 'name'),
    description: s(row, 'description'),
    visibility: s(row, 'visibility') as Playlist['visibility'],
    trackIds: tracks.map(track => track.track_id).filter(trackId => availableTracks.has(trackId)),
    createdAt: s(row, 'created_at'),
  };
}

export function playlistDetail(request: Request, id: string): Playlist {
  entityId(id, 'プレイリスト');
  const user = viewer(request), userId = user?.id ?? null;
  const row = one<Row>('SELECT * FROM playlists WHERE id=? AND status=? AND deleted_at IS NULL', id, 'active');
  const visibility = row && s(row, 'visibility');
  requireThat(row && (
    (visibility === 'unlisted' && !blocked(userId, s(row, 'user_id'))) ||
    canSee(userId, s(row, 'user_id'), visibility!)
  ), 404, 'プレイリストが見つかりません。公開範囲を確認してください。');

  const visibleTracks = new Set<string>();
  const ids = all<{ track_id: string }>('SELECT track_id FROM playlist_tracks WHERE playlist_id=?', id);
  for (const { track_id } of ids) {
    try {
      const track = accessibleTrack(track_id, user);
      if (!user?.hide_ai || !n(track, 'is_ai')) visibleTracks.add(track_id);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
    }
  }
  return playlistView(row, visibleTracks);
}
