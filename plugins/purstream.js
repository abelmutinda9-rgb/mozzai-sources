import "../shims/globals.js";
import { purstreamExtract } from "../vendor/water/purstream.js";
MZ.register({
  id: "purstream",
  kinds: ["movie", "tv"],
  async extract(req) {
    const type = req.kind === "movie" ? "movie" : "tv";
    return (await purstreamExtract(type, req.tmdbId, req.season || 1, req.episode || 1)) || [];
  },
});
