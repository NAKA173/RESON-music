import { createHash, randomUUID } from 'node:crypto';
import { one, run } from './db';

export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
export function requireThat(condition: unknown, status: number, message: string): asserts condition { if (!condition) throw new ApiError(status, message); }
export const now = () => new Date().toISOString();
export const newId = (prefix: string) => `${prefix}_${randomUUID().replaceAll('-', '')}`;
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

export function requestOrigin(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get('host') ?? '';
  // Next's Node adapter can normalize the request URL host to localhost.
  if (loopbackHosts.has(url.hostname) && /^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host)) {
    const fromHost = new URL(`${url.protocol}//${host}`);
    if (fromHost.port === url.port) return fromHost.origin;
  }
  return url.origin;
}

export function isLocal(request: Request) {
  const host = new URL(request.url).hostname;
  return (process.env.RESON_LOCAL_MODE === 'true' || process.env.NODE_ENV !== 'production') && loopbackHosts.has(host);
}
export function assertOrigin(request: Request) {
  const origin = request.headers.get('origin');
  let valid = false;
  try { valid = Boolean(origin) && new URL(origin!).origin === requestOrigin(request); } catch { /* rejected below */ }
  requireThat(valid && request.headers.get('sec-fetch-site') !== 'cross-site', 403, '別のサイトからの操作は受け付けられません。画面を開き直してください。');
}
export function rateLimit(key: string, limit: number, windowMs = 60_000) {
  const time = Date.now();
  const row = one<{ hits: number; reset_at: number }>('SELECT hits,reset_at FROM rate_limits WHERE key=?', key);
  if (!row || row.reset_at <= time) {
    run('INSERT INTO rate_limits(key,hits,reset_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET hits=1,reset_at=excluded.reset_at', key, 1, time + windowMs);
  } else {
    requireThat(row.hits < limit, 429, '操作が続いています。少し待ってからもう一度お試しください。');
    run('UPDATE rate_limits SET hits=hits+1 WHERE key=?', key);
  }
  if (Math.random() < 0.01) run('DELETE FROM rate_limits WHERE reset_at<?', time);
}
export async function boundedBytes(request: Request, limit: number): Promise<Uint8Array> {
  const length = Number(request.headers.get('content-length') || 0);
  requireThat(Number.isFinite(length) && length >= 0 && length <= limit, 413, '送信データが大きすぎます。');
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) { await reader.cancel(); throw new ApiError(413, '送信データが大きすぎます。'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const result = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
  return result;
}
export async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  requireThat(request.headers.get('content-type')?.split(';')[0].trim() === 'application/json', 415, 'JSON形式で送信してください。');
  try {
    const value = JSON.parse(new TextDecoder().decode(await boundedBytes(request, 16_384)));
    requireThat(value && typeof value === 'object' && !Array.isArray(value), 400, '入力形式を確認してください。');
    return value;
  } catch (error) { if (error instanceof ApiError) throw error; throw new ApiError(400, '入力データを読み取れませんでした。'); }
}
export function str(value: unknown, label: string, min = 1, max = 500): string {
  requireThat(typeof value === 'string', 400, `${label}を入力してください。`);
  const result = value.trim();
  requireThat(result.length >= min && result.length <= max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(result), 400, `${label}は${min}〜${max}文字で入力してください。`);
  return result;
}
export function entityId(value: unknown, label = '対象'): string {
  const result = str(value, label, 1, 80);
  requireThat(/^[a-zA-Z0-9_-]+$/.test(result), 400, `${label}の指定が正しくありません。`);
  return result;
}
export function int(value: unknown, label: string, min: number, max: number): number {
  requireThat(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max, 400, `${label}は${min.toLocaleString('ja-JP')}〜${max.toLocaleString('ja-JP')}の整数で指定してください。`);
  return value;
}
export function visibility(value: unknown, unlisted = false): string {
  const values = ['public', 'followers', 'private', 'supporter_only', ...(unlisted ? ['unlisted'] : [])];
  requireThat(typeof value === 'string' && values.includes(value), 400, '公開範囲を選択してください。'); return value;
}
export function tags(value: unknown): string[] {
  requireThat(Array.isArray(value) && value.length <= 12, 400, '音楽タグは12個まで指定してください。');
  return [...new Set(value.map(item => str(item, 'タグ', 1, 30)))];
}
export function json(value: unknown, status = 200, headers?: HeadersInit): Response {
  return Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', ...Object.fromEntries(new Headers(headers).entries()) } });
}
export function errorResponse(error: unknown) {
  if (error instanceof ApiError) return json({ error: error.message }, error.status);
  // Error details can contain SQL/file paths or account identifiers; keep them off the wire and logs.
  console.error('[RESON] request failed', error instanceof Error ? error.name : 'UnknownError');
  return json({ error: '処理を完了できませんでした。時間をおいてお試しください。' }, 500);
}
export async function api(callback: () => Promise<Response> | Response): Promise<Response> { try { return await callback(); } catch (error) { return errorResponse(error); } }
