import "../shims/globals.js";
import { vidlinkExtract } from "../vendor/water/vidlink.js";
const clean = (h) => {
  if (!h) return h;
  const o = {};
  for (const [k, v] of Object.entries(h)) if (v !== null && v !== undefined) o[k] = String(v);
  return o;
};
MZ.register({
  id: "vidlink",
  kinds: ["movie", "tv"],
  async extract(req) {
    const type = req.kind === "movie" ? "movie" : "tv";
    const out = (await vidlinkExtract(type, req.tmdbId, req.season || 1, req.episode || 1)) || [];
    // Drop decoy links (fzmovies web pages etc.) – only real media is useful.
    return out
      .filter((s) => s && s.url && !/fzmovies|\.html?(\?|$)/i.test(s.url))
      .map((s) => ({ ...s, headers: clean(s.headers) }));
  },
});
