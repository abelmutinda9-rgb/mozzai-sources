import "../shims/globals.js";
import { vidzeeExtract } from "../vendor/water/vidzee.js";
MZ.register({
  id: "vidzee",
  kinds: ["movie", "tv"],
  async extract(req) {
    const type = req.kind === "movie" ? "movie" : "tv";
    return (await vidzeeExtract(type, req.tmdbId, req.season || 1, req.episode || 1)) || [];
  },
});
