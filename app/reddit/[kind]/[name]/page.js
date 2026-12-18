import Link from "next/link";
import { notFound } from "next/navigation";
import { getRedditFeed } from "../../../reddit-data.mjs";
import { validRedditName, redditPostPath } from "../../../reddit-url.mjs";
import { T, LocalNumber } from "../../../Language";
import { siteOrigin } from "../../../site-url.mjs";
import CopyLinkButton from "../../../[username]/status/[id]/CopyLinkButton";
export const dynamic = "force-dynamic";
export const maxDuration = 15;
export async function generateMetadata({ params }) {
  const { kind, name } = await params;
  return { title: (["r", "u"].includes(kind) && validRedditName(name) ? kind + "/" + name : "Reddit") + " | Fxt", robots: { index: false } };
}
export default async function RedditFeed({ params, searchParams }) {
  const { kind, name } = await params, { after } = await searchParams;
  if (!["r", "u"].includes(kind) || !validRedditName(name) || (after && (typeof after !== "string" || !/^t3_[a-z0-9]{1,12}$/i.test(after)))) notFound();
  const result = await getRedditFeed(kind, name, after);
  const path = "/reddit/" + kind + "/" + name;
  const original = "https://www.reddit.com/" + (kind === "r" ? "r" : "user") + "/" + name + "/";
  return <main className="postShell"><nav className="postNav"><Link className="brand" href="/">fxt.</Link><a className="plainLink" href={original} target="_blank" rel="noreferrer"><T>View on Reddit ↗</T></a></nav>
    <article className="postCard"><div className="postBadge">REDDIT</div><h1>{kind}/{name}</h1><CopyLinkButton url={siteOrigin() + path} />
      {result.state !== "ready" ? <p><T>{result.state === "unconfigured" ? "Reddit feeds require API configuration." : "Reddit content unavailable"}</T></p> : result.items.length === 0 ? <p><T>No public posts were returned for this feed.</T></p> : <div>{result.items.map(item => <article className="redditComment" key={item.id}><h2><Link prefetch={false} href={redditPostPath(item.id)}>{item.title}</Link></h2><p className="detailMeta">{item.subreddit && "r/" + item.subreddit}{item.author && " · u/" + item.author}{item.score != null && <> · <LocalNumber value={item.score} /> <T>points</T></>}</p>{!item.spoiler && item.poster && <Link prefetch={false} href={redditPostPath(item.id)}><img className="postMedia" src={item.poster} alt="" loading="lazy" /></Link>}</article>)}</div>}
      {result.after && <Link href={path + "?after=" + result.after} prefetch={false}><T>Next page →</T></Link>}
    </article></main>;
}
