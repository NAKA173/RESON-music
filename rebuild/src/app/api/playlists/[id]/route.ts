import { playlistDetail } from '@/server/catalog';
import { api, json } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return api(() => json(playlistDetail(request, id)));
}
