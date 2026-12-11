const PUBLIC_TMDB_KEYS = [
  "439c478a771f35c05022f9feabcca01c",
  "1865f43a0549ca50d341dd9ab8b29f49",
  "e763e003f57245b0d5f47f2e16d946cf",
  "a0f3ec7ad97db59c00931e7a88a827da",
];
import { resolveImdbId } from "./subtitles.js";

const BASE = "https://api.themoviedb.org/3";

// Cache for metadata lookups
const metaCache = new Map();
const CACHE_TTL = 30 * 60 * 1000; // 30 min cache

function getCached(key) {
  const item = metaCache.get(key);
  if (!item) return null;
  if (Date.now() > item.exp) {
    metaCache.delete(key);
    return null;
  }
  return item.data;
}

function setCached(key, data) {
  if (metaCache.size > 500) {
    const oldest = metaCache.keys().next().value;
    metaCache.delete(oldest);
  }
  metaCache.set(key, { data, exp: Date.now() + CACHE_TTL });
}

async function fetchCinemeta(path) {
  const res = await fetch(`https://v3-cinemeta.strem.io${path}`, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`Cinemeta HTTP ${res.status}`);
  return res.json();
}

async function fallbackMovie(id) {
  const cacheKey = `movie:${id}`;
  const hit = getCached(cacheKey);
  if (hit) return hit;

  const imdbId = await resolveImdbId("movie", id);
  if (!imdbId) throw new Error(`Movie not found for ID ${id}`);

  const data = await fetchCinemeta(`/meta/movie/${imdbId}.json`);
  const meta = data?.meta;
  if (!meta) throw new Error(`No metadata returned for ${imdbId}`);

  const result = {
    id: Number(id) || meta.moviedb_id || 0,
    imdb_id: imdbId,
    title: meta.name,
    original_title: meta.name,
    overview: meta.description || "",
    poster_path: meta.poster || null,
    backdrop_path: meta.background || null,
    release_date: meta.releaseInfo || meta.year || "",
    genres: (meta.genres || []).map((g) => ({ name: g })),
    runtime: meta.runtime ? parseInt(meta.runtime, 10) : null,
    vote_average: meta.imdbRating ? parseFloat(meta.imdbRating) : null,
    credits: {
      cast: (meta.cast || []).map((name) => ({ name, character: "" })),
      crew: (meta.director || []).map((name) => ({ name, job: "Director" })),
    },
    similar: { results: [] },
    videos: {
      results: (meta.trailers || []).map((t) => ({
        key: t.source,
        site: "YouTube",
        type: "Trailer",
        name: "Official Trailer",
      })),
    },
  };

  setCached(cacheKey, result);
  return result;
}

async function fallbackTv(id) {
  const cacheKey = `tv:${id}`;
  const hit = getCached(cacheKey);
  if (hit) return hit;

  const imdbId = await resolveImdbId("tv", id);
  if (!imdbId) throw new Error(`TV show not found for ID ${id}`);

  const data = await fetchCinemeta(`/meta/series/${imdbId}.json`);
  const meta = data?.meta;
  if (!meta) throw new Error(`No metadata returned for ${imdbId}`);

  // Group videos/episodes into seasons
  const seasonMap = new Map();
  for (const ep of meta.videos || []) {
    const s = ep.season ?? 1;
    if (!seasonMap.has(s)) seasonMap.set(s, []);
    seasonMap.get(s).push({
      id: ep.id,
      name: ep.name || ep.title || `Episode ${ep.episode ?? ep.number}`,
      overview: ep.overview || ep.description || "",
      episode_number: ep.episode ?? ep.number,
      season_number: s,
      still_path: ep.thumbnail || null,
      air_date: ep.released ? ep.released.split("T")[0] : "",
    });
  }

  const seasons = Array.from(seasonMap.entries()).map(([num, eps]) => ({
    season_number: num,
    name: `Season ${num}`,
    episode_count: eps.length,
    episodes: eps,
  }));

  const result = {
    id: Number(id) || meta.moviedb_id || 0,
    imdb_id: imdbId,
    name: meta.name,
    original_name: meta.name,
    overview: meta.description || "",
    poster_path: meta.poster || null,
    backdrop_path: meta.background || null,
    first_air_date: meta.releaseInfo || meta.year || "",
    genres: (meta.genres || []).map((g) => ({ name: g })),
    number_of_seasons: seasons.length || 1,
    seasons,
    vote_average: meta.imdbRating ? parseFloat(meta.imdbRating) : null,
    credits: {
      cast: (meta.cast || []).map((name) => ({ name, character: "" })),
      crew: (meta.director || []).map((name) => ({ name, job: "Director" })),
    },
    similar: { results: [] },
    videos: {
      results: (meta.trailers || []).map((t) => ({
        key: t.source,
        site: "YouTube",
        type: "Trailer",
        name: "Official Trailer",
      })),
    },
  };

  setCached(cacheKey, result);
  return result;
}

async function fallbackSeason(id, seasonNum) {
  const tvData = await fallbackTv(id);
  const sNum = parseInt(seasonNum, 10);
  const found = tvData.seasons.find((s) => s.season_number === sNum);
  if (!found) throw new Error(`Season ${seasonNum} not found for TV ID ${id}`);

  return {
    _id: `${id}_s${seasonNum}`,
    air_date: tvData.first_air_date,
    name: found.name,
    overview: "",
    id: sNum,
    poster_path: tvData.poster_path,
    season_number: sNum,
    episodes: found.episodes || [],
  };
}

async function fallbackSearch(type, query) {
  const cType = type === "tv" || type === "series" ? "series" : "movie";
  const data = await fetchCinemeta(
    `/catalog/${cType}/top/search=${encodeURIComponent(query)}.json`,
  );
  const metas = data?.metas || [];
  const results = metas.map((m) => ({
    id: m.moviedb_id || m.imdb_id || m.id,
    imdb_id: m.imdb_id || m.id,
    title: m.name,
    name: m.name,
    overview: m.description || "",
    poster_path: m.poster || null,
    backdrop_path: m.background || null,
    release_date: m.releaseInfo || m.year || "",
    first_air_date: m.releaseInfo || m.year || "",
    media_type: m.type === "series" ? "tv" : "movie",
    vote_average: m.imdbRating ? parseFloat(m.imdbRating) : null,
  }));
  return { page: 1, results, total_results: results.length, total_pages: 1 };
}

async function fallbackTrending(type) {
  const cType = type === "tv" || type === "series" ? "series" : "movie";
  const data = await fetchCinemeta(`/top/catalog/${cType}/top.json`);
  const metas = data?.metas || [];
  const results = metas.map((m) => ({
    id: m.moviedb_id || m.imdb_id || m.id,
    imdb_id: m.imdb_id || m.id,
    title: m.name,
    name: m.name,
    overview: m.description || "",
    poster_path: m.poster || null,
    backdrop_path: m.background || null,
    release_date: m.releaseInfo || m.year || "",
    first_air_date: m.releaseInfo || m.year || "",
    media_type: m.type === "series" ? "tv" : "movie",
  }));
  return { page: 1, results, total_results: results.length, total_pages: 1 };
}

async function fallbackTmdb(path, params = {}) {
  const movieMatch = path.match(/^\/movie\/(\d+|tt\d+)/);
  if (movieMatch) return await fallbackMovie(movieMatch[1]);

  const seasonMatch = path.match(/^\/tv\/(\d+|tt\d+)\/season\/(\d+)/);
  if (seasonMatch) return await fallbackSeason(seasonMatch[1], seasonMatch[2]);

  const tvMatch = path.match(/^\/tv\/(\d+|tt\d+)/);
  if (tvMatch) return await fallbackTv(tvMatch[1]);

  if (path.startsWith("/search/")) {
    const type = path.split("/")[2] || "movie";
    return await fallbackSearch(type, params.query || "");
  }

  if (path.startsWith("/trending/")) {
    const type = path.split("/")[2] || "movie";
    return await fallbackTrending(type);
  }

  throw new Error(`Endpoint not supported in zero-key fallback mode: ${path}`);
}

export async function tmdb(path, params = {}, customKey = null) {
  const key =
    customKey ||
    (typeof process !== "undefined" && process.env?.TMDB_API_KEY) ||
    PUBLIC_TMDB_KEYS[0];

  const url = new URL(BASE + path);
  url.searchParams.set("api_key", key);
  for (const [k, v] of Object.entries(params)) {
    if (v != null) url.searchParams.set(k, v);
  }

  try {
    const res = await fetch(url);
    if (!res.ok) {
      // Try next key if unauthorized or rate limited
      if (res.status === 401 || res.status === 429) {
        for (const backupKey of PUBLIC_TMDB_KEYS) {
          if (backupKey === key) continue;
          url.searchParams.set("api_key", backupKey);
          const backupRes = await fetch(url);
          if (backupRes.ok) return await backupRes.json();
        }
      }
      return await fallbackTmdb(path, params);
    }
    return await res.json();
  } catch (err) {
    return await fallbackTmdb(path, params);
  }
}

/**
 * Direct Trailer extraction without third-party iframe / ad embeds
 */
export async function getDirectTrailer(tmdbId, type = "movie") {
  const isTV = type === "tv" || type === "series";
  let title = "";
  try {
    const meta = await tmdb(isTV ? `/tv/${tmdbId}` : `/movie/${tmdbId}`);
    title = meta?.title || meta?.name || meta?.original_title || meta?.original_name || "";
  } catch (_) {}

  // 1. MovieBox CDN extraction (returns direct progressive MP4)
  if (title) {
    try {
      const { movieboxSearch } = await import("./moviebox.js");
      const searchItems = await movieboxSearch(title);
      const cleanTitle = title.toLowerCase().trim();
      const match =
        searchItems.find((i) => (i?.title || "").toLowerCase().trim() === cleanTitle) ||
        searchItems[0];

      if (match) {
        let directUrl = null;
        if (match.trailer?.VideoAddress?.url) {
          directUrl = match.trailer.VideoAddress.url;
        } else if (Array.isArray(match.preVideoAddress) && match.preVideoAddress[0]?.url) {
          directUrl = match.preVideoAddress[0].url;
        } else if (match.trailer_url) {
          directUrl = match.trailer_url;
        }

        if (directUrl && directUrl.startsWith("http")) {
          return {
            tmdbId: Number(tmdbId),
            title: title || match.title,
            trailerUrl: directUrl,
            format: "mp4",
            isDirect: true,
            provider: "moviebox",
          };
        }
      }
    } catch (e) {
      console.log("[trailer] moviebox search error:", e.message);
    }
  }

  // 2. TMDB official video trailer fallback
  try {
    const vids = await tmdb(isTV ? `/tv/${tmdbId}/videos` : `/movie/${tmdbId}/videos`);
    const results = vids?.results || [];
    const officialTrailer =
      results.find((v) => v.type === "Trailer" && v.site === "YouTube") ||
      results.find((v) => v.type === "Teaser" && v.site === "YouTube") ||
      results[0];

    if (officialTrailer) {
      const ytKey = officialTrailer.key;
      return {
        tmdbId: Number(tmdbId),
        title,
        trailerName: officialTrailer.name,
        trailerUrl: `https://www.youtube.com/watch?v=${ytKey}`,
        embedUrl: `https://www.youtube.com/embed/${ytKey}?autoplay=1`,
        format: "youtube",
        isDirect: false,
        youtubeKey: ytKey,
      };
    }
  } catch (e) {
    console.log("[trailer] tmdb videos error:", e.message);
  }

  return {
    tmdbId: Number(tmdbId),
    title,
    trailerUrl: null,
    format: null,
    isDirect: false,
    error: "Trailer not found",
  };
}
