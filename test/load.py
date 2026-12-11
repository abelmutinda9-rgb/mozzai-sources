import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path="/bin/chromium", args=["--no-sandbox"])
        pg = await b.new_page(); errs=[]
        pg.on("pageerror", lambda e: errs.append(str(e)[:300]))
        await pg.goto("about:blank")
        await pg.add_script_tag(content=open("dist/prelude.js").read())
        for f in ["moviebox","vidrock","xpass"]:
            try: await pg.add_script_tag(content=open(f"dist/plugins/{f}.js").read())
            except Exception as e: print(f, "ERR", str(e)[:300])
        print(errs)
        await b.close()
asyncio.run(main())
