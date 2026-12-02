import { getCache } from "@vercel/functions";

// Each peer owns one short-lived mailbox. Concurrent peers never overwrite each other.
export default async function exchange(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "POST") return res.status(405).end();
  let origin;
  try { origin = new URL(req.headers.origin).host; } catch {}
  if (origin !== req.headers.host) return res.status(403).end();
  const { key, side, frame } = req.body || {};
  if (typeof key !== "string" || !/^[a-f0-9]{32}$/.test(key) ||
      (side !== 0 && side !== 1) || !frame || !Number.isSafeInteger(frame.tick) ||
      frame.tick < 1 || !Array.isArray(frame.events) || frame.events.length > 24 ||
      JSON.stringify(frame).length > 96000) return res.status(400).end();
  const cache = getCache({ namespace: "campus-links-v1" });
  const [, other] = await Promise.all([
    cache.set(key + side, frame, { ttl: 20, name: "campus-link" }),
    cache.get(key + (1 - side)),
  ]);
  return res.status(200).json({ frame: other || null });
}
