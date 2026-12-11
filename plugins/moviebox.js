import "../shims/globals.js";
import { fetchWithHostPool, PATHS } from "../vendor/spun/mb_direct.ts";

// MovieBox talks to the Android API directly from the phone (no relay).
const MEDIA_UA = "com.community.oneroom/50020044 (Linux; U; Android 13; en_US; 23078RKD5C; Build/TQ2A.230405.003; Cronet/135.0.7012.3)";
const env = {
  MOVIEBOX_SESSION_KV: {
    get: (k) => MZ.storage.get("moviebox:" + k),
    put: (k, v) => MZ.storage.set("moviebox:" + k, v),
    delete: (k) => MZ.storage.remove("moviebox:" + k),
  },
};

const norm = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim();

function score(item, req) {
  const want = req.kind === "movie" ? 1 : 2;
  if (item.subjectType !== want) return -1;
  const a = norm(item.title).replace(/\s*(s\d+|season \d+).*$/, ""), b = norm(req.title);
  let s = 0;
  if (a === b) s += 100; else if (a.startsWith(b) || b.startsWith(a)) s += 60; else if (a.includes(b)) s += 30; else return -1;
  const y = parseInt(String(item.releaseDate || "").slice(0, 4), 10);
  if (req.year && y) { const d = Math.abs(y - req.year); s += d === 0 ? 40 : d === 1 ? 20 : -40; }
  return s;
}

MZ.register({
  id: "moviebox",
  kinds: ["movie", "tv"],
  async extract(req) {
    if (!req.title) return [];
    const search = await fetchWithHostPool(env, PATHS.search, "POST", undefined, { keyword: req.title, page: 1, perPage: 20, subjectType: 0 });
    const items = (search && search.items) || [];
    const ranked = items.map((it) => [score(it, req), it]).filter(([s]) => s > 0).sort((x, y) => y[0] - x[0]);
    MZ.log("[moviebox] search", items.length, "matches", ranked.length);
    if (!ranked.length) return [];
    const item = ranked[0][1];
    const se = req.kind === "movie" ? 0 : req.season || 1;
    const ep = req.kind === "movie" ? 0 : req.episode || 1;
    const res = await fetchWithHostPool(env, PATHS.resource, "GET", { subjectId: item.subjectId, se, ep, resolution: 0, page: 1, perPage: 20 });
    const list = (res && res.list) || [];
    MZ.log("[moviebox] resources", list.length, list.map((r) => r.resolution + ":" + r.size + "/" + r.duration).join(","));
    const out = [];
    for (const r of list) {
      if (!r.resourceLink) continue;
      const size = Number(r.size) || 0, dur = Number(r.duration) || 0;
      // MovieBox serves a short placeholder clip to clients it distrusts.
      // A real title is never under ~40 KB per second of runtime.
      if (size && dur && size / dur < 40000) continue;
      if (size && size < 20 * 1024 * 1024) continue;
      out.push({
        url: r.resourceLink, type: "file", quality: (r.resolution ? r.resolution + "p" : "Auto"),
        headers: { "User-Agent": MEDIA_UA, Accept: "video/mp4,video/*;q=0.9,*/*;q=0.8" },
        size: size || null, duration: dur || null,
      });
    }
    return out.sort((a, b) => parseInt(b.quality) - parseInt(a.quality));
  },
});
