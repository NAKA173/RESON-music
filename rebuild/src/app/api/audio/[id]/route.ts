import { audioResponse } from '../../../../server/audio';
import { api } from '../../../../server/http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:Request,context:{params:Promise<{id:string}>}) { const {id}=await context.params; return api(()=>audioResponse(request,id)); }
export async function HEAD(request:Request,context:{params:Promise<{id:string}>}) { const {id}=await context.params; return api(()=>audioResponse(request,id)); }
