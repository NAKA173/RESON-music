'use client';
import { useApp } from './app-context';
import { Discovery, Explore, Search, ArtistDetail, TrackDetail } from './discovery';
import { Feed, Library, Playlists, SupportHistory, Profile, Notifications, Invite } from './social';
import { Pricing, Transparency, Studio, Upload, Settings, AuthPage, Legal } from './product';
export function Workspace({path}:{path:string[]}){
  const {loading,error,refresh}=useApp();
  if(loading)return <div className="loading-skeleton" role="status" aria-label="音楽を読み込んでいます"><div/><div/><div/><span>音楽を読み込んでいます…</span></div>;
  if(error)return <div className="empty"><h1>音楽を読み込めませんでした</h1><p>{error}</p><button className="button primary" onClick={()=>void refresh()}>再読み込み</button></div>;
  switch(path[0]){
    case undefined:return <Discovery/>;
    case 'explore':return <Explore/>;
    case 'search':return <Search/>;
    case 'artists':return <ArtistDetail id={path[1]}/>;
    case 'tracks':return <TrackDetail id={path[1]}/>;
    case 'feed':return <Feed/>;
    case 'library':return <Library/>;
    case 'playlists':return <Playlists id={path[1]}/>;
    case 'support':return <SupportHistory/>;
    case 'profile':return <Profile/>;
    case 'notifications':return <Notifications/>;
    case 'invite':return <Invite/>;
    case 'pricing':return <Pricing/>;
    case 'transparency':return <Transparency/>;
    case 'studio':return <Studio/>;
    case 'upload':return <Upload/>;
    case 'settings':return <Settings/>;
    case 'auth':return <AuthPage/>;
    case 'privacy':return <Legal privacy/>;
    case 'terms':return <Legal/>;
    default:return null;
  }
}
