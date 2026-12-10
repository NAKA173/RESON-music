import {notFound} from 'next/navigation';
import {Workspace} from '@/components/workspace';
const allowed=new Set(['explore','search','artists','tracks','feed','library','playlists','support','profile','notifications','invite','pricing','transparency','studio','upload','settings','auth','privacy','terms']);
export default async function Page({params}:{params:Promise<{path?:string[]}>}) {
  const {path=[]}=await params;
  if (path.length>2 || (path.length>0 && !allowed.has(path[0])) ||
    (path.length>1 && !['artists','tracks','playlists'].includes(path[0]))) notFound();
  return <Workspace path={path}/>;
}
