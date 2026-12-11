import "../shims/globals.js";
import { autoembedExtract } from "../vendor/water/autoembed.js";
MZ.register({
  id: "autoembed",
  kinds: ["movie", "tv"],
  async extract(req) {
    const type = req.kind === "movie" ? "movie" : "tv";
    return (await autoembedExtract(type, req.tmdbId, req.season || 1, req.episode || 1)) || [];
  },
});
