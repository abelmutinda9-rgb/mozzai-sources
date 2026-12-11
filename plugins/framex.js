import "../shims/globals.js";
import { framexExtract } from "../vendor/water/framex.js";
MZ.register({
  id: "framex",
  kinds: ["movie", "tv"],
  async extract(req) {
    const type = req.kind === "movie" ? "movie" : "tv";
    return (await framexExtract(type, req.tmdbId, req.season || 1, req.episode || 1)) || [];
  },
});
