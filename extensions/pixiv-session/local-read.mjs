import {validId} from "./catalog.mjs";
export async function readLocal(kind,id) {
  if(!["users","artworks"].includes(kind)||!validId(id))return {state:"unavailable"};
  const tabs=await chrome.tabs.query({url:"https://www.pixiv.net/*",currentWindow:true});
  const tab=tabs.find(t=>t.active&&t.status==="complete")||tabs.find(t=>t.status==="complete");
  if(!tab?.id)return {state:"no-tab"};
  const [execution]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:"ISOLATED",func:async(kind,id)=>{
    if(location.origin!=="https://www.pixiv.net"||!["users","artworks"].includes(kind)||!/^[1-9]\d{0,11}$/.test(id))return {state:"unavailable"};
    try {
      const endpoint=kind==="users"?"/ajax/user/"+id+"/profile/all?lang=en":"/ajax/illust/"+id+"?lang=en";
      const r=await fetch(endpoint,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:AbortSignal.timeout(10000)});
      if(!r.ok)return {state:[401,403].includes(r.status)?"access":"unavailable"};
      const data=await r.json(), b=data.body;
      if(data.error||!b||typeof b!=="object")return {state:"unavailable"};
      if(kind==="users"){
        const extract=g=>g&&typeof g==="object"&&!Array.isArray(g)?Object.fromEntries(Object.keys(g).filter(k=>/^[1-9]\d{0,11}$/.test(k)).map(k=>[k,null])):{};
        return {state:"ready",body:{illusts:extract(b.illusts),manga:extract(b.manga),shouldShowSensitiveNotice:b.shouldShowSensitiveNotice===true}};
      }
      if(String(b.illustId||b.id)!==id)return {state:"unavailable"};
      const number=v=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0?v:null;
      const str=v=>typeof v==="string"?v.slice(0,200):"";
      const sensitive=Number(b.xRestrict)>0;
      return {state:"ready",body:{id,title:sensitive?"":str(b.illustTitle||b.title),author:str(b.userName),pages:number(b.pageCount),likes:number(b.likeCount),views:number(b.viewCount),bookmarks:number(b.bookmarkCount),sensitive}};
    }catch{return {state:"unavailable"};}
  },args:[kind,id]});
  return execution?.result||{state:"unavailable"};
}
