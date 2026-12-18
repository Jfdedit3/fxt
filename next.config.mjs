/** @type {import('next').NextConfig} */
const config = {
  serverExternalPackages: ["ffmpeg-static", "sharp"],
  outputFileTracingIncludes: {
    "/api/gif": ["./node_modules/ffmpeg-static/ffmpeg"]
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          // CSP base (without nonce - added in middleware for dynamic nonce)
          { key: "Content-Security-Policy", value: [
            "default-src 'self'",
            "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://unpkg.com https://embed.reddit.com", // Next.js inline scripts + hls.js from CDN
            "style-src 'self' 'unsafe-inline'", // Tailwind/CSS-in-JS
            "img-src 'self' data: https: blob:", // images from Twitter, YouTube, Pixiv, etc.
            "media-src 'self' https://video.twimg.com https://*.youtube.com https://*.ytimg.com https://v.redd.it https://vxreddit.com blob:", // video sources
            "connect-src 'self' https://api.fxtwitter.com https://api.vxtwitter.com https://api.phixiv.net https://i.pximg.net https://pbs.twimg.com https://video.twimg.com https://*.youtube.com https://*.googleapis.com https://www.youtube.com https://v.redd.it https://vxreddit.com", // upstream APIs
            "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://embed.reddit.com https://publish.reddit.com https://www.reddit.com", // Embedded players
            "worker-src 'self' blob:", // hls.js workers
            "font-src 'self' data:",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "frame-ancestors 'none'"
          ].join("; ") }
        ]
      },
      { source: "/:path((?![^/]+/status/[^/]+/player/?$).*)", headers: [{ key: "X-Frame-Options", value: "DENY" }] }
    ];
  }
};

export default config;

