import type { MetadataRoute } from "next";
export default function manifest():MetadataRoute.Manifest {
  return {name:"RESON",short_name:"RESON",start_url:"/",display:"standalone",background_color:"#141613",theme_color:"#141613",lang:"ja",icons:[{src:"/icon-192.png",sizes:"192x192",type:"image/png"},{src:"/icon-512.png",sizes:"512x512",type:"image/png"}]};
}
