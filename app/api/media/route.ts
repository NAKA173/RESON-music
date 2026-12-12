import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { ApiError, sessionCookie, canReadUpload, registerUpload, getTrackMedia } from "@/lib/server";
import { audioResponse, waveDuration } from "@/lib/media";
import { requestAccess, sameSite } from "@/lib/request-access";

export const runtime = "nodejs";
const directory = () => join(process.env.RESON_DATA_DIR || join(process.cwd(),".reson"),"audio");
const limit = 20*1024*1024;
const validKey = (key:string) => /^[a-f0-9-]{36}\.wav$/.test(key);
export async function POST(request:NextRequest) {
  const access = requestAccess(request.headers);
  if(access.mode !== "local" || !request.headers.has("origin") || !sameSite(request.headers, access)) return Response.json({error:"このページからアップロードしてください。"},{status:403});
  const token=request.cookies.get(sessionCookie)?.value;
  if(!token) return Response.json({error:"ログインしてください。"},{status:401});
  if(Number(request.headers.get("content-length"))>limit) return Response.json({error:"音源は20 MB以下にしてください。"},{status:413});
  let target:string|undefined;
  try {
    if(!request.body) return Response.json({error:"WAVファイルを選んでください。"},{status:400});
    const reader=request.body.getReader(); const chunks:Buffer[]=[]; let size=0;
    for(;;) {
      const {value,done}=await reader.read();
      if(done) break;
      size+=value.byteLength;
      if(size>limit){await reader.cancel();return Response.json({error:"音源は20 MB以下にしてください。"},{status:413});}
      chunks.push(Buffer.from(value));
    }
    const wave=Buffer.concat(chunks);
    let duration:number;
    try { duration=waveDuration(wave); } catch (error) { return Response.json({error:(error as Error).message},{status:400}); }
    const fileKey=randomUUID()+".wav";
    await mkdir(directory(),{recursive:true});
    target=join(directory(),fileKey);
    await writeFile(target,wave,{flag:"wx"});
    registerUpload(token,fileKey,"audio/wav",size,duration);
    return Response.json({fileKey,duration});
  } catch (error) {
    if(target) await unlink(target).catch(()=>{});
    if(error instanceof ApiError) return Response.json({error:error.message},{status:error.status});
    return Response.json({error:"音源を保存できませんでした。ログイン状態を確認してください。"},{status:400});
  }
}
export async function GET(request:NextRequest) {
  if(requestAccess(request.headers).mode !== "local") return new Response(null,{status:404});
  const track=request.nextUrl.searchParams.get("track");
  const own=request.nextUrl.searchParams.get("file");
  const media=track ? getTrackMedia(track) : own && validKey(own) && canReadUpload(request.cookies.get(sessionCookie)?.value,own) ? {fileKey:own,mime:"audio/wav"} : undefined;
  if(!media || !validKey(media.fileKey)) return new Response(null,{status:404});
  try { return audioResponse(await readFile(join(directory(),media.fileKey)),request,media.mime); }
  catch { return new Response(null,{status:404}); }
}
