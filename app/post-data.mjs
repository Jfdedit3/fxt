import { fetchApi } from "./upstream.mjs";
import { normalizePost } from "./post-schema.mjs";
import { getVxPost } from "./vx-post.mjs";

export function validParams(username, id) {
  return /^[a-zA-Z0-9_]{1,50}$/.test(username) && /^\d{1,30}$/.test(id);
}

export async function getPostResult(username, id, fetcher = fetch) {
  if (!validParams(username, id)) return { state: "not-found", post: null };
  const endpoints = [
    `https://api.fxtwitter.com/2/status/${encodeURIComponent(id)}`,
    `https://api.fxtwitter.com/${encodeURIComponent(username)}/status/${encodeURIComponent(id)}`
  ];
  const states = [];
  const results = await Promise.all(endpoints.map(endpoint => fetchApi(endpoint, fetcher)));
  for (const result of results) {
    if (result.state !== "ready") {
      states.push(result.state);
      continue;
    }
    const data = result.data;
    const post = [data.status, data.tweet, data.data?.status, data.data?.tweet, data.data].map(candidate => normalizePost(candidate, id)).find(Boolean);
    if (post) return { state: "ready", post };
    states.push("unavailable");
  }
  const fallback = await getVxPost(username, id, fetcher);
  if (fallback.post) return fallback;
  // A single provider can emit false 404s or 400s during an outage.
  // Only return a 404 if both Fx endpoints and vx independently report absence.
  // This indicates no public result, not proof the author deleted the post.
  states.push(fallback.state);
  return { state: states.every(state => state === "not-found") ? "not-found" : "unavailable", post: null };
}

export async function getPost(username, id, fetcher = fetch) {
  return (await getPostResult(username, id, fetcher)).post;
}
