import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { User } from '../types';
import { one, run, transaction } from './db';
import { assertOrigin, digest, isLocal, json, jsonBody, newId, now, rateLimit, requestOrigin, requireThat, str } from './http';

export const SESSION_COOKIE = 'reson_v31_session';
export type UserRow = {
  id: string; email: string; password_hash: string | null; display_name: string; handle: string; role: User['role'];
  plan: User['plan']; scheduled_plan: User['plan'] | null; scheduled_at: string | null; bio: string; music_tags: string;
  avatar: string; verified: number; student_verified: number; is_demo: number; hide_ai: number; invite_code: string; status: string;
};
export function userView(row: UserRow): User {
  return { id: row.id, displayName: row.display_name, handle: row.handle, role: row.role, plan: row.plan, bio: row.bio, musicTags: JSON.parse(row.music_tags), avatar: row.avatar, verified: Boolean(row.verified) };
}
function cookieToken(request: Request): string | null {
  const part = request.headers.get('cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(SESSION_COOKIE+'='));
  const token = part?.slice(SESSION_COOKIE.length + 1);
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}
export function viewer(request: Request): UserRow | null {
  const token = cookieToken(request); if (!token) return null;
  const row = one<UserRow>('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.status=? AND u.deleted_at IS NULL', digest(token), now(), 'active');
  if (!row) return null;
  if (row.scheduled_plan && row.scheduled_at && row.scheduled_at <= now()) {
    const nextPlan = row.scheduled_plan === 'student' && !row.student_verified ? 'standard' : row.scheduled_plan;
    run('UPDATE users SET plan=?,scheduled_plan=NULL,scheduled_at=NULL,updated_at=? WHERE id=?', nextPlan, now(), row.id);
    row.plan=nextPlan; row.scheduled_plan=null; row.scheduled_at=null;
  }
  return row;
}
export function requireUser(request: Request): UserRow {
  const user=viewer(request); requireThat(user,401,'ログインすると、この操作を利用できます。');
  requireThat(user.verified,403,'メールアドレスの確認を完了してください。'); return user;
}
export function hashPassword(password: string) {
  const salt=randomBytes(16).toString('hex'); return `${salt}:${scryptSync(password,salt,64).toString('hex')}`;
}
export function verifyPassword(password: string, stored: string | null) {
  const [salt, hash] = stored?.split(':') || ['00000000000000000000000000000000','00'.repeat(64)];
  const candidate=scryptSync(password,salt,64); const expected=Buffer.from(hash,'hex');
  return expected.length === candidate.length && timingSafeEqual(candidate,expected) && Boolean(stored);
}
function email(value: unknown) {
  const address=str(value,'メールアドレス',3,254).toLowerCase();
  requireThat(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address),400,'メールアドレスを確認してください。'); return address;
}
function sessionCookie(request: Request, token: string, maxAge: number) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${new URL(request.url).protocol==='https:'?'; Secure':''}`;
}
function createSession(request: Request, userId: string): string {
  const oldToken=cookieToken(request); if(oldToken) run('DELETE FROM sessions WHERE token_hash=?',digest(oldToken));
  const token=randomBytes(32).toString('base64url');
  run('INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)',digest(token),userId,new Date(Date.now()+7*86400000).toISOString(),now());
  run('DELETE FROM sessions WHERE expires_at<?',now());
  return sessionCookie(request,token,7*86400);
}

export async function authAction(request: Request, action: string): Promise<Response> {
  assertOrigin(request);
  requireThat(['login','register','logout','demo'].includes(action),404,'操作が見つかりません。');
  const body=await jsonBody(request);
  if(action==='logout') return logoutResponse(request);
  if(action==='demo') {
    requireThat(isLocal(request),403,'デモログインはローカル体験でのみ利用できます。');
    rateLimit('auth:demo',30);
    const user=one<UserRow>('SELECT * FROM users WHERE id=?','u_demo')!;
    return json({ok:true,user:userView(user),simulated:true,message:'架空のアーティストとして体験中です。決済・メール・送金は発生しません。'},200,{'Set-Cookie':createSession(request,user.id)});
  }
  const address=email(body.email); rateLimit(`auth:${action}:${digest(address)}`,8,15*60_000); rateLimit('auth:global',100,15*60_000);
  requireThat(typeof body.password==='string' && body.password.length>=10 && body.password.length<=128 && !body.password.includes('\0'),400,'パスワードは10〜128文字で入力してください。');
  const password=body.password;
  if(action==='login') {
    const user=one<UserRow>('SELECT * FROM users WHERE email=? AND status=?',address,'active');
    requireThat(verifyPassword(password,user?.password_hash || null) && user,401,'メールアドレスまたはパスワードが違います。');
    requireThat(user.verified,403,'メールアドレスの確認を完了してください。登録時の確認リンクを開いてください。');
    return json({ok:true,user:userView(user)},200,{'Set-Cookie':createSession(request,user.id)});
  }
  requireThat(isLocal(request),503,'メール送信サービスが未接続のため、新規登録を受け付けていません。');
  const displayName=str(body.displayName,'表示名',1,50);
  requireThat(!one('SELECT id FROM users WHERE email=?',address),409,'このメールアドレスは登録済みです。');
  const id=newId('u'); const token=randomBytes(32).toString('base64url'); let inviter: string | null=null;
  if(body.inviteCode) {
    const inviteCode=str(body.inviteCode,'招待コード',1,64);
    inviter=one<{id:string}>('SELECT id FROM users WHERE invite_code=? AND status=?',inviteCode,'active')?.id || null;
    requireThat(inviter,400,'招待コードを確認してください。');
  }
  transaction(()=>{
    run('INSERT INTO users(id,email,password_hash,display_name,handle,invite_code,invited_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',id,address,hashPassword(password),displayName,`listener_${id.slice(-10)}`,`RESON-${randomBytes(5).toString('hex').toUpperCase()}`,inviter,now(),now());
    run('INSERT INTO verification_tokens(token_hash,user_id,expires_at) VALUES(?,?,?)',digest(token),id,new Date(Date.now()+3600000).toISOString());
  });
  // No external email is sent. The link is exposed only in a localhost development experience.
  return json({ok:true,user:null,verificationRequired:true,emailEnabled:false,verifyUrl:`${requestOrigin(request)}/api/auth/verify?token=${token}`,message:'登録内容を保存しました。メール送信は未接続です。ローカル確認リンクを開いてメール確認の動作を体験できます。'});
}

export function logoutResponse(request: Request) {
  const token=cookieToken(request); if(token) run('DELETE FROM sessions WHERE token_hash=?',digest(token));
  return json({ok:true,user:null},200,{'Set-Cookie':sessionCookie(request,'',0)});
}
export function verifyEmail(request: Request): Response {
  requireThat(isLocal(request),503,'メール認証サービスは未接続です。');
  const token=new URL(request.url).searchParams.get('token');
  requireThat(token && /^[A-Za-z0-9_-]{43}$/.test(token),400,'確認リンクが正しくありません。');
  const cookie = transaction(() => {
    const tokenHash = digest(token);
    const row = one<{ user_id: string }>(
      'SELECT user_id FROM verification_tokens WHERE token_hash=? AND used_at IS NULL AND expires_at>?',
      tokenHash, now(),
    );
    requireThat(row,400,'確認リンクの期限が切れているか、すでに使用されています。');
    run('UPDATE verification_tokens SET used_at=? WHERE token_hash=?',now(),tokenHash);
    run('UPDATE users SET verified=1,updated_at=? WHERE id=?',now(),row.user_id);
    return createSession(request,row.user_id);
  });
  return new Response(null,{status:303,headers:{Location:`${requestOrigin(request)}/?verified=1`,'Set-Cookie':cookie,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
}
