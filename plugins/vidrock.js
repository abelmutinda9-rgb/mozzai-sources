import "../shims/globals.js";
import { vidrockExtract } from "../vendor/water/vidrock.js";
MZ.register({
  id: "vidrock",
  kinds: ["movie", "tv"],
  async extract(req) {
    const type = req.kind === "movie" ? "movie" : "tv";
    return (await vidrockExtract(type, req.tmdbId, req.season || 1, req.episode || 1)) || [];
  },
});
