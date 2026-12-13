import test from "node:test";
import assert from "node:assert/strict";
import {normalizePixivUrl,pixivImageSource} from "../app/pixiv-url.mjs";
import {getPixivArtwork,getPixivUser,parsePhixivArtwork,phixivStatusId,pixivText,parsePhixivLastPage} from "../app/pixiv-data.mjs";
import {pixivPanels,pixivComponent} from "../app/pixiv-preview.mjs";
import {servePixivImage} from "../app/pixiv-images.mjs";
const id="109546448", author="69634878";
const image=index=>`https://www.phixiv.net/i/img-master/img/2023/07/02/17/06/08/${id}_p${index}_master1200.jpg`;
const make=index=>({id,account:{id:author,display_name:"Artist"},content:'<strong><a href="x">Title</a></strong><br>By Artist',media_attachments:[{type:"image",url:image(index)}]});
test("Pixiv links are retained and lookalikes rejected",()=>{
  assert.equal(normalizePixivUrl("https://www.pixiv.net/en/artworks/"+id),"/pixiv/artworks/"+id);
  assert.equal(normalizePixivUrl("https://www.pixiv.net/users/"+author),"/pixiv/users/"+author);
  assert.equal(normalizePixivUrl("https://pixiv.net.evil.test/artworks/123"),null);
  assert.equal(pixivImageSource("https://i.pximg.net.evil.test/img-master/a.jpg"),null);
});
test("Phixiv gallery metadata and page reconstruction",()=>{
  const item=parsePhixivArtwork(make(0),make(55),id);
  assert.equal(item.images.length,56);assert.equal(item.complete,true);assert.equal(item.likes,null);
  assert.equal(parsePhixivArtwork(make(0),{...make(55),id:"123"},id),null);
  assert.equal(phixivStatusId(id,0,2),"144403842288582656");
  assert.equal(pixivPanels(item).length,10);
  assert.equal(JSON.parse(pixivComponent(item,"https://fxt.test")).component.components.find(c=>c.type===12).items.length,10);
  assert.equal(pixivText("Text<br>line &amp; test<script>bad()</script>"),"Text\nline & test");
});
test("Phixiv only, verified author and no fabricated catalogue",async()=>{
  let calls=0;
  const fetcher=async url=>{
    calls++;assert.ok(url.startsWith("https://www.phixiv.net/api/v1/statuses/"));
    return Response.json(make(url.endsWith(phixivStatusId(id,65535))?11:0));
  };
  assert.equal((await getPixivArtwork(id,fetcher)).item.images.length,12);
  assert.equal((await getPixivUser(author,id,fetcher)).user.artwork.id,id);
  assert.equal((await getPixivUser("999",id,fetcher)).user,null);
  const before=calls;
  assert.equal((await getPixivUser(author,undefined,fetcher)).state,"unavailable");
  assert.equal(calls,before);
  assert.equal((await getPixivArtwork("bad",fetcher)).state,"not-found");
  assert.equal((await getPixivArtwork(id,async()=>new Response(null,{status:404}))).state,"not-found");
  assert.equal((await getPixivArtwork(id,async()=>new Response(null,{status:503}))).state,"unavailable");
});
test("Image relay and attachment",async()=>{
  const response=await servePixivImage(new Request("https://fxt.test/api/pixiv-image?url="+encodeURIComponent(image(0))+"&download=1"),async(url,options)=>{
    assert.equal(url,image(0));assert.equal(options.redirect,"error");
    return new Response(new Uint8Array([255,216,255]),{headers:{"Content-Type":"image/jpeg"}});
  });
  assert.equal(response.status,200);assert.match(response.headers.get("content-disposition"),/attachment/);
  assert.equal((await servePixivImage(new Request("https://fxt.test/api/pixiv-image?url=https://example.com/secret"))).status,400);
});


test("Phixiv retrieves all 59 pages even with mixed preview formats and a three-image response limit", async () => {
  const galleryId = "152283507";
  const urls = Array.from({ length: 59 }, (_, index) => "https://www.phixiv.net/i/img-master/img/2026/12/01/00/00/00/" + galleryId + "_p" + index + "_master1200." + (index % 2 ? "jpg" : "png"));
  const fetcher = async url => {
    const encoded = BigInt(url.split("/").at(-1));
    const index = Math.min(Number(encoded & 65535n), urls.length - 1);
    const range = Math.min(Number(encoded >> 56n), 2);
    return Response.json({ id: galleryId, account: { id: author, display_name: "Test artist" }, media_attachments: urls.slice(index, index + range + 1).map(url => ({ type: "image", url })) });
  };
  const { item } = await getPixivArtwork(galleryId, fetcher);
  assert.equal(item.total, 59);
  assert.equal(item.complete, true);
  assert.deepEqual(item.images.map(image => image.regular), urls);
  assert.equal(pixivPanels(item).flatMap(panel => panel.images).length, 59);
});
test("Phixiv preserves actual public pages when a range fails, and does not report it complete", async () => {
  const galleryId = "152283507";
  const url = i => "https://www.phixiv.net/i/img-master/img/2026/12/01/00/00/00/" + galleryId + "_p" + i + "_master1200." + (i === 58 ? "png" : "jpg");
  const fetcher = async request => {
    const index = Number(BigInt(request.split("/").at(-1)) & 65535n);
    if (index !== 0 && index !== 65535) return new Response(null, { status: 503 });
    return Response.json({ id: galleryId, account: { id: author }, media_attachments: (index === 0 ? [0,1,2] : [58]).map(i => ({ type: "image", url: url(i) })) });
  };
  const { item } = await getPixivArtwork(galleryId, fetcher);
  assert.equal(item.complete, false);
  assert.equal(item.total, 59);
  assert.equal(item.images.length, 4);
});


test("a misleading three-page last response is checked against a bounded page request", async () => {
  const galleryId = "152283507";
  const urls = Array.from({ length: 59 }, (_, i) => "https://www.phixiv.net/i/img-master/img/2026/12/01/00/00/00/" + galleryId + "_p" + i + "_master1200.jpg");
  const fetcher = async url => {
    if (!url.includes("/api/v1/statuses/")) return new Response(null, {status: 404});
    const encoded = BigInt(url.split("/").at(-1));
    const requested = Number(encoded & 65535n);
    const start = requested === 65535 ? 2 : Math.min(requested,58);
    return Response.json({id: galleryId, account:{id:author}, media_attachments: urls.slice(start,start+Math.min(Number(encoded>>56n),2)+1).map(url=>({type:"image",url}))});
  };
  const { item } = await getPixivArtwork(galleryId,fetcher);
  assert.equal(item.total,59); assert.equal(item.complete,true);
  assert.equal(item.images.length,59);
});

test("public Phixiv activity metadata validates artwork and author and recovers the last page", () => {
  const galleryId="152283507", encoded=phixivStatusId(galleryId,58);
  const html='<link rel="alternate" type="application/activity+json" href="https://www.phixiv.net/users/'+author+'/statuses/'+encoded+'">';
  assert.equal(parsePhixivLastPage(html,galleryId,author),59);
  assert.equal(parsePhixivLastPage(html,galleryId,"123"),null);
  assert.equal(parsePhixivLastPage(html,"123",author),null);
  assert.equal(parsePhixivLastPage(html.replace("www.phixiv.net","example.com"),galleryId,author),null);
});

test("HTML metadata can recover a larger gallery when the far status page is truncated", async () => {
  const galleryId="152283507", urls=Array.from({length:59},(_,i)=>"https://www.phixiv.net/i/img-master/img/2026/12/01/00/00/00/"+galleryId+"_p"+i+"_master1200.jpg");
  const fetcher=async url=>{
    if(url.includes("/artworks/")) return new Response('<link type="application/activity+json" href="https://www.phixiv.net/users/'+author+'/statuses/'+phixivStatusId(galleryId,58)+'">');
    const encoded=BigInt(url.split("/").at(-1)), requested=Number(encoded&65535n);
    const start=requested>58?2:requested;
    return Response.json({id:galleryId,account:{id:author},media_attachments:urls.slice(start,start+Math.min(Number(encoded>>56n),2)+1).map(url=>({type:"image",url}))});
  };
  const {item}=await getPixivArtwork(galleryId,fetcher);
  assert.equal(item.total,59); assert.equal(item.complete,true); assert.equal(item.images.length,59);
});


test("edited Pixiv artwork uses a different filename ID and a nonstandard suffix: recover real URLs for all 59 pages", async () => {
  const galleryId = "152283507";
  const urls = Array.from({ length: 59 }, (_, i) => "https://www.phixiv.net/i/img-master/img/2026/12/01/00/00/00/123456789_p" + i + "_master1200.jpg");
  urls[58] = "https://www.phixiv.net/i/img-master/img/2026/12/01/00/00/00/123456789_p58_custom.jpg";
  let calls = 0;
  const fetcher = async url => {
    calls++;
    const encoded = BigInt(url.split("/").at(-1));
    const index = Math.min(Number(encoded & 65535n), 58);
    return Response.json({ id: galleryId, account: {id: author}, media_attachments: urls.slice(index,index+Math.min(Number(encoded>>56n),2)+1).map(url=>({type:"image",url})) });
  };
  const {item} = await getPixivArtwork(galleryId,fetcher);
  assert.equal(item.total,59); assert.equal(item.complete,true);
  assert.deepEqual(item.images.map(image=>image.regular),urls);
  assert.ok(calls>2,"noncanonical URLs must be retrieved, not guessed");
});

test("last-page count survives a rejected image URL, without accepting that URL in the relay", async () => {
  const galleryId="152283507";
  const urls=Array.from({length:59},(_,i)=>"https://www.phixiv.net/i/img-master/img/2026/12/01/00/00/00/"+galleryId+"_p"+i+"_master1200.jpg");
  const fetcher=async url=>{
    const encoded=BigInt(url.split("/").at(-1)), requested=Number(encoded&65535n);
    const images=requested===65535?["https://untrusted.example/"+galleryId+"_p58.jpg"]:urls.slice(Math.min(requested,58),Math.min(requested,58)+Math.min(Number(encoded>>56n),2)+1);
    return Response.json({id:galleryId,account:{id:author},media_attachments:images.map(url=>({type:"image",url}))});
  };
  const {item}=await getPixivArtwork(galleryId,fetcher);
  assert.equal(item.total,59); assert.equal(item.complete,true);
  assert.deepEqual(item.images.map(image=>image.regular),urls);
  assert.ok(item.images.every(image=>pixivImageSource(image.regular)));
});
