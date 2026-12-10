'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ActionInput, Bootstrap, Track } from '@/types';

export async function request<T=Record<string,unknown>>(url:string, options?:RequestInit):Promise<T> {
  const response=await fetch(url,{...options, headers:{...(options?.body instanceof FormData?{}:{'Content-Type':'application/json'}),...options?.headers},cache:'no-store'});
  const result=await response.json().catch(()=>({error:'サーバーから応答を取得できませんでした。'}));
  if(!response.ok)throw new Error(result.error||'処理を完了できませんでした。もう一度お試しください。');
  return result as T;
}
type AppContextValue = {
  data:Bootstrap|null; loading:boolean; error:string; refresh:()=>Promise<void>;
  act:(input:ActionInput,success?:string)=>Promise<boolean>; toast:(message:string)=>void;
  auth:(tab?:'login'|'register')=>void; authTab:'login'|'register'|null; setAuthTab:(tab:'login'|'register'|null)=>void;
  track:Track|null; playing:boolean; position:number; duration:number; volume:number; setVolume:(n:number)=>void;
  play:(track:Track,queue?:Track[])=>void; togglePlay:()=>void; seek:(seconds:number)=>void;
  next:()=>void; previous:()=>void; queue:Track[]; shuffle:boolean; setShuffle:(v:boolean)=>void;
  repeat:'off'|'all'|'one'; setRepeat:(v:'off'|'all'|'one')=>void;
};
const AppContext=createContext<AppContextValue|null>(null);
export function useApp(){const c=useContext(AppContext);if(!c)throw new Error('AppProvider is required');return c;}
export function AppProvider({children}:{children:ReactNode}){
  const [data,setData]=useState<Bootstrap|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
  const [authTab,setAuthTab]=useState<'login'|'register'|null>(null),[messages,setMessages]=useState<{id:number;text:string}[]>([]);
  const [trackId,setTrackId]=useState<string|null>(null),[playing,setPlaying]=useState(false),[position,setPosition]=useState(0),[duration,setDuration]=useState(0),[volume,setVolumeState]=useState(.65);
  const [queue,setQueue]=useState<Track[]>([]),[shuffle,setShuffle]=useState(false),[repeat,setRepeat]=useState<'off'|'all'|'one'>('off');
  const audio=useRef<HTMLAudioElement>(null),wantsPlay=useRef(false),session=useRef<string|null>(null),played=useRef(0),lastTick=useRef(0),lastReport=useRef(0),didSeek=useRef(false),sessionStarting=useRef(false);
  const playbackGeneration = useRef(0);
  const track=data?.tracks.find(t=>t.id===trackId)??null;
  const toast=useCallback((message:string)=>{const id=Date.now()+Math.random();setMessages(m=>[...m.slice(-2),{id,text:message}]);setTimeout(()=>setMessages(m=>m.filter(x=>x.id!==id)),5500);},[]);
  const refresh=useCallback(async()=>{try{const fresh=await request<Bootstrap>('/api/bootstrap');setData(fresh);setError('');}catch(e){setError((e as Error).message);}finally{setLoading(false);}},[]);
  useEffect(()=>{void refresh();try{const stored=localStorage.getItem('reson-v31-volume');if(stored!==null)setVolumeState(Math.max(0,Math.min(1,Number(stored)||0)));}catch{}},[refresh]);
  const auth=useCallback((tab:'login'|'register'='login')=>setAuthTab(tab),[]);
  const act=useCallback(async(input:ActionInput,success?:string)=>{if(!data?.user){auth();return false;}try{await request('/api/actions',{method:'POST',body:JSON.stringify(input)});await refresh();if(success)toast(success);return true;}catch(e){toast((e as Error).message);return false;}},[data?.user,auth,refresh,toast]);
  const report = useCallback((ended = false) => {
    const sessionId = session.current;
    if (!sessionId) return;
    const completed = ended && !didSeek.current;
    const duration = audio.current?.duration ?? 0;
    const seconds = completed && Number.isFinite(duration) ? duration : Math.floor(played.current);
    void request<{ remainingSeconds: number | null }>('/api/actions', {
      method: 'POST', keepalive: true,
      body: JSON.stringify({ type: 'playback_progress', sessionId, seconds, completed }),
    }).then(({ remainingSeconds }) => {
      if (remainingSeconds === 0 && session.current === sessionId && !audio.current?.paused) {
        audio.current?.pause();
        toast('Freeプランの今月の再生上限15時間に達しました。');
      }
    }).catch(() => {});
  }, [toast]);
  const play=useCallback((target:Track,newQueue?:Track[])=>{
    if(target.id===trackId&&audio.current){wantsPlay.current=audio.current.paused;if(audio.current.paused)void audio.current.play().catch(()=>toast('再生を開始できませんでした。もう一度再生ボタンを押してください。'));else audio.current.pause();return;}
    report();playbackGeneration.current++;session.current=null;sessionStarting.current=false;played.current=0;lastReport.current=0;didSeek.current=false;wantsPlay.current=true;
    if(newQueue)setQueue(newQueue);else if(!queue.some(t=>t.id===target.id))setQueue(data?.tracks.filter(t=>t.status==='active')??[target]);
    setPosition(0);setDuration(target.duration);setTrackId(target.id);
  },[data?.tracks,queue,report,toast,trackId]);
  useEffect(()=>{const element=audio.current;if(!element||!trackId)return;element.src=`/api/audio/${encodeURIComponent(trackId)}`;element.load();if(wantsPlay.current)void element.play().catch(()=>{setPlaying(false);toast('音源を再生できませんでした。再生ボタンでお試しください。');});return()=>{element.pause();};},[trackId,toast]);
  const togglePlay=useCallback(()=>{if(audio.current&&trackId){if(audio.current.paused){wantsPlay.current=true;void audio.current.play().catch(()=>toast('再生できませんでした。もう一度お試しください。'));}else {wantsPlay.current=false;audio.current.pause();}}else {const first=data?.tracks.find(t=>t.status==='active');if(first)play(first);}},[data?.tracks,play,toast,trackId]);
  const next = useCallback(() => {
    if (!queue.length) return;
    const index = queue.findIndex(t => t.id === trackId);
    if (queue.length === 1 && trackId === queue[0].id) {
      const element = audio.current;
      if (element) {
        element.currentTime = 0;
        if (element.paused) void element.play().catch(() => toast('再生できませんでした。'));
      }
      return;
    }
    const offset = shuffle ? 1 + Math.floor(Math.random() * (queue.length - 1)) : 1;
    play(queue[(index + offset) % queue.length]);
  }, [queue, trackId, shuffle, play, toast]);
  const previous=useCallback(()=>{if(audio.current&&audio.current.currentTime>3){audio.current.currentTime=0;setPosition(0);didSeek.current=true;return;}if(queue.length){const index=queue.findIndex(t=>t.id===trackId);play(queue[(index-1+queue.length)%queue.length]);}},[play,queue,trackId]);
  const seek=useCallback((seconds:number)=>{if(audio.current&&Number.isFinite(seconds)){audio.current.currentTime=Math.max(0,Math.min(audio.current.duration||0,seconds));setPosition(seconds);didSeek.current=true;}},[]);
  const setVolume=useCallback((n:number)=>{const value=Math.max(0,Math.min(1,n));setVolumeState(value);try{localStorage.setItem('reson-v31-volume',String(value));}catch{}},[]);
  useEffect(()=>{if(audio.current)audio.current.volume=volume;},[volume]);
  useEffect(()=>{const timer=setInterval(()=>{const element=audio.current;const now=performance.now();if(element&&!element.paused&&!element.seeking&&element.readyState>=2){if(lastTick.current)played.current+=Math.min(2,(now-lastTick.current)/1000);if(played.current-lastReport.current>=15){report();lastReport.current=played.current;}}lastTick.current=now;},1000);return()=>clearInterval(timer);},[report]);
  useEffect(()=>{const handler=(event:KeyboardEvent)=>{if(event.code==='Space'&&event.target===document.body){event.preventDefault();togglePlay();}};document.addEventListener('keydown',handler);return()=>document.removeEventListener('keydown',handler);},[togglePlay]);
  useEffect(()=>{const handler=()=>report();window.addEventListener('pagehide',handler);return()=>window.removeEventListener('pagehide',handler);},[report]);
  async function onPlay() {
    setPlaying(true);
    lastTick.current = performance.now();
    if (!data?.user || !trackId || session.current || sessionStarting.current) return;
    sessionStarting.current = true;
    const generation = playbackGeneration.current;
    try {
      const { sessionId } = await request<{ sessionId: string }>('/api/actions', {
        method: 'POST', body: JSON.stringify({ type: 'playback_start', trackId }),
      });
      if (generation === playbackGeneration.current) session.current = sessionId;
    } catch (e) {
      if (generation !== playbackGeneration.current) return;
      toast((e as Error).message);
      audio.current?.pause();
    } finally {
      if (generation === playbackGeneration.current) sessionStarting.current = false;
    }
  }
  function onEnded() {
    report(true);
    playbackGeneration.current++;
    played.current = 0;
    lastReport.current = 0;
    session.current = null;
    sessionStarting.current = false;
    didSeek.current = false;
    if (repeat === 'one' && audio.current) {
      audio.current.currentTime = 0;
      void audio.current.play().catch(() => setPlaying(false));
    } else if (repeat === 'all' || queue.findIndex(t=>t.id===trackId)<queue.length-1) {
      next();
    } else {
      setPlaying(false);
    }
  }
  return <AppContext.Provider value={{data,loading,error,refresh,act,toast,auth,authTab,setAuthTab,track,playing,position,duration,volume,setVolume,play,togglePlay,seek,next,previous,queue,shuffle,setShuffle,repeat,setRepeat}}>
    {children}
    <audio ref={audio} preload="metadata" onPlay={()=>void onPlay()} onPause={()=>{setPlaying(false);report();}} onTimeUpdate={()=>setPosition(audio.current?.currentTime??0)} onLoadedMetadata={()=>setDuration(audio.current?.duration??track?.duration??0)} onEnded={onEnded} onError={()=>{if(trackId)toast('音源を読み込めませんでした。ネットワークを確認し、再生し直してください。');}}/>
    <div className="toast-stack" aria-live="polite" aria-atomic="true">{messages.map(m=><div role="status" className="toast" key={m.id}>{m.text}<button aria-label="通知を閉じる" onClick={()=>setMessages(v=>v.filter(x=>x.id!==m.id))}>×</button></div>)}</div>
  </AppContext.Provider>;
}
