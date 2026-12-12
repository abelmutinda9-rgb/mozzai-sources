import "../shims/globals.js";
// Wraps an Anivexa provider (AniList-id based) as an in-app anime plugin.
export function registerAnime(id, mod) {
  MZ.register({
    id,
    kinds: ["anime"],
    async extract() { return []; },
    async episodes(anilistId) {
      const r = await mod.getEpisodes(Number(anilistId));
      const eps = r?.episodes || { sub: [], dub: [] };
      const dubSet = new Set((eps.dub || []).map((e) => e.number));
      return {
        title: r?.meta?.title || null,
        sub: (eps.sub || []).map((e) => ({ number: e.number, title: e.title || null, image: e.image || null, description: e.description || null, filler: !!e.filler, id: e.id, hasDub: dubSet.has(e.number) })),
        dub: (eps.dub || []).map((e) => ({ number: e.number, title: e.title || null, image: e.image || null, description: e.description || null, filler: !!e.filler, id: e.id, hasDub: true })),
      };
    },
    async watch(path) {
      const res = await mod.default.fetch({ url: "https://mozzai.local/" + String(path).replace(/^\//, ""), method: "GET" });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error || ("HTTP " + res.status));
      return (j.streams || [])
        .filter((s) => s && s.url && !/^https:\/\/mozzai\.local\//.test(s.url) && s.type !== "embed")
        .map((s) => {
          const headers = Object.assign({}, s.headers || {});
          if (s.referer && !headers.Referer && !headers.referer) headers.Referer = s.referer;
          return { url: s.url, type: s.type === "mp4" ? "file" : (s.type || (/\.m3u8/i.test(s.url) ? "hls" : "file")), quality: s.quality || s.label || "Auto", server: s.server || id, headers, subtitles: s.subtitles || s.tracks || [], audio: s.audio || null };
        });
    },
  });
}
