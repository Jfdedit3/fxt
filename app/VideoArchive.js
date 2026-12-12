"use client";
import { useState } from "react";
import { useLanguage } from "./Language";
const max = 128 * 1024 * 1024;
export default function VideoArchive({ urls }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false), [error, setError] = useState(false);
  if (urls.length < 2) return null;
  async function download() {
    setBusy(true); setError(false);
    let total = 0;
    try {
      const files = {};
      for (let i=0;i<urls.length;i++) {
        const response = await fetch(urls[i], { signal: AbortSignal.timeout(60000) });
        if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== "video/mp4" || !response.body) throw Error("Unavailable");
        const reader = response.body.getReader(), chunks = [];
        try {
          while (true) {
            const { value, done } = await reader.read(); if (done) break;
            total += value.byteLength; if (total > max) throw Error("Archive too large");
            chunks.push(value);
          }
        } catch (failure) { await reader.cancel().catch(() => {}); throw failure; }
        files["fxt-video-" + (i+1) + ".mp4"] = new Uint8Array(await new Blob(chunks).arrayBuffer());
      }
      const { zipSync } = await import("fflate");
      const url = URL.createObjectURL(new Blob([zipSync(files, { level: 0 })], { type: "application/zip" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = "fxt-videos.zip"; document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch { setError(true); } finally { setBusy(false); }
  }
  return <div className="fxtArchive"><button type="button" className="mediaDownload" disabled={busy} onClick={download}>{t(busy ? "Preparing video archive…" : "Download all videos")}</button>{error && <p role="alert">{t("Video archive unavailable.")}</p>}</div>;
}
