import { bootstrap } from '../../../server/catalog';
import { api, json } from '../../../server/http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export function GET(request:Request) { return api(()=>json(bootstrap(request))); }
