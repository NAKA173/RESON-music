import { actionRequest } from '../../../server/actions';
import { api } from '../../../server/http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export function POST(request:Request) { return api(()=>actionRequest(request)); }
