import { getPixivArtwork, phixivStatusId } from "../app/pixiv-data.mjs";
import { pixivImageSource } from "../app/pixiv-url.mjs";
const id = process.argv[2];
if (!/^[1-9]\d{0,9}$/.test(id || "")) throw new Error("Provide a numeric artwork ID");
let calls = 0;
const fetcher = async (url, options) => {
  calls++;
  const response = await fetch(url, options);
  const encoded = /\/statuses\/(\d+)$/.exec(url)?.[1];
  if (encoded) {
    const requested = Number(BigInt(encoded) & 65535n);
    if (!response.ok) console.log(JSON.stringify({requested, status:response.status}));
    else {
      try {
        const json = await response.clone().json();
        const pages = Array.isArray(json.media_attachments) ? json.media_attachments.map(media => {
          try { const source = new URL(media.url); const path = source.pathname; return {type:media.type, page: /_p(\d+)(?:_|\.)/.exec(path)?.[1] ?? null, allowed: Boolean(pixivImageSource(media.url)), host: source.hostname, canonicalFilename: path.split("/").at(-1).startsWith(id+"_p")}; } catch { return {type:media.type,page:null}; }
        }) : [];
        console.log(JSON.stringify({requested,status:response.status,artworkMatches:String(json.id)===id,count:pages.length,pages}));
      } catch { console.log(JSON.stringify({requested,status:response.status,invalidJson:true})); }
    }
  } else console.log(JSON.stringify({publicMetadata: true,status: response.status}));
  return response;
};
for (const index of [0,3,58,999,65535]) {
  try { const response=await fetcher("https://www.phixiv.net/api/v1/statuses/"+phixivStatusId(id,index,index===0?2:0),{headers:{Accept:"application/json"},signal:AbortSignal.timeout(6000),redirect:"error",cache:"no-store"}); await response.body?.cancel(); } catch { console.log(JSON.stringify({requested:index,unavailable:true})); }
}
const result=await getPixivArtwork(id,fetcher);
console.log(JSON.stringify({state:result.state,total:result.item?.total??null,images:result.item?.images.length??0,complete:result.item?.complete??false,calls}));

const expected = process.env.EXPECTED_IMAGES ? Number(process.env.EXPECTED_IMAGES) : null;
if (expected !== null && (result.item?.images.length !== expected || !result.item?.complete)) {
  throw new Error("Live gallery validation failed: expected "+expected+" complete images, got "+(result.item?.images.length??0));
}
