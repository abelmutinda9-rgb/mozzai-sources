/* MOZZAI source runtime (loaded into the app's hidden browser).
 * Provides: fetch/Response/Headers backed by the app's native networking
 * (no CORS, any header allowed), persistent storage, and a plugin registry.
 * Updated over the air together with the plugins. */
(function () {
  if (globalThis.MZ && globalThis.MZ.__ready) return;
  const native = (name, payload) => {
    if (globalThis.flutter_inappwebview && globalThis.flutter_inappwebview.callHandler)
      return globalThis.flutter_inappwebview.callHandler(name, payload);
    if (globalThis.__mzNative) return globalThis.__mzNative(name, JSON.stringify(payload)).then((r) => (typeof r === "string" ? JSON.parse(r) : r));
    return Promise.reject(new Error("no native bridge"));
  };

  const b64ToBytes = (b64) => { const s = atob(b64 || ""); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  const bytesToB64 = (u8) => { let s = ""; const C = 0x8000; for (let i = 0; i < u8.length; i += C) s += String.fromCharCode.apply(null, u8.subarray(i, i + C)); return btoa(s); };

  class MZHeaders {
    constructor(init) {
      this._h = {};
      if (!init) return;
      if (init instanceof MZHeaders || (typeof init.forEach === "function" && !Array.isArray(init))) init.forEach((v, k) => this.set(k, v));
      else if (Array.isArray(init)) init.forEach(([k, v]) => this.set(k, v));
      else Object.keys(init).forEach((k) => this.set(k, init[k]));
    }
    set(k, v) { this._h[String(k).toLowerCase()] = String(v); }
    append(k, v) { const key = String(k).toLowerCase(); this._h[key] = this._h[key] ? this._h[key] + ", " + v : String(v); }
    get(k) { const v = this._h[String(k).toLowerCase()]; return v === undefined ? null : v; }
    has(k) { return String(k).toLowerCase() in this._h; }
    delete(k) { delete this._h[String(k).toLowerCase()]; }
    forEach(cb) { Object.keys(this._h).forEach((k) => cb(this._h[k], k, this)); }
    entries() { return Object.entries(this._h)[Symbol.iterator](); }
    keys() { return Object.keys(this._h)[Symbol.iterator](); }
    values() { return Object.values(this._h)[Symbol.iterator](); }
    [Symbol.iterator]() { return this.entries(); }
    getSetCookie() { const v = this._h["set-cookie"]; return v ? v.split(/,(?=[^;]+=)/) : []; }
    toObject() { return Object.assign({}, this._h); }
  }

  class MZResponse {
    constructor(bytes, init = {}) {
      this._bytes = bytes instanceof Uint8Array ? bytes : new TextEncoder().encode(bytes == null ? "" : String(bytes));
      this.status = init.status === undefined ? 200 : init.status;
      this.statusText = init.statusText || "";
      this.ok = this.status >= 200 && this.status < 300;
      this.headers = new MZHeaders(init.headers || {});
      this.url = init.url || "";
      this.redirected = !!init.redirected;
      this.bodyUsed = false;
    }
    async arrayBuffer() { this.bodyUsed = true; return this._bytes.buffer.slice(this._bytes.byteOffset, this._bytes.byteOffset + this._bytes.byteLength); }
    async text() { this.bodyUsed = true; return new TextDecoder().decode(this._bytes); }
    async json() { return JSON.parse(await this.text()); }
    async blob() { return new Blob([this._bytes]); }
    async bytes() { return this._bytes; }
    clone() { return new MZResponse(this._bytes, { status: this.status, headers: this.headers, url: this.url }); }
    get body() { const b = this._bytes; return new ReadableStream({ start(c) { c.enqueue(b); c.close(); } }); }
  }

  async function encodeBody(body) {
    if (body == null) return null;
    if (typeof body === "string") return bytesToB64(new TextEncoder().encode(body));
    if (body instanceof URLSearchParams) return bytesToB64(new TextEncoder().encode(body.toString()));
    if (body instanceof ArrayBuffer) return bytesToB64(new Uint8Array(body));
    if (ArrayBuffer.isView(body)) return bytesToB64(new Uint8Array(body.buffer, body.byteOffset, body.byteLength));
    if (body instanceof Blob) return bytesToB64(new Uint8Array(await body.arrayBuffer()));
    return bytesToB64(new TextEncoder().encode(String(body)));
  }

  async function mzFetch(input, init = {}) {
    let url = input, method = init.method, headers = init.headers, body = init.body;
    if (input && typeof input === "object" && !(input instanceof URL)) {
      url = input.url; method = method || input.method; headers = headers || input.headers; body = body !== undefined ? body : input.body;
    }
    url = String(url);
    if (url.startsWith("data:")) return globalThis.__nativeFetch(url);
    const h = new MZHeaders(headers || {});
    if (init.body instanceof URLSearchParams && !h.has("content-type")) h.set("content-type", "application/x-www-form-urlencoded;charset=UTF-8");
    const timeoutMs = init.timeout || 15000;
    const req = native("mzFetch", {
      url, method: (method || "GET").toUpperCase(), headers: h.toObject(),
      body: await encodeBody(body), redirect: init.redirect || "follow", timeoutMs,
    });
    const signal = init.signal;
    const res = await (signal ? Promise.race([req, new Promise((_, rej) => {
      if (signal.aborted) rej(new DOMException("Aborted", "AbortError"));
      signal.addEventListener && signal.addEventListener("abort", () => rej(new DOMException("Aborted", "AbortError")));
    })]) : req);
    if (!res || res.error) throw new TypeError("fetch failed: " + ((res && res.error) || "unknown"));
    return new MZResponse(b64ToBytes(res.body), { status: res.status, headers: res.headers, url: res.url || url, redirected: res.url && res.url !== url });
  }

  globalThis.__nativeFetch = globalThis.fetch && globalThis.fetch.bind(globalThis);
  globalThis.fetch = mzFetch;
  globalThis.Headers = MZHeaders;
  globalThis.Response = MZResponse;
  if (!AbortSignal.timeout) AbortSignal.timeout = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };

  const plugins = {};
  const MZ = {
    __ready: true,
    version: 1,
    plugins,
    native,
    register(def) { if (!def || !def.id) throw new Error("plugin needs id"); plugins[def.id] = def; },
    storage: {
      get: (k) => native("mzStorage", { op: "get", key: k }).then((r) => (r && r.value !== undefined ? r.value : null)),
      set: (k, v) => native("mzStorage", { op: "set", key: k, value: v }),
      remove: (k) => native("mzStorage", { op: "remove", key: k }),
    },
    log: (...a) => { try { native("mzLog", { msg: a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ") }); } catch (_) {} },
    // Called by the app: call any plugin method (anime episodes/watch etc).
    async call(id, method, args) {
      const p = plugins[id];
      if (!p || typeof p[method] !== "function") return { ok: false, error: "missing " + id + "." + method };
      try { return { ok: true, value: await p[method](...(args || [])) }; }
      catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
    },
    // Called by the app: run one plugin and return normalized streams.
    async run(id, req) {
      const p = plugins[id];
      if (!p) return { ok: false, error: "plugin not loaded: " + id, streams: [] };
      try {
        const streams = (await p.extract(req)) || [];
        return { ok: true, streams: streams.filter((s) => s && s.url).map((s) => ({
          url: s.url, type: s.type || (/\.m3u8/i.test(s.url) ? "hls" : "file"),
          quality: s.quality || s.label || "Auto", headers: s.headers || {},
          subtitles: s.subtitles || s.captions || [], size: s.size || null, duration: s.duration || null,
          language: s.language || s.lang || null, audio: s.audio || null,
        })) };
      } catch (e) { return { ok: false, error: String((e && e.message) || e), streams: [] }; }
    },
  };
  globalThis.MZ = MZ;
})();
