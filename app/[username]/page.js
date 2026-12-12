import { T, LocalDate } from "../Language";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { postText, countValue, formatCount, profileAvatarUrl, profilePath, safeExternalUrl, textValue } from "../post-info.mjs";
import { getProfile, getTimeline, profileOptions, profilePageUrl } from "../profile-data.mjs";
import FeedPost from "./FeedPost";

export const maxDuration = 60;

const loadProfile = cache((username, userId, postId) => getProfile(username, undefined, userId, postId));

export async function generateMetadata({ params, searchParams }) {
  const { username } = await params;
  if (!profilePath(username)) return { title: "Invalid profile | Fxt", robots: { index: false, follow: false } };
  const options = profileOptions(await searchParams);
  const { user } = await loadProfile(username, options.userId, options.postId);
  if (!user) return { title: `@${username} | Fxt`, robots: { index: false, follow: false } };
  const title = `${textValue(user.name) || username} (@${user.screen_name}) | Fxt`;
  const description = (textValue(user.description) || `View @${user.screen_name}'s profile and public posts on Fxt.`).slice(0, 300);
  const image = safeExternalUrl(user.banner_url) || safeExternalUrl(user.avatar_url);
  return {
    title, description, alternates: { canonical: profilePath(user.screen_name) },
    openGraph: { title, description, type: "profile", siteName: "Fxt", url: profilePath(user.screen_name), ...(image ? { images: [{ url: image, alt: title }] } : {}) },
    twitter: { title, description, card: image ? "summary_large_image" : "summary", ...(image ? { images: [image] } : {}) }
  };
}

export default async function ProfilePage({ params, searchParams }) {
  const { username } = await params;
  if (!profilePath(username)) notFound();
  const paramsQuery = await searchParams;
  const options = profileOptions(paramsQuery);
  const search = typeof paramsQuery.q === "string" ? paramsQuery.q.trim().slice(0,120) : "";
  const { state, user, partial } = await loadProfile(username, options.userId, options.postId);
  if (state === "not-found") notFound();
  if (!user) redirect(`/unavailable?return=${encodeURIComponent(profilePageUrl(username, options))}`);

  const navigation = { userId: user.id, postId: options.postId };
  const timeline = user.protected ? { state: "protected", posts: [], nextCursor: null } : await getTimeline(user.screen_name, { ...options, userId: user.id });
  const name = textValue(user.name) || user.screen_name;
  const banner = safeExternalUrl(user.banner_url);
  const avatar = profileAvatarUrl(user.avatar_url);
  const website = safeExternalUrl(typeof user.website === "object" ? user.website?.url : user.website);
  const joined = new Date(user.joined || NaN);
  const verified = user.verification?.verified === true || user.verified === true;
  const stats = [["following", "Following"], ["followers", "Followers"], ["statuses", "Posts"], ["media_count", "Media"]].filter(([key]) => countValue(user[key]) !== null);
  const tabs = [["posts", "Posts"], ["replies", "Posts & replies"], ["media", "Media"]];

  return <main className="profileShell">
    <nav className="profileNav" aria-label="Profile navigation"><Link className="profileBack" href="/" aria-label="Back to Fxt home">←</Link><div><strong>{name}</strong><span>{formatCount(user.statuses) !== null ? <>{formatCount(user.statuses)} <T>Posts</T></> : `@${user.screen_name}`}</span></div><Link className="brand profileBrand" href="/">fxt<span className="brandDot">.</span></Link></nav>
    <section className="profileCard" aria-label={`@${user.screen_name}'s profile`}>
      <div className={`profileBanner${banner ? "" : " profileBannerFallback"}`}>{banner && <img src={banner} alt={`${name}'s profile banner`} />}</div>
      <div className="profileSummary">
        <div className="profileTopRow">
          {avatar ? <img className="profileAvatar" src={avatar} alt={`${name}'s profile photo`} /> : <div className="profileAvatar profileAvatarFallback">{name.slice(0, 1).toUpperCase()}</div>}
          <a className="profileXLink" href={`https://x.com/${user.screen_name}`} target="_blank" rel="noreferrer"><T>View on X ↗</T></a>
        </div>
        <h1>{name}{verified && <span className="verifiedBadge" title="Verified on X" aria-label="Verified on X"> ✓</span>}{user.protected && <span className="protectedBadge"><T>Protected</T></span>}</h1>
        <p className="profileHandle">@{user.screen_name}</p>
        {textValue(user.description) && <p className="profileBio">{user.description}</p>}
        <ul className="profileFacts">
          {textValue(user.location) && <li>⌖ {user.location}</li>}
          {website && <li><a href={website} target="_blank" rel="noreferrer">↗ {textValue(user.website?.display_url) || new URL(website).hostname}</a></li>}
          {!Number.isNaN(joined.getTime()) && <li><T>Joined</T> <LocalDate value={joined.toISOString()} options={{ month: "long", year: "numeric" }} /></li>}
        </ul>
        <dl className="profileStats">{stats.map(([key, label]) => <div key={key}><dd>{formatCount(user[key])}</dd><dt><T>{label}</T></dt></div>)}</dl>
      </div>
      <nav className="profileTabs" aria-label="Profile feeds">{tabs.map(([tab, label]) => <Link key={tab} href={profilePageUrl(user.screen_name, { tab, ...navigation })} prefetch={false} aria-current={options.tab === tab ? "page" : undefined}><T>{label}</T></Link>)}</nav>
    </section>
    {partial && <div className="profileEmpty" role="status"><p><T>Profile recovered from public posts. Some account details may be missing.</T></p></div>}
    <section className="profileTimeline" aria-label={tabs.find(([tab]) => tab === options.tab)[1]}>
      {timeline.sourceTab === "media" && <div className="profileEmpty" role="status"><h2><T>Showing media posts instead</T></h2><p><T>The complete feed is temporarily unavailable. Only public posts with media are shown here.</T></p><Link href={profilePageUrl(user.screen_name, { tab: "media", ...navigation })} prefetch={false}><T>Media</T> →</Link></div>}
      {timeline.sourceProvider === "vxTwitter" && <div className="profileEmpty" role="status"><p><T>Recent public posts from vxTwitter. Older posts are not available through this source.</T></p></div>}
      {timeline.posts.length > 0 && <form className="fxtProfileSearch" method="get" action={profilePath(user.screen_name)}>
        {Object.entries({ tab: options.tab, cursor: options.cursor, user_id: user.id, post_id: options.postId }).filter(([,value]) => value).map(([key,value]) => <input key={key} type="hidden" name={key} value={value} />)}
        <label><T>Search loaded posts</T><input name="q" defaultValue={search} maxLength={120} /></label>
        <button type="submit"><T>Search loaded posts</T></button>
      </form>}
      {timeline.posts.filter(post => !search || postText(post).toLowerCase().includes(search.toLowerCase())).map(post => <FeedPost key={post.id} post={post} />)}
      {search && timeline.posts.length > 0 && !timeline.posts.some(post => postText(post).toLowerCase().includes(search.toLowerCase())) && <p className="profileEmpty"><T>No matching posts on this page.</T></p>}
      {timeline.state === "protected" && <div className="profileEmpty"><h2><T>These posts are protected</T></h2><p><T>Only approved followers can view this account’s posts on X.</T></p></div>}
      {timeline.state === "unavailable" && <div className="profileEmpty"><h2><T>Posts temporarily unavailable</T></h2><p><T>The profile loaded, but its posts couldn’t be retrieved. Try again later.</T></p><Link href={profilePageUrl(user.screen_name, { tab: options.tab, ...navigation })} prefetch={false}><T>Try again →</T></Link></div>}
      {timeline.state === "empty" && <div className="profileEmpty"><h2><T>{options.cursor ? "No more posts to show" : "No posts to show"}</T></h2><p><T>No public posts were returned for this feed.</T></p></div>}
      <div className="profilePagination">
        {options.cursor && <Link href={profilePageUrl(user.screen_name, { tab: options.tab, ...navigation })} prefetch={false}><T>↑ Latest posts</T></Link>}
        {timeline.nextCursor && <Link href={profilePageUrl(user.screen_name, { tab: timeline.sourceTab || options.tab, ...navigation, cursor: timeline.nextCursor })} prefetch={false}><T>Load older posts ↓</T></Link>}
      </div>
    </section>
    <p className="privacyNote"><T>Public profile data provided by FxTwitter or vxTwitter. Information may be cached for up to 60 seconds.</T></p>
  </main>;
}
