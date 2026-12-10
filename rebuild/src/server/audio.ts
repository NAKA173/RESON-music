import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { requireUser, viewer } from './auth';
import { accessibleTrack, listeningSeconds, n, s, type Row } from './catalog';
import { one, run, storageFile } from './db';
import { assertOrigin, boundedBytes, entityId, json, newId, now, rateLimit, requireThat, str, tags } from './http';

const SAMPLE_RATE=16000;
/** Original, code-composed chord studies. No artist recording or third-party sample is used. */
export function synthesizeWav(id: string, duration: number): Buffer {
  const frames=Math.round(duration*SAMPLE_RATE), out=Buffer.alloc(44+frames*2);
  out.write('RIFF',0);out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);out.writeUInt32LE(SAMPLE_RATE,24);out.writeUInt32LE(SAMPLE_RATE*2,28);out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(frames*2,40);
  const index=Number(id.replace(/\D/g,''))||1;
  const roots=[130.8128,146.8324,164.8138,174.6141,195.9977,220.0];
  const root=roots[(index-1)%roots.length];
  const progression=[1,Math.pow(2,-5/12),Math.pow(2,-2/12),Math.pow(2,-7/12)];
  for(let i=0;i<frames;i++) {
    const time=i/SAMPLE_RATE,bar=Math.floor(time/8),phase=(time%8)/8;
    const frequency=root*progression[bar%4];
    const envelope=Math.sin(Math.PI*phase)**0.65;
    const fade=Math.min(1,time/2,(duration-time)/3);
    const chord=(Math.sin(2*Math.PI*frequency*time)+0.48*Math.sin(2*Math.PI*frequency*Math.pow(2,4/12)*time+0.5)+0.35*Math.sin(2*Math.PI*frequency*1.5*time+1.2))/1.83;
    const melodyFrequency=frequency*Math.pow(2,[12,16,19,14,12,7,11,14][Math.floor(time/2)%8]/12);
    const melody=Math.sin(2*Math.PI*melodyFrequency*time)*Math.exp(-(time%2)*2.3)*0.18;
    const pulse=0.84+0.16*Math.sin(2*Math.PI*0.12*time);
    const sample=Math.max(-1,Math.min(1,(chord*0.18*envelope+melody*0.1)*fade*pulse));
    out.writeInt16LE(Math.round(sample*32767),44+i*2);
  }
  return out;
}

export function audioResponse(request: Request, id: string): Response {
  const user=viewer(request),track=accessibleTrack(entityId(id,'楽曲'),user);
  requireThat(!user || user.plan!=='free' || listeningSeconds(user.id)<15*3600,402,'Freeプランの今月の再生上限15時間に達しました。');
  let filename: string;
  if(n(track,'is_seed')) {
    filename=storageFile('audio',`${id}.wav`);
    if(!existsSync(filename)) writeFileSync(filename,synthesizeWav(id,n(track,'duration')),{mode:0o600,flag:'wx'});
  } else {
    requireThat(s(track,'file_name'),404,'音源が見つかりません。'); filename=storageFile('uploads',s(track,'file_name'));
  }
  requireThat(existsSync(filename),404,'音源ファイルが見つかりません。');
  const bytes=readFileSync(filename),size=bytes.length,range=request.headers.get('range');
  const headers:Record<string,string>={'Content-Type':n(track,'is_seed')?'audio/wav':s(track,'file_type'),'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':'inline'};
  if(range) {
    const match=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(!match || (!match[1]&&!match[2])) return new Response(null,{status:416,headers:{...headers,'Content-Range':`bytes */${size}`}});
    const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]));
    let end=match[1]?(match[2]?Number(match[2]):size-1):size-1;
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start) return new Response(null,{status:416,headers:{...headers,'Content-Range':`bytes */${size}`}});
    end=Math.min(size-1,end); headers['Content-Range']=`bytes ${start}-${end}/${size}`;headers['Content-Length']=String(end-start+1);
    return new Response(request.method==='HEAD'?null:new Uint8Array(bytes.subarray(start,end+1)),{status:206,headers});
  }
  headers['Content-Length']=String(size);
  return new Response(request.method==='HEAD'?null:new Uint8Array(bytes),{headers});
}

export type AudioInspection={ extension:'wav'|'mp3'|'ogg'|'flac';mime:string;duration:number };
export function inspectAudio(bytes: Buffer): AudioInspection {
  requireThat(bytes.length>=44,400,'音源ファイルが短すぎるか、破損しています。');
  let result:AudioInspection|null=null;
  if(bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WAVE') {
    let rate=0,dataSize=0,format=0;
    for(let offset=12;offset+8<=bytes.length;) {
      const chunk=bytes.toString('ascii',offset,offset+4),length=bytes.readUInt32LE(offset+4),end=offset+8+length;
      requireThat(end<=bytes.length,400,'WAVファイルの構造が正しくありません。');
      if(chunk==='fmt ') { requireThat(length>=16,400,'WAV形式を確認してください。');format=bytes.readUInt16LE(offset+8);rate=bytes.readUInt32LE(offset+16); }
      if(chunk==='data') dataSize+=length;
      offset=end+(length%2);
    }
    requireThat((format===1||format===3)&&rate>0&&dataSize>0,400,'PCMまたはFloat形式のWAVを選択してください。');
    result={extension:'wav',mime:'audio/wav',duration:dataSize/rate};
  } else if(bytes.toString('ascii',0,4)==='fLaC') {
    requireThat((bytes[4]&127)===0&&bytes.readUIntBE(5,3)===34&&bytes.length>=42,400,'FLACのSTREAMINFOを読み取れません。');
    const packed=bytes.readBigUInt64BE(18),sampleRate=Number(packed>>44n),samples=Number(packed&((1n<<36n)-1n));
    requireThat(sampleRate>0&&samples>0,400,'FLACの長さを確認できません。');result={extension:'flac',mime:'audio/flac',duration:samples/sampleRate};
  } else if(bytes.toString('ascii',0,4)==='OggS') {
    const count=bytes[26],packet=27+count; let sampleRate=0,preSkip=0;
    requireThat(packet+19<=bytes.length,400,'Ogg識別ヘッダーが破損しています。');
    if(bytes.toString('ascii',packet,packet+8)==='OpusHead') { sampleRate=48000;preSkip=bytes.readUInt16LE(packet+10); }
    else if(bytes[packet]===1&&bytes.toString('ascii',packet+1,packet+7)==='vorbis') sampleRate=bytes.readUInt32LE(packet+12);
    requireThat(sampleRate>0,400,'Ogg VorbisまたはOpus音源を選択してください。');
    let granule=0n,offset=0;
    while(offset+27<=bytes.length) {
      requireThat(bytes.toString('ascii',offset,offset+4)==='OggS'&&bytes[offset+4]===0,400,'Oggページの構造が正しくありません。');
      const segments=bytes[offset+26],headerEnd=offset+27+segments;requireThat(headerEnd<=bytes.length,400,'Oggヘッダーが破損しています。');
      const position=bytes.readBigUInt64LE(offset+6);if(position<0x7fffffffffffffffn&&position>granule) granule=position;
      let bodySize=0;for(let i=offset+27;i<headerEnd;i++)bodySize+=bytes[i];
      offset=headerEnd+bodySize;requireThat(offset<=bytes.length,400,'Oggデータが破損しています。');
    }
    result={extension:'ogg',mime:'audio/ogg',duration:(Number(granule)-preSkip)/sampleRate};
  } else {
    let offset=0,seconds=0,frames=0;
    if(bytes.toString('ascii',0,3)==='ID3') {
      requireThat(bytes[6]<128&&bytes[7]<128&&bytes[8]<128&&bytes[9]<128,400,'MP3タグが破損しています。');
      offset=10+(bytes[6]<<21)+(bytes[7]<<14)+(bytes[8]<<7)+bytes[9]+((bytes[5]&16)?10:0);
    }
    while(offset+4<=bytes.length) {
      if(bytes.toString('ascii',offset,offset+3)==='TAG'&&bytes.length-offset===128) break;
      const h=bytes.readUInt32BE(offset),version=(h>>>19)&3,layer=(h>>>17)&3,bitIndex=(h>>>12)&15,sampleIndex=(h>>>10)&3;
      requireThat((h>>>21)===2047&&version!==1&&layer===1&&bitIndex>0&&bitIndex<15&&sampleIndex<3,400,'WAV・MP3・Ogg・FLACの音源を選択してください。MP3はMPEG Layer IIIに対応しています。');
      const bitrate=(version===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[bitIndex];
      const sampleRate=[44100,48000,32000][sampleIndex]/(version===3?1:version===2?2:4);
      const frameSize=Math.floor((version===3?144000:72000)*bitrate/sampleRate)+((h>>>9)&1);
      requireThat(offset+frameSize<=bytes.length,400,'MP3フレームが途中で切れています。');
      seconds+=(version===3?1152:576)/sampleRate;frames++;offset+=frameSize;
    }
    requireThat(frames>1,400,'音源の内容を確認できません。対応する音声ファイルを選択してください。');
    result={extension:'mp3',mime:'audio/mpeg',duration:seconds};
  }
  requireThat(result&&Number.isFinite(result.duration)&&result.duration>=1&&result.duration<=3600,400,'音源の長さは1秒〜60分にしてください。');
  return result;
}

export async function uploadRequest(request: Request):Promise<Response> {
  assertOrigin(request);const user=requireUser(request);rateLimit(`upload:${user.id}`,10,3600000);
  const artist=one<Row>('SELECT * FROM artists WHERE user_id=? AND deleted_at IS NULL AND status IN (?,?)',user.id,'active','pending');
  requireThat(artist,403,'アーティスト登録の申請後に音源をアップロードできます。');
  const contentType=request.headers.get('content-type'); requireThat(typeof contentType==='string' && contentType.startsWith('multipart/form-data;'),415,'ファイル送信形式が正しくありません。');
  const bytes=await boundedBytes(request,26*1024*1024); let form:FormData;
  try { form=await new Response(new Uint8Array(bytes),{headers:{'Content-Type':contentType}}).formData(); } catch { requireThat(false,400,'アップロード内容を読み取れませんでした。'); }
  requireThat(form.get('rightsAccepted')==='true',400,'音源の権利を保有し、配信条件に同意する必要があります。');
  const title=str(form.get('title'),'曲名',1,100),genre=str(form.get('genre'),'ジャンル',1,50),file=form.get('audio');
  requireThat(file instanceof File && file.size>0 && file.size<=25*1024*1024,400,'25MB以下の音源ファイルを選択してください。');
  const ai=form.get('isAi');requireThat(ai==='true'||ai==='false'||ai===null,400,'AI生成の申告を確認してください。');
  let tagInput:unknown=[];const rawTags=form.get('tags');
  if(typeof rawTags==='string'&&rawTags.trim()) { try { tagInput=rawTags.trim().startsWith('[')?JSON.parse(rawTags):rawTags.split(/[,、]/).map(t=>t.trim()).filter(Boolean); } catch { requireThat(false,400,'タグの形式を確認してください。'); } }
  const musicTags=tags(tagInput);if(ai==='true'&&!musicTags.includes('AI生成を含む'))musicTags.push('AI生成を含む');
  const audio=Buffer.from(await file.arrayBuffer()),inspection=inspectAudio(audio),id=newId('t'),filename=`${id}.${inspection.extension}`,target=storageFile('uploads',filename);
  writeFileSync(target,audio,{flag:'wx',mode:0o600});
  try {
    run('INSERT INTO tracks(id,artist_id,title,duration,genre,tags,cover,color,is_ai,release_date,file_name,file_type,status,visibility,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,s(artist,'id'),title,inspection.duration,genre,JSON.stringify(musicTags),'/artwork/t01.svg','#aebfb4',ai==='true'?1:0,now().slice(0,10),filename,inspection.mime,'pending','private',now(),now());
  } catch(error) { unlinkSync(target);throw error; }
  return json({ok:true,id,status:'pending',audioUrl:`/api/audio/${id}`,duration:inspection.duration,message:'音源を非公開で保存しました。本人のみ試聴できます。審査・著作権照合・登録料決済は未接続のため、一般公開は行っていません。'});
}
