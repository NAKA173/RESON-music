import { uploadRequest } from '../../../server/audio';
import { api } from '../../../server/http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export function POST(request:Request) { return api(()=>uploadRequest(request)); }
export function PUT(request:Request) { return api(()=>uploadRequest(request)); }
