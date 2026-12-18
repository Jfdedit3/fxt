import Link from "next/link";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { getRedditPost } from "../../../reddit-data.mjs";
import { redditOriginal, redditPostPath } from "../../../reddit-url.mjs";
import { redditDescription, redditImages } from "../../../reddit-preview.mjs";
import { siteOrigin } from "../../../site-url.mjs";
import { T, LocalDate, LocalNumber } from "../../../Language";
import ImageGallery from "../../../ImageGallery";
import VideoPlayer from "../../../VideoPlayer";
import RedditEmbed from "../../../RedditEmbed";
import RedditPublicMedia from "../../../RedditPublicMedia";
import ShareButton from "../../../ShareButton";
import CopyLinkButton from "../../../[username]/status/[id]/CopyLinkButton";

export const maxDuration = 15;
export const dynamic = "force-dynamic";
const load = cache(getRedditPost);
export async function generateMetadata({ params }) {
  const { id } = await params;
  const { item } = await load(id);
  if (!item) return { title: "Reddit content unavailable | Fxt", robots: { index: false }, openGraph: null, twitter: null };
  const url = siteOrigin() + redditPostPath(id), images = redditImages(item), description = redditDescription(item);
  return { title: item.title + " | Fxt", description, alternates: { canonical: url }, openGraph: { type: "article", title: item.title, description, url, images, siteName: "Reddit · Fxt" }, twitter: { card: images.length ? "summary_large_image" : "summary", title: item.title, description, images } };
}
export default async function RedditPost({ params }) {
  const { id } = await params;
  const path = redditPostPath(id);
  if (!path) notFound();
  if (id !== id.toLowerCase()) redirect(path);
  const { item, state } = await load(id);
  if (state === "not-found") notFound();

  const original = item?.original || redditOriginal(id), share = siteOrigin() + path;
  const media = item && <>{item.video && <VideoPlayer src={item.video} poster={item.poster} mediaId={"reddit:" + id} preload="none" />}{item.images.length > 0 && <ImageGallery images={item.images.map(url => ({ url }))} username={item.author || "reddit"} />}</>;
  return <main className="postShell"><nav className="postNav"><Link className="brand" href="/">fxt<span className="brandDot">.</span></Link><a className="plainLink" href={original} target="_blank" rel="noreferrer"><T>View on Reddit ↗</T></a></nav>
    <article className="postCard"><div className="postBadge">REDDIT</div>
      {!item && state === "unavailable" ? <RedditEmbed key={id} id={id} /> : !item ? <><h1><T>Reddit content unavailable</T></h1><p><T>This content is restricted or requires access on Reddit.</T></p></> : <>
        <h1>{item.title}</h1>
        <p className="detailMeta">{item.subreddit && <Link href={"/reddit/r/" + item.subreddit} prefetch={false}>r/{item.subreddit}</Link>}{item.author && <> · <Link href={"/reddit/u/" + item.author} prefetch={false}>u/{item.author}</Link></>}</p>
        {item.source === "oembed" && <><RedditPublicMedia key={id} id={id} original={item.original} /><p className="detailMeta"><T>Limited Reddit preview. Open Reddit for media and comments.</T></p></>}
        {item.body && !item.spoiler && <p className="postText">{item.body}</p>}
        {item.spoiler ? <details><summary><T>Show spoiler</T></summary><p className="postText">{item.body}</p>{media}</details> : media}
        {item.link && <p><a className="plainLink" href={item.link} target="_blank" rel="noreferrer"><T>Open external link ↗</T></a></p>}
        {item.created && <p className="timestamp"><LocalDate value={item.created} options={{ dateStyle: "long", timeStyle: "short" }} /></p>}
        <dl className="postStats">{item.score != null && <div><dt><T>Points</T></dt><dd><LocalNumber value={item.score} /></dd></div>}{item.commentCount != null && <div><dt><T>Comments</T></dt><dd><LocalNumber value={item.commentCount} /></dd></div>}</dl>
      </>}
      <div className="postActions"><a href={original} target="_blank" rel="noreferrer"><T>View on Reddit ↗</T></a><CopyLinkButton url={share} /><ShareButton url={share} title={item?.title || "Reddit"} /></div>
    </article>
    {item?.comments.length > 0 && <section className="postCard redditComments"><h2><T>Top comments</T></h2>{item.comments.map(comment => <article key={comment.id} className="redditComment"><p className="detailMeta">{comment.author ? <Link href={"/reddit/u/" + comment.author} prefetch={false}>u/{comment.author}</Link> : <T>Deleted user</T>} {comment.score != null && <> · <LocalNumber value={comment.score} /> <T>points</T></>}</p><p className="postText">{comment.body}</p></article>)}<a className="plainLink" href={original} target="_blank" rel="noreferrer"><T>View all comments on Reddit ↗</T></a></section>}
  </main>;
}
