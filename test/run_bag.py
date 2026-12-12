# Loads the runtime + plugins into headless Chromium (like the app's hidden
# WebView) with a Python native bridge standing in for the Dart one.
import asyncio, base64, json, sys, time, urllib.request, ssl
from playwright.async_api import async_playwright
import httpx
STORE = {}
OUT = {}
import os; DEBUG = os.environ.get("DEBUG")
client = httpx.AsyncClient(http2=False, verify=False, timeout=20)
async def native(name, payload):
    p = json.loads(payload)
    if name == "mzFetch":
        if DEBUG: print("   fetch", p["method"], p["url"][:110])
        try:
            body = base64.b64decode(p["body"]) if p.get("body") else None
            r = await client.request(p["method"], p["url"], headers=p["headers"], content=body,
                                     follow_redirects=p.get("redirect") != "manual", timeout=p.get("timeoutMs", 15000) / 1000)
            if DEBUG: print("     ->", r.status_code, r.headers.get("content-type"), len(r.content))
            return json.dumps({"status": r.status_code, "headers": {k.lower(): v for k, v in r.headers.items()},
                               "body": base64.b64encode(r.content).decode(), "url": str(r.url)})
        except Exception as e:
            return json.dumps({"error": repr(e)[:200]})
    if name == "mzStorage":
        if p["op"] == "get": return json.dumps({"value": STORE.get(p["key"])})
        if p["op"] == "set": STORE[p["key"]] = p["value"]; return json.dumps({})
        STORE.pop(p["key"], None); return json.dumps({})
    if name == "mzLog":
        if DEBUG: print("   log:", p["msg"][:200])
        return json.dumps({})
    return json.dumps({"error": "unknown"})

async def check(s):
    h = {"User-Agent": "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36", **(s.get("headers") or {})}
    try:
        if s["type"] == "hls":
            r = await client.get(s["url"], headers=h, follow_redirects=True, timeout=8)
            t = r.text.lstrip()
            if not t.startswith("#EXTM3U"): return f"bad({r.status_code} not m3u8)"
            lines = [l for l in t.splitlines() if l and not l.startswith("#")]
            if not lines: return "bad(empty)"
            u = str(httpx.URL(str(r.url)).join(lines[0]))
            r2 = await client.get(u, headers={**h, "Range": "bytes=0-4095"}, follow_redirects=True, timeout=8)
            if r2.text.lstrip().startswith("#EXTM3U"):
                l2 = [l for l in r2.text.splitlines() if l and not l.startswith("#")]
                if not l2: return "bad(empty child)"
                u2 = str(httpx.URL(str(r2.url)).join(l2[0]))
                r3 = await client.get(u2, headers={**h, "Range": "bytes=0-4095"}, follow_redirects=True, timeout=8)
                return "ok(segment)" if r3.status_code in (200, 206) and len(r3.content) > 500 else f"bad(seg {r3.status_code})"
            return "ok(segment)" if r2.status_code in (200, 206) and len(r2.content) > 500 else f"bad(seg {r2.status_code})"
        r = await client.get(s["url"], headers={**h, "Range": "bytes=0-4095"}, follow_redirects=True, timeout=8)
        ct = r.headers.get("content-type", "")
        return f"ok(file {ct})" if r.status_code in (200, 206) and ("video" in ct or "octet" in ct) else f"bad({r.status_code} {ct})"
    except Exception as e:
        return "err(" + type(e).__name__ + ")"

TESTS = [
    {"label": "The Man with the Bag", "kind": "movie", "tmdbId": 1137888, "title": "The Man with the Bag", "year": 2026},
]
async def main():
    man = json.load(open("dist/manifest.json"))
    ids = sys.argv[1:] or [p["id"] for p in man["plugins"]]
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path="/bin/chromium", args=["--no-sandbox"])
        pg = await b.new_page()
        pg.on("console", lambda m: DEBUG and print("   console:", m.text[:200]))
        await pg.expose_function("__mzNative", native)
        await pg.route("https://app.mozzai.local/**", lambda r: r.fulfill(status=200, content_type="text/html", body="<html><body></body></html>"))
        await pg.goto("https://app.mozzai.local/")
        t = time.time(); await pg.add_script_tag(content=open("dist/prelude.js").read())
        for p in man["plugins"]:
            await pg.add_script_tag(content=open("dist/" + p["file"]).read())
        print("runtime+plugins loaded in", int((time.time() - t) * 1000), "ms")
        for req in TESTS:
            print("\n==", req["label"])
            async def one(pid):
                t0 = time.time()
                r = await pg.evaluate("([id, req]) => MZ.run(id, req)", [pid, req])
                ms = int((time.time() - t0) * 1000)
                checks = await asyncio.gather(*[check(s) for s in r["streams"][:3]])
                return pid, ms, r, checks
            for pid, ms, r, checks in await asyncio.gather(*[one(i) for i in ids]):
                OUT.setdefault(pid, []).extend([dict(x, check=c) for x, c in zip(r["streams"][:3], checks)])
                print(f"  {pid:10} {ms:6}ms  n={len(r['streams'])}  {'ERR '+r['error'][:80] if not r['ok'] else ''}  {' | '.join(checks)}")
        await b.close()
asyncio.run(main())
json.dump(OUT, open('/tmp/bag.json','w'))
