export type Artist = {id:string;name:string;scene:string;genre:string;bio:string;image?:string;links?:{label:string;url:string}[]};
export type Track = {id:string;artistId:string;title:string;duration:number;audio?:string;image?:string;status?:string;ai?:boolean};
export type Recommendation = {id:string;from:string;to:string;reason:string;comment?:string;trackId?:string};
export type Relation = {id:string;from:string;to:string;kind:string};
export type Event = {id:string;title:string;venue:string;date:string;artistIds:string[];url?:string};
export type Post = {id:string;artistId:string;body:string;date:string};
export const scenes = [
  {id:"kansai",name:"奈良・大阪",description:"奈良と大阪のライブハウスで活動するバンド。共演したバンドのページから次の音楽を探せます。"},
  {id:"school",name:"学生バンド",description:"軽音コンテストをきっかけに、学校や地域を越えて出会ったバンド。"},
];
export const artists: Artist[] = [
  {id:"yoake",name:"夜明けの途中",scene:"kansai",genre:"オルタナティブ",bio:"奈良・大阪で活動する4人組。歪んだギターと、静かに近づいてくるメロディ。",image:"/art/yoake.webp"},
  {id:"neon",name:"ネオンの庭",scene:"kansai",genre:"ドリームポップ",bio:"大阪の3人組。夜の帰り道で聴きたくなるドリームポップを作っています。",image:"/art/neon.webp"},
  {id:"paper",name:"Paper Lantern",scene:"kansai",genre:"インディーロック",bio:"奈良を中心に活動中。ライブでは曲ごとに楽器を持ち替えます。",image:"/art/paper.webp"},
  {id:"platform",name:"空席のホーム",scene:"school",genre:"ギターポップ",bio:"学校の軽音部で出会った4人。放課後のスタジオで曲を作っています。",image:"/art/platform.webp"},
  {id:"slow",name:"スロウモーニング",scene:"school",genre:"弾き語り",bio:"ギターと声で活動中。ライブ予定とおすすめのバンドを更新します。",image:"/art/slow.webp"},
  {id:"blue",name:"BLUEROOM",scene:"school",genre:"エレクトロニカ",bio:"シンセとギターの二人組。少し暗い部屋で、それぞれが作った音を合わせます。",image:"/art/blue.webp"},
];
export const tracks: Track[] = [
  ["after", "yoake", "朝が来るまで", 66],
  ["garden", "neon", "夜をほどく", 61],
  ["glow", "paper", "紙のランタン", 57],
  ["home", "platform", "終電の窓", 62],
  ["bluehour", "blue", "Blue Hour", 54],
  ["tunnel", "yoake", "地下道の灯", 72],
].map(([id,artistId,title,duration])=>({id:String(id),artistId:String(artistId),title:String(title),duration:Number(duration),audio:"/api/demo-audio/"+id,status:"approved"}));
export const recommendations: Recommendation[] = [
  {id:"r-neon",from:"yoake",to:"neon",reason:"共演した",comment:"十三で一緒に鳴らした夜が忘れられない。最後のコーラスまで聴いてみてほしい。",trackId:"garden"},
  {id:"r-paper",from:"yoake",to:"paper",reason:"単純に好き",comment:"ドラムが一拍目を叩いた瞬間に、空気が変わります。",trackId:"glow"},
  {id:"r-platform",from:"neon",to:"platform",reason:"影響を受けた",comment:"コンテストで出会った4人。どの曲もイントロから好きです。",trackId:"home"},
  {id:"r-blue",from:"paper",to:"blue",reason:"共演した",comment:"音の重なりがきれいで、ライブのあともずっと聴いています。",trackId:"bluehour"},
  {id:"r-slow",from:"platform",to:"slow",reason:"単純に好き",comment:"同じ学校の先輩。弾き語りで出る次のライブも楽しみです。"},
];
export const relations: Relation[] = [
  {id:"rel1",from:"yoake",to:"neon",kind:"共演した"},{id:"rel2",from:"neon",to:"platform",kind:"影響を受けた"},{id:"rel3",from:"paper",to:"blue",kind:"共演した"},
];
export const events: Event[] = [
  {id:"e1",title:"地下室の音 vol. 05",venue:"奈良・架空のライブハウス",date:"2027-01-23T18:30:00+09:00",artistIds:["yoake","neon","paper"]},
  {id:"e2",title:"放課後セッション",venue:"大阪・架空のイベント会場",date:"2027-02-06T17:00:00+09:00",artistIds:["platform","slow","blue"]},
];
export const posts: Post[] = [
  {id:"p1",artistId:"yoake",body:"新曲「朝が来るまで」を公開しました。1月のライブでも演奏します。",date:"2026-12-11T18:00:00+09:00"},
  {id:"p2",artistId:"neon",body:"次のライブに向けて、新しいアレンジで練習しています。",date:"2026-12-08T18:00:00+09:00"},
];
