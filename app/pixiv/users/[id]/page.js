import Link from "next/link";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getPixivUser, pixivProfilePath } from "../../../pixiv-data.mjs";
import { validPixivId, pixivProxyUrl } from "../../../pixiv-url.mjs";
import { T } from "../../../Language";
import { siteOrigin } from "../../../site-url.mjs";
import CopyLinkButton from "../../../[username]/status/[id]/CopyLinkButton";
import ShareButton from "../../../ShareButton";
export const maxDuration = 15;
const load = cache((id,seed)=>getPixivUser(id,seed));
export async function generateMetadata({params,searchParams}) {
  const {id}=await params, search=await searchParams;
  const {user}=await load(id,search.artwork);
  return {title:user ? `${user.name} · Pixiv | Fxt` : "Pixiv profile | Fxt",robots:{index:false},openGraph:null,twitter:null};
}
export default async function Profile({params,searchParams}) {
  const {id}=await params, search=await searchParams;
  if(!validPixivId(id))notFound();
  const seed=validPixivId(search.artwork)?search.artwork:undefined;
  const {user}=await load(id,seed);
  const name=user?.name||`Pixiv #${id}`, item=user?.artwork, original=`https://www.pixiv.net/users/${id}`, url=siteOrigin()+pixivProfilePath(id,user?seed:undefined);
  return <main className="profileShell pixivProfile"><nav className="profileNav"><Link href="/" className="profileBack">←</Link><strong>{name}</strong><Link href="/" className="brand profileBrand">fxt.</Link></nav><section className="profileCard"><div className="profileBanner profileBannerFallback"/><div className="profileSummary"><div className="profileTopRow">{user?.avatar?<img className="profileAvatar" src={pixivProxyUrl(user.avatar)} alt={name}/>:<span className="profileAvatar profileAvatarFallback">{name.slice(0,1)}</span>}<a className="profileXLink" href={original} target="_blank" rel="noreferrer"><T>View on Pixiv ↗</T></a></div><h1>{name}</h1><p className="profileHandle">Pixiv ID · {id} · Phixiv</p><aside className="pixivRestriction"><strong><T>Full artist catalogue unavailable from Phixiv</T></strong><p><T>Phixiv returns individual artworks, not artist catalogues. Open Pixiv to view the complete profile.</T></p><a href={original} target="_blank" rel="noreferrer"><T>View on Pixiv ↗</T></a></aside><div className="postActions"><CopyLinkButton url={url}/><ShareButton url={url} title={name}/></div></div></section>{item&&<section className="pixivWorks"><div className="pixivWorksHeader"><h2><T>Referenced artwork</T></h2></div><div className="pixivGrid"><article className="channelEntry pixivWork"><Link href={`/pixiv/artworks/${item.id}`} prefetch={false}><div className="pixivWorkImage">{!item.sensitive&&item.images[0]?.regular?<img src={pixivProxyUrl(item.images[0].regular)} alt="" loading="lazy"/>:<div className="pixivWorkPlaceholder"><T>Preview unavailable</T></div>}</div><div className="pixivWorkTitle"><strong>{item.title}</strong><small>#{item.id}</small></div></Link></article></div></section>}</main>;
}
