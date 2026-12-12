import { NextRequest, NextResponse } from 'next/server';
import { ApiError, getArtistExport, getSnapshot, performAction, sessionCookie, sessionDuration } from '../../../lib/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function errorResponse(error: unknown) {
  if (error instanceof ApiError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(error);
  return NextResponse.json({ error: '処理に失敗しました。時間をおいてからもう一度お試しください。' }, { status: 500 });
}

export function GET(request: NextRequest) {
  try {
    const token = request.cookies.get(sessionCookie)?.value;
    if (request.nextUrl.searchParams.get('export') === 'artist') {
      const data = getArtistExport(token);
      return NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store', 'Content-Disposition': 'attachment; filename="reson-artist-export.json"' } });
    }
    const snapshot = getSnapshot(token, request.nextUrl.searchParams.get('month') || undefined);
    return NextResponse.json(snapshot, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}

function isSameSite(request: NextRequest) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false;
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get('host');
  } catch {
    return false;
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
    const host = request.headers.get('host');
    if (!isSameSite(request)) throw new ApiError(403, 'このページからは操作を送れません。');
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') throw new ApiError(415, 'JSONで送信してください。');
    const input = await readInput(request);
    const isLoopback = /^localhost(?::\d+)?$|^127\.0\.0\.1(?::\d+)?$|^\[::1\](?::\d+)?$/i.test(host || '');
    const result = performAction(input, request.cookies.get(sessionCookie)?.value, isLoopback);
    const response = NextResponse.json(result.body, { headers: { 'Cache-Control': 'private, no-store' } });
    if (result.token !== undefined) response.cookies.set(sessionCookie, result.token || '', {
      httpOnly: true, sameSite: 'strict', secure: request.nextUrl.protocol === 'https:', path: '/',
      maxAge: result.token ? sessionDuration : 0,
    });
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
