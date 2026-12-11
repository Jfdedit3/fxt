import Link from "next/link";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { getPixivUser, pixivProfileOptions, pixivProfilePath } from "../../../pixiv-data.mjs";
import { validPixivId, pixivProxyUrl } from "../../../pixiv-url.mjs";
import { T, LocalNumber } from "../../../Language";
import { siteOrigin } from "../../../site-url.mjs";
import CopyLinkButton from "../../../[username]/status/[id]/CopyLinkButton";
import ShareButton from "../../../ShareButton";
import PixivLocalPanel from "../../../PixivLocalPanel";

export const maxDuration = 25;
const load = cache((id, seed, tab, page) => getPixivUser(id, seed, undefined, { tab, page }));
const tabs = [["all", "All artworks"], ["illustrations", "Illustrations"], ["manga", "Manga"], ["series", "Series"]];

export async function generateMetadata({ params, searchParams }) {
  const { id } = await params, search = await searchParams, options = pixivProfileOptions(search);
  const { user } = await load(id, search.artwork, options.tab, options.page);
  if (!user) return { title: "Pixiv profile unavailable | Fxt", robots: { index: false }, openGraph: null, twitter: null };
  const images = user.avatar ? [`${siteOrigin()}${pixivProxyUrl(user.avatar)}`] : [];
  return { title: `${user.name} · Pixiv | Fxt`, description: user.bio.slice(0, 300), alternates: { canonical: pixivProfilePath(id) }, openGraph: { title: user.name, type: "profile", description: user.bio.slice(0, 300), images }, twitter: { card: "summary_large_image", title: user.name, images } };
}

function ArtworkCard({ card }) {
  const title = card.title || `#${card.id}`;
  return <article className="channelEntry pixivWork">
    <Link href={`/pixiv/artworks/${card.id}`} prefetch={false}>
      <div className="pixivWorkImage">
        {card.thumbnail && !card.sensitive ? <img src={pixivProxyUrl(card.thumbnail)} alt={title} loading="lazy" decoding="async" /> : <div className="pixivWorkPlaceholder"><T>{card.sensitive ? "Sensitive artwork" : "Preview unavailable"}</T></div>}
        {card.pages > 1 && <span className="pixivWorkBadge">{card.pages} <T>Images</T></span>}
        {card.animation && <span className="pixivWorkBadge pixivAnimation"><T>Animation</T></span>}
      </div>
      <div className="pixivWorkTitle"><strong>{title}</strong><small><T>{card.type === "manga" ? "Manga" : "Artwork"}</T> · #{card.id}</small></div>
    </Link>
  </article>;
}

function SeriesCard({ card, userId }) {
  return <article className="channelEntry pixivWork pixivSeriesCard">
    <a href={`https://www.pixiv.net/user/${userId}/series/${card.id}`} target="_blank" rel="noreferrer">
      <div className="pixivWorkImage">
        {card.thumbnail ? <img src={pixivProxyUrl(card.thumbnail)} alt="" loading="lazy" decoding="async" /> : <div className="pixivWorkPlaceholder"><T>{card.sensitive ? "Sensitive cover" : "Cover unavailable"}</T></div>}
        {card.chapters !== null && <span className="pixivWorkBadge"><LocalNumber value={card.chapters} /> <T>Chapters</T></span>}
      </div>
      <div className="pixivWorkTitle"><strong title={card.title}>{card.title}</strong><small><T>View series on Pixiv ↗</T></small></div>
    </a>
  </article>;
}

export default async function Profile({ params, searchParams }) {
  const { id } = await params, search = await searchParams;
  if (!validPixivId(id)) notFound();
  const options = pixivProfileOptions(search);
  const seed = validPixivId(search.artwork) ? search.artwork : undefined;
  const result = await load(id, seed, options.tab, options.page);
  if (result.state === "not-found") notFound();
  if (!result.user) redirect(`/unavailable?return=${encodeURIComponent(pixivProfilePath(id, seed, options))}`);
  const user = result.user;
  const path = pixivProfilePath(id, seed, { tab: user.tab, page: user.page });
  const url = `${siteOrigin()}${path}`;
  const original = `https://www.pixiv.net/users/${id}`;
  return <main className="profileShell pixivProfile">
    <nav className="profileNav"><Link href="/" className="profileBack" aria-label="Back to Fxt">←</Link><div><strong>{user.name}</strong><span>Pixiv · #{id}</span></div><Link className="brand profileBrand" href="/">fxt.</Link></nav>
    <section className="profileCard">
      <div className={`profileBanner${user.banner ? "" : " profileBannerFallback"}`}>{user.banner && <img src={pixivProxyUrl(user.banner)} alt="" />}</div>
      <div className="profileSummary">
        <div className="profileTopRow">{user.avatar ? <img className="profileAvatar" src={pixivProxyUrl(user.avatar)} alt={user.name} /> : <span className="profileAvatar profileAvatarFallback">{user.name.slice(0, 1)}</span>}<a className="profileXLink" href={original} target="_blank" rel="noreferrer"><T>View on Pixiv ↗</T></a></div>
        <h1>{user.name}</h1><p className="profileHandle">Pixiv ID · {id}</p>
        {user.bio && <p className="profileBio">{user.bio}</p>}
        {user.links.length > 0 && <div className="pixivSocials">{user.links.map(link => <a key={link.url} href={link.url} target="_blank" rel="noreferrer">{link.label} ↗</a>)}</div>}
        <dl className="profileStats">{[["followers","Followers"],["following","Following"]].filter(([key]) => user[key] !== null).map(([key,label]) => <div key={key}><dd><LocalNumber value={user[key]} /></dd><dt><T>{label}</T></dt></div>)}{!user.limited && <div><dd><LocalNumber value={user.counts.all} /></dd><dt><T>Artworks</T></dt></div>}{user.counts.series > 0 && <div><dd><LocalNumber value={user.counts.series} /></dd><dt><T>Series</T></dt></div>}</dl>
        {user.sensitiveNotice ? <aside className="pixivRestriction" role="status"><strong><T>Some artworks are hidden by Pixiv</T></strong><p><T>Some works require signing in and meeting Pixiv’s viewing requirements.</T></p><a href={original} target="_blank" rel="noreferrer"><T>View on Pixiv ↗</T></a>{user.counts.series > 0 && <Link href={pixivProfilePath(id, seed, { tab: "series" })} prefetch={false}><T>Browse available series →</T></Link>}</aside> : user.limited && <p className="detailMeta"><T>Partial portfolio: only artworks returned by public sources are listed.</T>{user.counts.all > 0 && <> · <LocalNumber value={user.counts.all} /> <T>Artworks</T></>}</p>}
        <div className="postActions"><CopyLinkButton url={url} /><ShareButton url={url} title={user.name} /></div>
      </div>
      <nav className="profileTabs" aria-label="Artwork categories">{tabs.map(([tab,label]) => <Link key={tab} href={pixivProfilePath(id, seed, { tab })} prefetch={false} aria-current={tab === user.tab ? "page" : undefined}><T>{label}</T>{(!user.limited || tab === "series" && user.counts.series > 0) && <span className="pixivTabCount"> · <LocalNumber value={user.counts[tab]} /></span>}</Link>)}</nav>
    </section>
    <PixivLocalPanel />
    <section className="pixivWorks" aria-label="Artworks">
      <div className="pixivWorksHeader"><h2><T>{tabs.find(([tab]) => tab === user.tab)[1]}</T></h2>{user.pageCount > 1 && <span><T>Page</T> {user.page} / {user.pageCount}</span>}</div>
      {user.detailsLimited && <p className="detailMeta"><T>Some artwork previews could not be loaded.</T></p>}
      {user.tab === "series" ? (user.series.length > 0 ? <div className="pixivGrid pixivSeriesGrid">{user.series.map(card => <SeriesCard key={card.id} card={card} userId={id} />)}</div> : <div className="profileEmpty"><h2><T>No public series returned</T></h2><a href={original} target="_blank" rel="noreferrer"><T>View on Pixiv ↗</T></a></div>) : user.cards.length > 0 ? <div className="pixivGrid">{user.cards.map(card => <ArtworkCard key={card.id} card={card} />)}</div> : <div className="profileEmpty"><h2><T>{user.sensitiveNotice ? "No artworks visible in this category" : user.limited ? "Artworks temporarily unavailable" : "No artworks to show"}</T></h2><p><T>{user.sensitiveNotice ? "This does not mean the artist has no artworks." : user.limited ? "The artwork list could not be retrieved from Pixiv." : "No public artworks were returned for this category."}</T></p><a href={original} target="_blank" rel="noreferrer"><T>View on Pixiv ↗</T></a></div>}
      <nav className="profilePagination" aria-label="Artwork pages">{user.page > 1 && <Link href={pixivProfilePath(id, seed, { tab: user.tab, page: user.page - 1 })} prefetch={false}><T>← Previous page</T></Link>}{user.page < user.pageCount && <Link href={pixivProfilePath(id, seed, { tab: user.tab, page: user.page + 1 })} prefetch={false}><T>Next page →</T></Link>}</nav>
    </section>
    <p className="privacyNote"><T>Public artworks provided by Pixiv. Availability depends on the source.</T></p>
  </main>;
}
