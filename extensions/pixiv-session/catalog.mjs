export const validId = value => typeof value === "string" && /^[1-9]\d{0,11}$/.test(value);
export function profileId(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
    const match = url.hostname === "fxt-pi.vercel.app" ? /^\/pixiv\/users\/(\d+)(?:\/|$)/.exec(url.pathname) :
      url.hostname === "www.pixiv.net" ? /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?users\/(\d+)(?:\/|$)/.exec(url.pathname) : null;
    return validId(match?.[1]) ? match[1] : null;
  } catch { return null; }
}
export function normalizeCatalogue(body) {
  const works = new Map();
  for (const [key,label] of [["illusts","Illustration"],["manga","Manga"]]) {
    const group = body?.[key];
    if (!group || typeof group !== "object" || Array.isArray(group)) continue;
    for (const id of Object.keys(group)) if (validId(id)) works.set(id,{id,label});
  }
  return { works:[...works.values()].sort((a,b)=>Number(b.id)-Number(a.id)), filtered:body?.shouldShowSensitiveNotice === true };
}
