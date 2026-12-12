export function waveDuration(buffer:Buffer) {
  if (buffer.length < 44 || buffer.toString("ascii",0,4)!=="RIFF" || buffer.toString("ascii",8,12)!=="WAVE" || buffer.readUInt32LE(4)!==buffer.length-8) throw new Error("PCM形式のWAVを選んでください。");
  let bytesPerSecond=0, alignment=0, dataSize=0;
  for(let offset=12;offset+8<=buffer.length;) {
    const tag=buffer.toString("ascii",offset,offset+4), size=buffer.readUInt32LE(offset+4), start=offset+8;
    if(start+size+(size%2)>buffer.length) throw new Error("WAVのデータが途中で切れています。");
    if(tag==="fmt " && size>=16) {
      const channels=buffer.readUInt16LE(start+2), rate=buffer.readUInt32LE(start+4), bits=buffer.readUInt16LE(start+14);
      alignment=channels*bits/8;
      if(buffer.readUInt16LE(start)!==1 || ![1,2].includes(channels) || ![8,16,24,32].includes(bits) ||
         rate<8000 || rate>192000 || buffer.readUInt16LE(start+12)!==alignment || buffer.readUInt32LE(start+8)!==rate*alignment) throw new Error("モノラルまたはステレオのPCM形式WAVを選んでください。");
      bytesPerSecond=rate*alignment;
    }
    if(tag==="data") dataSize=size;
    offset=start+size+(size%2);
  }
  const duration=Math.floor(dataSize/bytesPerSecond);
  if(!alignment || dataSize%alignment!==0 || duration<1 || duration>1800) throw new Error("1秒以上30分以下のWAVを選んでください。");
  return duration;
}

export function audioResponse(buffer:Buffer, request:Request, mime="audio/wav", cache="private, no-store") {
  const headers = new Headers({"Content-Type":mime,"Accept-Ranges":"bytes","Cache-Control":cache});
  const range = request.headers.get("Range");
  if (!range) {
    headers.set("Content-Length",String(buffer.length));
    return new Response(Uint8Array.from(buffer),{headers});
  }
  const match=/^bytes=(\d*)-(\d*)$/.exec(range);
  const start=match && (match[1] ? Number(match[1]) : Math.max(0,buffer.length-Number(match[2])));
  const end=match && (match[1] && match[2] ? Math.min(Number(match[2]),buffer.length-1) : buffer.length-1);
  if(start===null || end===null || start>=buffer.length || start>end) {
    headers.set("Content-Range","bytes */"+buffer.length);
    return new Response(null,{status:416,headers});
  }
  headers.set("Content-Range",`bytes ${start}-${end}/${buffer.length}`);
  headers.set("Content-Length",String(end-start+1));
  return new Response(Uint8Array.from(buffer.subarray(start,end+1)),{status:206,headers});
}
