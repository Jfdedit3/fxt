"use client";
import { useEffect, useRef } from "react";
import { redditOriginal } from "./reddit-url.mjs";
import { useLanguage } from "./Language";

export default function RedditEmbed({ id }) {
  const container = useRef(null);
  const { t } = useLanguage();
  const original = redditOriginal(id);
  useEffect(() => {
    if (!original || !container.current) return;
    const host = container.current;
    const quote = document.createElement("blockquote");
    quote.className = "reddit-embed-bq";
    const link = document.createElement("a");
    link.href = original;
    link.textContent = "Reddit";
    quote.appendChild(link);
    const script = document.createElement("script");
    script.src = "https://embed.reddit.com/widgets.js";
    script.async = true;
    host.append(quote, script);
    return () => { host.replaceChildren(); };
  }, [original]);
  if (!original) return null;
  return <section><h1>Reddit</h1><p className="detailMeta">{t("Reddit embed fallback")}</p>
    <div ref={container} />
    <a className="plainLink" href={original} target="_blank" rel="noreferrer">{t("View on Reddit ↗")}</a>
  </section>;
}
