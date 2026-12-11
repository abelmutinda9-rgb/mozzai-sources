import "../shims/globals.js";
import { xpassExtract } from "../vendor/water/xpass.js";
MZ.register({
  id: "xpass",
  kinds: ["movie", "tv"],
  async extract(req) {
    const type = req.kind === "movie" ? "movie" : "tv";
    return (await xpassExtract(type, req.tmdbId, req.season || 1, req.episode || 1)) || [];
  },
});
