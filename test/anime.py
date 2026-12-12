import asyncio, json, sys, time
sys.path.insert(0, 'test')
from run import native, check
from playwright.async_api import async_playwright
async def main():
    man = json.load(open("dist/manifest.json"))
    ids = sys.argv[1:] or [p["id"] for p in man["plugins"] if "anime" in p["kinds"]]
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path="/bin/chromium", args=["--no-sandbox"])
        pg = await b.new_page()
        await pg.expose_function("__mzNative", native)
        await pg.route("https://app.mozzai.local/**", lambda r: r.fulfill(status=200, content_type="text/html", body="<html><body></body></html>"))
        await pg.goto("https://app.mozzai.local/")
        await pg.add_script_tag(content=open("dist/prelude.js").read())
        for p in man["plugins"]:
            if p["id"] in ids: await pg.add_script_tag(content=open("dist/" + p["file"]).read())
        for pid in ids:
            t=time.time()
            r = await pg.evaluate("([id]) => MZ.call(id, 'episodes', [154587])", [pid])
            if not r["ok"]: print(pid, "episodes ERR", r["error"]); continue
            v=r["value"]; print(pid, "episodes", len(v["sub"]), "sub", len(v["dub"]), "dub", int((time.time()-t)*1000),"ms")
            for lst in ("sub","dub"):
                if not v[lst]: continue
                t=time.time()
                w = await pg.evaluate("([id, p]) => MZ.call(id, 'watch', [p])", [pid, v[lst][0]["id"]])
                if not w["ok"]: print("  ",lst,"watch ERR", w["error"]); continue
                st=w["value"]; checks = await asyncio.gather(*[check(s) for s in st[:3]])
                print("  ",lst, len(st), "streams", int((time.time()-t)*1000),"ms", [ (s["type"], c) for s,c in zip(st,checks)])
        await b.close()
asyncio.run(main())
