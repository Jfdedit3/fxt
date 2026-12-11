// The parent site sees only the extension frame URL, never its response data.
(() => {
  let mounted = null, frame = null, key = "";
  function sync() {
    const match = /^\/pixiv\/(users|artworks)\/([1-9]\d{0,11})\/?$/.exec(location.pathname);
    const slot = match && document.querySelector("[data-fxt-pixiv-local]");
    const next = match ? match[1]+":"+match[2] : "";
    if (!slot) { frame?.remove(); mounted=null; frame=null; key=""; return; }
    if (slot===mounted && key===next && frame?.isConnected) return;
    frame?.remove();
    const url = new URL(chrome.runtime.getURL("panel.html"));
    url.searchParams.set("kind",match[1]); url.searchParams.set("id",match[2]);
    frame=document.createElement("iframe"); frame.src=url.href; frame.title="Fxt – Pixiv local";
    frame.className="fxtPixivLocalFrame";
    frame.referrerPolicy="origin";
    frame.style.cssText="display:block;width:100%;height:440px;border:0;border-radius:12px;background:#111320";
    slot.append(frame); mounted=slot; key=next;
  }
  let queued=false;
  const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;sync();});};
  new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true});
  window.addEventListener("popstate",schedule);
  sync();
})();
