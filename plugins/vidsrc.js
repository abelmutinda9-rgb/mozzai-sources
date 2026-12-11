import "../shims/globals.js";
import { vidsrcExtract } from "../vendor/water/vidsrc.js";
MZ.register({
  id: "vidsrc",
  kinds: ["movie", "tv"],
  async extract(req) {
    const type = req.kind === "movie" ? "movie" : "tv";
    return (await vidsrcExtract(type, req.tmdbId, req.season || 1, req.episode || 1)) || [];
  },
});
