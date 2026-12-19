const isDev = process.env.NODE_ENV !== "production";
const playerPath = "/:username/status/:id/player";
const nonPlayerPath = "/:path((?![^/]+/status/[^/]+/player/?$).*)";

function contentSecurityPolicy(frameAncestors) {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://embed.reddit.com`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https: blob:",
    "media-src 'self' https://video.twimg.com https://*.youtube.com https://*.ytimg.com https://v.redd.it https://vxreddit.com blob:",
    "connect-src 'self' https://api.fxtwitter.com https://api.vxtwitter.com https://api.phixiv.net https://i.pximg.net https://pbs.twimg.com https://video.twimg.com https://*.youtube.com https://*.googleapis.com https://www.youtube.com https://v.redd.it https://vxreddit.com",
    "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://embed.reddit.com https://publish.reddit.com https://www.reddit.com",
    "worker-src 'self' blob:",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${frameAncestors}`
  ].join("; ");
}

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
          { key: "Strict-Transport-Security", value: "max-age=31536000" }
        ]
      },
      {
        source: nonPlayerPath,
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: contentSecurityPolicy("'none'") }
        ]
      },
      {
        source: playerPath,
        headers: [{ key: "Content-Security-Policy", value: contentSecurityPolicy("*") }]
      }
    ];
  }
};

export default config;
