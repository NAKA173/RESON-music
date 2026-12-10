import { reportRequest } from '../../../server/report';
import { api } from '../../../server/http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export function GET(request:Request) { return api(()=>reportRequest(request)); }
