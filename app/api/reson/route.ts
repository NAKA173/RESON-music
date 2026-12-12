import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ApiError, getArtistExport, getSnapshot, performAction, sessionCookie, sessionDuration } from '../../../lib/server';
import { demoScope, requestAccess, sameSite, workspaceCookie, workspaceDuration } from '../../../lib/request-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function errorResponse(error: unknown) {
  if (error instanceof ApiError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(error);
  return NextResponse.json({ error: '処理に失敗しました。時間をおいてからもう一度お試しください。' }, { status: 500 });
}

export function GET(request: NextRequest) {
  try {
    const scope = demoScope(requestAccess(request.headers), request.cookies.get(workspaceCookie)?.value);
    if (scope.mode === 'none') throw new ApiError(403, 'このアドレスではRESONのデモを利用できません。');
    const token = request.cookies.get(sessionCookie)?.value;
    if (request.nextUrl.searchParams.get('export') === 'artist') {
      if (scope.mode !== 'local') throw new ApiError(403, 'アーティストデータの書き出しはローカルで利用できます。');
      const data = getArtistExport(token);
      return NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store', 'Content-Disposition': 'attachment; filename="reson-artist-export.json"' } });
    }
    const snapshot = getSnapshot(token, request.nextUrl.searchParams.get('month') || undefined, scope);
    return NextResponse.json(snapshot, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}

async function readInput(request: NextRequest) {
  const limit = 32_768;
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, '入力内容を確認してください。');
  if (Number(request.headers.get('content-length')) > limit) throw new ApiError(413, '入力内容が長すぎます。');
  const chunks: Buffer[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new ApiError(413, '入力内容が長すぎます。');
    }
    chunks.push(Buffer.from(value));
  }
  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new ApiError(400, '入力内容を確認してください。');
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ApiError(400, '入力内容を確認してください。');
  return input as Record<string, unknown>;
}

export async function POST(request: NextRequest) {
  try {
    const access = requestAccess(request.headers);
    if (access.mode === 'none' || !sameSite(request.headers, access)) throw new ApiError(403, 'このページからは操作を送れません。');
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') throw new ApiError(415, 'JSONで送信してください。');
    const input = await readInput(request);
    const scope = demoScope(access, request.cookies.get(workspaceCookie)?.value);
    if (scope.mode === 'shared' && !scope.workspace && input.action === 'demo') {
      scope.workspace = randomBytes(32).toString('hex');
    }
    const result = performAction(input, request.cookies.get(sessionCookie)?.value, scope);
    const response = NextResponse.json(result.body, { headers: { 'Cache-Control': 'private, no-store' } });
    if (result.token !== undefined) response.cookies.set(sessionCookie, result.token || '', {
      httpOnly: true, sameSite: 'strict', secure: access.mode === 'shared' || request.nextUrl.protocol === 'https:', path: '/',
      maxAge: result.token ? (scope.mode === 'shared' ? workspaceDuration : sessionDuration) : 0,
    });
    if (scope.workspace && result.token) response.cookies.set(workspaceCookie, scope.workspace, {
      httpOnly: true, sameSite: 'strict', secure: true, path: '/', maxAge: workspaceDuration,
    });
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
