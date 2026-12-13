import { setTimeout as sleep } from "node:timers/promises";
const id = process.argv[2], expected = Number(process.argv[3]);
if (!/^[1-9]\d{0,9}$/.test(id || "") || !Number.isSafeInteger(expected) || expected < 1) throw Error("Provide artwork ID and expected count");
const url = "https://fxt-pi.vercel.app/pixiv/artworks/" + id + "?utm_source=chatgpt.com";
for(let attempt=1;attempt<=8;attempt++) {
  try {
    const response=await fetch(url,{headers:{"Cache-Control":"no-cache",Accept:"text/html"},cache:"no-store",signal:AbortSignal.timeout(15000),redirect:"error"});
    const html=await response.text();
    const images=Number(/data-pixiv-images="(\d+)"/.exec(html)?.[1]||0);
    const complete=/data-pixiv-complete="true"/.test(html);
    const thumbnails=(html.match(/class="galleryThumbnail"/g)||[]).length;
    console.log(JSON.stringify({attempt,status:response.status,images,complete,thumbnails}));
    if(response.ok && images===expected && complete && thumbnails===expected) process.exit(0);
  } catch { console.log(JSON.stringify({attempt,unavailable:true})); }
  if(attempt<8) await sleep(6000);
}
throw Error("Production gallery did not expose the expected complete image count");
