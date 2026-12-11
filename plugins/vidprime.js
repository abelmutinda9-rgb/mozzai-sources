import "../shims/globals.js";
import { vidprimeExtract } from "../vendor/water/vidprime.js";
MZ.register({
  id: "vidprime",
  kinds: ["movie", "tv"],
  async extract(req) {
    const type = req.kind === "movie" ? "movie" : "tv";
    return (await vidprimeExtract(type, req.tmdbId, req.season || 1, req.episode || 1)) || [];
  },
});
