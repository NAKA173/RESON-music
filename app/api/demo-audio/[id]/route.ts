import { tracks } from "@/lib/catalog";
import { demoWave } from "@/lib/demo-audio";
import { audioResponse } from "@/lib/media";
export const runtime = "nodejs";
const cache = new Map<string,Buffer>();
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  const index=tracks.findIndex(track=>track.id===id);
  if(index<0) return new Response(null,{status:404});
  let wave=cache.get(id);
  if(!wave) { wave=demoWave(tracks[index].duration,index); cache.set(id,wave); }
  return audioResponse(wave,request,"audio/wav","public, max-age=86400");
}
