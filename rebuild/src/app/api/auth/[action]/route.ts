import { authAction, verifyEmail } from '../../../../server/auth';
import { api, requireThat } from '../../../../server/http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request:Request,context:{params:Promise<{action:string}>}) {
  const {action}=await context.params; return api(()=>authAction(request,action));
}
export async function GET(request:Request,context:{params:Promise<{action:string}>}) {
  const {action}=await context.params; return api(()=>{requireThat(action==='verify',405,'この操作にはPOSTを使用してください。');return verifyEmail(request);});
}
