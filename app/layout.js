import "./globals.css";
import { cookies } from "next/headers";
import Language from "./Language";
import SiteTools from "./SiteTools";

function getSiteOrigin() {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch { /* Fall back to the default URL. */ }
  }
  return process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000";
}

export const metadata = {
  metadataBase: new URL(getSiteOrigin()),
  title: "Fxt — X, YouTube & Pixiv, better previews",
  description: "A fast, privacy-minded alternative for sharing X/Twitter, YouTube and Pixiv links with rich previews.",
  openGraph: {
    type: "website",
    siteName: "Fxt",
    title: "Fxt — X, YouTube & Pixiv, better previews",
    description: "Share X posts with rich previews."
  },
  twitter: {
    card: "summary_large_image",
    title: "Fxt — X, YouTube & Pixiv, better previews",
    description: "Share X posts with rich previews."
  }
};

export default async function RootLayout({ children }) {
  const language = (await cookies()).get("fxt_language")?.value === "fr" ? "fr" : "en";

  // Register service worker for PWA offline support
  if (typeof window !== "undefined" && "serviceWorker" in navigator) {
    // eslint-disable-next-line no-console
    navigator.serviceWorker.register("/sw.js").catch((err) => {
      console.warn("SW registration failed:", err);
    });
  }

  return <html lang={language}><body><Language initialLanguage={language}><SiteTools />{children}</Language></body></html>;
}
