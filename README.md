# Fxt — link previews for X, YouTube, Pixiv and Reddit

A Vercel-ready Next.js app that turns public X/Twitter, YouTube, Pixiv and Reddit links into pages with server-rendered Open Graph and Twitter Card metadata, plus rich Discord embeds.

## Supported links

| Platform | Examples |
| --- | --- |
| X / Twitter | `/username`, `/username/status/:id`, `/i/web/status/:id` |
| YouTube | `/watch?v=:id`, `/shorts/:id`, `/@handle`, `/youtube/channel/:id` |
| Pixiv | `/artworks/:id`, `/en/artworks/:id`, `/en/users/:id` |
| Reddit | `/r/:sub/comments/:id`, `/comments/:id`, `/gallery/:id`, `/u/:name` |

Replace the original domain with your Fxt domain, or paste the link on the homepage.

## Deploy to Vercel

1. Import `Jfdedit3/fxt` into Vercel.
2. Use the **Next.js** framework preset.
3. Recommended: set `NEXT_PUBLIC_SITE_URL` to the canonical public URL of the deployment, for example `https://your-project.vercel.app` (no trailing path).
4. **Optional but recommended for production**: Configure **distributed rate limits & shared cache** with Upstash Redis:
   - Create a Redis database at https://console.upstash.com/redis → REST API
   - Add environment variables in Vercel Project Settings → Environment Variables:
     - `FXT_REDIS_REST_URL` = your Upstash REST URL (e.g. `https://xxx.upstash.io`)
     - `FXT_REDIS_REST_TOKEN` = your Upstash REST token
   - Without Redis, limits/cache are **per-instance only** (not shared across Vercel instances).
5. Deploy.

If `NEXT_PUBLIC_SITE_URL` is omitted, the app uses Vercel's `VERCEL_URL` value when available. Local development falls back to `http://localhost:3000`. Set the variable on production to ensure canonical and share URLs always use your intended custom domain.

## How to use

Paste a public post or profile URL on the homepage, or open either directly on your Fxt domain:

```text
https://x.com/username
https://your-project.vercel.app/username
https://x.com/username/status/123456789
https://your-project.vercel.app/username/status/123456789
```

The post page includes a working **Copy Fxt link** button. Post identifiers and usernames are validated before upstream requests; upstream API attempts time out after 4.5 seconds, and Next.js may cache responses for 60 seconds.

## Important upstream dependency

X posts come from the public `api.fxtwitter.com` endpoint (with `api.vxtwitter.com` as a fallback source), Pixiv from `phixiv.net`, and Reddit from `vxreddit.com`. It is a separate front end and metadata renderer, but **it is not an independent data provider**. Availability, rate limits, API response formats, and media access depend on that upstream service. A true independent provider would require a supported data source or separately maintained compatible backend.

The video proxy only accepts HTTPS MP4/WebM URLs hosted on `video.twimg.com`, rejects redirects and nonstandard ports, and enforces upstream connection and idle-read timeouts. It forwards HTTP Range requests so browsers can buffer and seek within the stream. It does not download or permanently store video files. The app does not intentionally maintain a public feed or database of requested posts. It does not bypass private or restricted posts. Do not treat this initial implementation as production-hardened against abuse; add platform-level rate limiting and monitoring before operating it at scale.

## Features

- Responsive dark interface.
- Validation for X/Twitter status URLs and route parameters.
- Server-rendered Open Graph and Twitter Card metadata.
- Post text, author, avatar, images, and video when supplied by the upstream API.
- Photo mosaics in share previews for multi-image posts.
- Likes, reposts, replies, quotes, bookmarks, and views when provided (missing counts stay hidden).
- Expandable author biography, follower counts, location, website, and verification indicator.
- Clickable author avatars and names open a public profile on Fxt (`/username`), with a banner, biography, join date, account counts, and paginated Posts, Posts & replies, and Media feeds.
- Reply context, quoted posts, poll results, link cards, community notes, and post language when supplied by the API.
- Engagement counts in Open Graph and Twitter Card descriptions. Counts may be cached for 60 seconds; poll voting remains on X.
- GIF downloads convert X’s MP4 animation into a real looping `.gif` file using FFmpeg (15 fps, up to 640 pixels wide), with an `image/gif` content type and `.gif` filename. Inputs are limited to 20 MiB, outputs to 25 MiB, and conversion to 25 seconds.
- Explicit MP4 downloads with an attachment filename and full-file response, separate from playback byte ranges. Ordinary videos keep their original encoding.
- Byte-range streaming proxy for X-hosted MP4 videos, to improve buffering and seeking.
- Copyable Fxt share URL.
- Graceful handling of unavailable or private posts.
- Bounded upstream request timeouts and short response caching.

X and Twitter are trademarks of their respective owners. This project is not affiliated with X Corp.

Run the regression checks with `node --test tests/*.test.mjs`. Profile and feed data use the FxTwitter v2 profile endpoints with 4.5-second timeouts per attempt and 60-second caching. Protected account posts remain unavailable; failures and empty feeds are shown separately.

GIF conversion runs in the Node.js function and uses `ffmpeg-static`. The Next.js configuration includes its static executable in the Vercel `/api/gif` function. Temporary source files are removed after conversion or an error. Converted GIFs are cached by canonical source URL for one hour with a 128 MiB per-instance disk budget. Concurrent requests for the same GIF share one conversion.

## Reliability and resource limits

Rate limits identify clients through `x-real-ip` / `x-forwarded-for` only on Vercel (or when `FXT_TRUST_PROXY=1` is set behind a trusted reverse proxy); otherwise all clients share one bucket so spoofed headers cannot bypass quotas.

Profile lookups try the v2 profile endpoint, the stable numeric ID when provided by an author link, the legacy profile endpoint, then the account author in its public timeline. A single upstream 404 does not produce a missing-profile page. Timeline requests can fall back to the numeric user ID. API responses are validated before rendering; transient failures are retried once. Confirmed missing profiles/posts return 404; temporary failures redirect to a friendly non-indexable 503 page with a retry link.

Media limits apply **per running function instance** (or **globally** when Redis is configured): 6 GIF requests/minute/client, 120 video requests/minute/client, 2 simultaneous GIF conversions and 16 upstream video streams. They are bounded in-memory protections; with Redis they become a distributed account-wide quota. Conversions have a 25-second deadline; connections and video reads have timeouts; client cancellation stops video streaming.

## Checks

Use Node.js 22 and `npm ci`, then run `npm run lint`, `npm test`, and `npm run build`. Browser tests run with `npx playwright install chromium` followed by `npm run test:e2e`. They start the production server with deterministic upstream fixtures, including HoldingNuts_3D's intermittent profile 404 case, pagination, anonymous status URLs, legacy GIFs and real HTTP error statuses. They do not depend on public X data or network availability. GitHub Actions runs these checks and the production dependency audit on pushes and pull requests.

## Multiple media in one Discord link preview

A normal Fxt post URL with multiple supported media (including mixed video/photo posts and photo albums) serves Discord's crawler a lightweight HTML response with an inline `<script id="discord:component-embed" type="application/json">` in its head. It contains a Container (type 17) and Media Gallery (type 12), without another JSON fetch. The public URL does not change, and browsers still receive the interactive post page. No query parameter, separate per-media links, or bot is required.

The crawler response does not advertise a competing standalone Open Graph/Twitter video player when a gallery is present. It keeps an image/card fallback for clients that cannot display component embeds. Single-attachment posts keep their video player preview. Responses are private and uncached by HTTP intermediaries to avoid mixing browser and crawler HTML. Discord controls its own message preview cache.

Payloads are limited to 3,000 bytes after script escaping and ten media items. Existing linked JSON remains available. Automated tests cover the normal URL with Discord's exact crawler user agent, inline payload, browser response, missing posts, outages, and the one-video/three-photo case. They do not send a Discord message.

Reference: https://discord.com/developers/link-previews/component-embeds . These previews depend on Discord client support and crawler/media availability; the automated checks validate the HTML head and linked payload, not a message sent to Discord.

## YouTube

The home-page converter accepts public YouTube community posts (`youtube.com/post/Ug…`), videos (`youtube.com/watch?v=…`, `youtu.be/…`) and Shorts (`youtube.com/shorts/…)). It strips tracking parameters and creates `/youtube/post/ID`, `/youtube/watch/ID` or `/youtube/shorts/ID` on the Fxt domain.

Community posts show their text, author and images; Discord receives an inline component gallery. Videos and Shorts use the official YouTube iframe on the website and player metadata for chat clients. Discord decides whether it supports playback of that player. This does not download or proxy YouTube video streams. Videos can fall back to YouTube's public oEmbed metadata.

Public page data is parsed as JSON, without executing YouTube scripts. No API key or cookies from a user account are needed. Requests have a 6.5-second deadline and a 4-MiB response cap. Media URLs are restricted to YouTube image hosts. Deleted content, login/consent pages, bot checks and outages never produce fabricated media or permanent cached errors. Community scraping depends on YouTube's current public-page schema and availability from the server's network. Unit/browser fixtures cover parsing, links, galleries, players, malformed URLs, and source failures; real deployment checks are reported separately.

## Language, galleries, and simplified links

The language selector switches between English and French and remembers the choice in a same-site cookie for a year. It translates interface controls without translating creators' posts. Dates and YouTube view counts follow the selected locale. Error pages also offer both languages.

Replacing `youtube.com` with the Fxt host now works directly for `/post/ID`, `/shorts/ID`, and `/watch?v=ID`. These links resolve to the existing YouTube pages and previews. Available video information includes publication date, duration, channel, views and likes; absent values remain hidden.

X and YouTube image galleries open in an accessible modal with previous/next controls, arrow-key navigation and Escape to close. Image downloads use an allowlisted, format-preserving attachment endpoint capped at 8 MiB, 10 seconds, 30 requests/minute/client and 8 concurrent requests per function instance. Mobile sharing uses the native share sheet when supported, with clipboard fallback.

YouTube caches only successfully parsed content for 60 seconds, coalesces simultaneous requests and can use a successful result from the last five minutes during a temporary outage. Confirmed not-found results discard stale data. Consent and challenge HTML are never cached as content. Preview status provides a link to Discord's authenticated embed debugger; final rendering and message cache remain controlled by Discord.

## YouTube channel profiles and clean clipboard links

YouTube handles and channel IDs now open a Fxt profile: `/youtube/channel/@handle` or `/youtube/channel/UC…`. The converter accepts `youtube.com/@handle` and `youtube.com/channel/UC…`, including Videos, Shorts and Community tabs. Direct `/@handle` and `/channel/UC…` aliases support replacing the YouTube domain. Author names in posts/videos link to the local channel profile when YouTube exposes the channel identity; identities are never inferred from display names.

Profiles show available banners, avatars, descriptions and counts, with separate tabs for videos, Shorts and community posts. Each tab lists up to 24 public entries returned in the initial YouTube page; the source link opens the rest on YouTube. Both legacy and modern channel/video card renderers are supported. Channel requests have a 6.5-second deadline and 4-MiB cap; successful results are cached for 60 seconds, and recent data can be reused during temporary outages. Source challenges remain retryable errors.

Copy and native-share actions normalize the URL before use, removing whitespace, line breaks and invisible formatting characters. Site origin configuration is trimmed and parsed as an origin so environment-variable whitespace cannot enter generated YouTube links. Clipboard regression tests verify the exact text written.

## Pagination, timestamps and legacy YouTube links

Channel profiles now use YouTube's continuation tokens to append further public videos, Shorts and posts. The initial WEB client context and token travel in a validated, one-hour cursor; pagination always uses the fixed YouTube browse endpoint, with no account cookies or arbitrary destination. Requests are bounded to 6.5 seconds/4 MiB, 20 pages per minute/client and eight concurrent requests per function instance. Duplicate entries are skipped, existing entries survive errors, and expired cursors require a page refresh. YouTube can change or invalidate continuations.

Legacy `/c/name` and `/user/name` channel URLs work in the converter and by replacing the domain. Video timestamps (`t`, `start`, `time_continue`, and `#t`) normalize to seconds and remain in the copied link, original link, browser player and Discord player metadata. Tracking parameters are removed.

Mobile galleries support swipe navigation, two-pointer pinch zoom, zoom buttons, double-click zoom, drag-to-pan when enlarged and fullscreen where the browser supports it. French formatting now covers upstream YouTube subscriber/video/view labels and relative publication dates, without translating creator text.

## Source monitoring

`/status` displays active checks of fixed public X, YouTube video/post/channel and Pixiv artwork samples. `/api/health` returns HTTP 200 or 503 and an aggregate JSON report, without source bodies, account tokens or visitor data. Checks are coalesced/cached for 60 seconds per instance and rate-limited. A failed sample can mean an individual sample became unavailable; it is not a guarantee of a platform-wide outage.

The `Monitor public sources` GitHub Actions workflow runs every six hours (and manually), fails when a source check fails, and retains JSON reports for 14 days. Notification delivery follows the repository owner's GitHub Actions notification settings. Monitoring does not post messages or send email itself.

## More than ten X photos with one share link

Large X photo albums now generate numbered JPEG mosaics instead of silently dropping photos after the tenth gallery item. The ordinary post URL stays the same. Photo-only albums now use up to four photos per panel: twelve photos become three panels, and twenty become five. All panels belong to one Discord Media Gallery so the client can offer navigation between enlarged panels. Portrait panels use an adaptive height so the source images occupy more of the preview. This is **one Discord component embed containing one shared Media Gallery**, not two independent native embeds. Users can still open and download every individual source image on the Fxt post page. Albums of ten or fewer photos retain their native image galleries.

Mosaics are generated from validated `pbs.twimg.com/media/…` photos, with contained (uncropped) tiles in source order. `/api/post-mosaic/username/id/N.jpg` accepts only post identifiers and group numbers, never an arbitrary image URL. Medium-sized source images are fetched with four workers, no redirects, 5-MiB body and 4-megapixel decode caps. Four-photo panels use 640-pixel tiles and preserve the full photo without cropping. Whole requests have a 7.5-second budget; failures return uncached retryable errors. Successful images are cached for 60 seconds with a bounded 16-MiB process cache. Limits are 120 requests/minute/client and twelve concurrent mosaic responses per function instance, allowing Discord to fetch all ten panels in parallel. Invalid groups return 404.

The planner respects Discord's ten-media total and 3,000-byte payload budget. It supports bounded albums up to 100 source photos, at most 20 source photos per panel, while preserving other playable media where the remaining slots allow. Unsupported/excessive source combinations keep their existing fallback. The `N-v3.jpg` panel URLs give the new layout a distinct asset cache key while leaving the share URL unchanged. Older `N.jpg` and `N-v2.jpg` URLs retain their former photo grouping for existing previews. The post page offers Individual images and Panels modes; both use the same swipe/keyboard viewer without leaving the page. Automated checks cover 12/20-image coverage, JPEG pixel content/order, portrait layout, input validation, cached rendering and the crawler response from one normal URL.


## Pixiv illustrations, manga pages and artist profiles

The converter accepts `pixiv.net/artworks/ID`, localized artwork links (including `/en/artworks/ID`), `/users/ID` and legacy member links. Share `/pixiv/artworks/ID` on the Fxt domain; replacing the Pixiv domain also supports `/artworks/ID`. Artwork pages show available text, tags, dates, counts and up to 200 source images, with swipe/zoom navigation, downloads, English/French controls and a link to the artist. Artist profiles are limited to verified artwork references.

Phixiv is the only artwork metadata provider. Its public status API returns bounded preview metadata. No direct Pixiv AJAX calls, account cookies or browser extension are used. Phixiv previews are not guaranteed original quality.

Phixiv has no artist catalogue API. Fxt can show a verified author and the referenced artwork from a status response; standalone profiles show a clear limitation and a link to Pixiv.

Discord receives one inline component gallery. Albums of at most ten images use individual photos; larger albums use four-image panels, increasing the group size when needed to fit Discord's ten-media limit (56 images become ten panels). Panels stay in one gallery for client navigation. Source-marked sensitive works retain their spoiler flag. Final rendering, spoiler visibility and caching remain controlled by Discord.

The image relay allows only HTTPS image paths on `i.pximg.net` or Phixiv's image relay, sends Pixiv's Referer, forbids redirects, and caps bodies at 12 MiB with a 7.5-second timeout. It preserves the response image format for downloads. Panel generation has a 12-second rendering budget and reuses the bounded Sharp renderer (5-MiB inputs, 4-megapixel decode limit, no cropping, bounded successful cache). Both endpoints have per-client request limits and concurrency limits. Artwork metadata is capped at 2 MiB/request with a 6.5-second overall deadline, successful caching for 60 seconds and shared pending reads. Source errors remain retryable and uncached. Unit and browser fixtures cover URL validation, identity checks, source failures, profile recovery, image attachments and large galleries; `/status` also probes the supplied real artwork sample.

## Distributed rate limits & shared cache (Redis)

For production deployments on Vercel (multi-instance), configure **Upstash Redis** to share rate limits and API cache across all instances:

1. Create a Redis database at https://console.upstash.com/redis → REST API
2. In Vercel Project Settings → Environment Variables, add:
   - `FXT_REDIS_REST_URL` = your Upstash REST URL (e.g. `https://xxx.upstash.io`)
   - `FXT_REDIS_REST_TOKEN` = your Upstash REST token (secret)
3. Redeploy.

When configured:
- **Rate limits** (GIF, video, image, pixiv, mosaic, health) become **global** across all instances
- **Concurrency slots** (video streams, GIF conversions, image downloads, mosaic renders) become **distributed semaphores**
- **Upstream API cache** (FxTwitter, YouTube, Phixiv responses) becomes **shared** (60s TTL), reducing upstream load
- `/api/health` includes `redis: { configured: true, reachable: true }` for monitoring

Without Redis, the original per-instance in-memory limits apply (suitable for low-traffic / single-instance deployments).

## Release validation and enhanced player

- Chromium runs the full regression suite; Firefox and WebKit run a focused compatibility check via `npm run test:cross-browser`. All dependency advisories are reported in CI; the production audit remains a required check.
- Before merging changes to `main`, require the GitHub Actions `Validate / checks` check in GitHub Settings → Rules → Rulesets (or branch protection). In Vercel, keep the production branch on `main` and configure required deployment checks if available on the project's plan. This repository cannot enforce account-level Vercel or GitHub settings by itself. Do not merge a failing PR.
- X video controls include source quality choices (only when real alternatives exist), HLS via native support or bundled hls.js (source CORS and browser codecs still apply), speed up to 4×, seek, loop, PiP, fullscreen, keyboard and touch gestures, optional next-video playback, and local playback preferences. YouTube retains its official embedded player.
- Theme, local favorites, opt-in history, and video data-saver settings are stored only in the browser. The PWA has a manifest and an offline navigation message; it does not persist post or video data offline. Profile search filters the currently fetched page, not all posts on X. Multi-video MP4 ZIPs are capped at 128 MiB.

Vercel's repository build command also checks lint, unit tests and the production audit before building. Browser checks run in GitHub Actions. The upstream cache deduplicates requests within an instance, stores successful responses for at most 60 seconds, and does not cache HTTP or network failures. Critical advisories in the complete dependency tree block CI until resolved.


## Reddit

Paste a public `reddit.com/r/Community/comments/ID/title/`, `reddit.com/comments/ID/`, `redd.it/ID`, a `reddit.com/gallery/ID` album link, or mobile `reddit.com/r/Community/s/TOKEN` link. Fxt creates `/reddit/comments/ID` (shared short links resolve to the canonical post). Direct replacement links such as `/r/Community/comments/ID/title/` also work. Comment deep links open the parent post. Public communities and user submissions are available under `/reddit/r/Community` and `/reddit/u/Username`.

With approved Reddit Data API access, set the server-side Vercel variables `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` and `REDDIT_USER_AGENT` (use a descriptive identifier including your own Reddit username). Fxt uses application-only OAuth, requests bounded JSON from reddit.com, and displays text, ordered image galleries, official Reddit-hosted video (HLS where supplied), score, dates and up to 20 top-level comments. Community and user post listings use pagination. No login, write actions, or user cookies are collected by Fxt. Private, removed and age-restricted content is not reproduced. Spoiler media is excluded from share previews. Data is fetched without persistent storage; only the application token is cached until shortly before expiry. The server never sends the token or secret to clients.

Without approved credentials, Fxt attempts a **limited title-only** preview through Reddit's official public oEmbed endpoint. If Reddit denies the request or the endpoint is unavailable, the original and retry links remain accessible. Full media, comments and feeds require approved OAuth access. The service does not scrape Reddit or work around its restrictions. Review Reddit's Data API terms and request access before enabling this integration: https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki . Discord receives metadata and, where supported, an inline gallery of up to ten images; its final rendering is outside Fxt's control. Videos play on Fxt, rather than advertising an audio-less fallback as a Discord video.

### Reddit without API credentials

When no Reddit OAuth credentials are configured, Fxt can display Reddit's official embed widget in the browser. The widget contacts Reddit directly and its content and availability are controlled by Reddit. If oEmbed fails, the Fxt page still offers the widget and the original link. Server-generated Discord media previews and Fxt's custom galleries, comments and feeds still require API access. Reddit may block or restrict embeds. No credentials are required for the widget itself. See https://support.reddithelp.com/hc/en-us/articles/360043033532-How-do-I-embed-a-Reddit-post-or-comment-in-an-article-or-other-publication .
