"""Capture matched editor, sharing, ticket and cooking states. Run against a fresh authenticated Web Host."""
import argparse
import asyncio
import json
import os
import re
import sys
from pathlib import Path

from playwright.async_api import async_playwright

APP = Path(__file__).resolve().parents[1]
LAYOUT = APP / "evidence" / "layout"
CLOCK = "2026-11-30T18:45:00-08:00"


async def collect(args):
    sys.path.insert(0, str(Path(args.skill).resolve()))
    import layout_facts as standard

    shots = LAYOUT / ("shots-" + args.side)
    shots.mkdir(parents=True, exist_ok=True)
    results = {}
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(channel="chrome")
        context = await browser.new_context(viewport={"width": 1440, "height": 900},
                                            device_scale_factor=1, timezone_id="America/Los_Angeles",
                                            locale="en-US")
        await context.grant_permissions(["clipboard-read", "clipboard-write", "notifications"])
        page = await context.new_page()
        page.set_default_timeout(6000)
        ref = args.side == "reference"
        if ref:
            await page.clock.set_fixed_time(CLOCK)
            await page.goto("https://cooktime.org/", wait_until="domcontentloaded", timeout=30000)
        else:
            await page.goto(os.environ["SUPPERCLOCK_ACCESS"])
            await page.locator("[data-ready]").wait_for()
        def button(name):
            return page.get_by_role("button", name=name, exact=isinstance(name, str))
        def field(name):
            return page.get_by_label(name, exact=True)
        async def settle():
            await page.wait_for_timeout(350 if not ref else 100)
        async def fill(name, value, i=0):
            item = field(name).nth(i)
            await item.fill(value)
            await item.press("Tab")
            await settle()
        async def tab(name):
            await page.get_by_role("tab" if ref else "link", name=re.compile("^"+name)).first.click()
            await settle()
        async def shot(name):
            await page.evaluate("document.fonts.ready")
            await page.mouse.move(2, 2)
            await page.evaluate("scrollTo(0,0)")
            await settle()
            facts = await page.evaluate(standard.FACTS)
            facts["url"] = page.url.split("#")[0].split("?")[0]
            path = shots / standard.shot_name(name)
            await standard.shoot(page, str(path), facts)
            facts["shot"] = path.relative_to(LAYOUT).as_posix()
            if facts["scroll_h"] > 2400:
                await page.screenshot(path=str(shots / (name + "-full.jpg")), full_page=True,
                                      type="jpeg", quality=70)
            results[name] = facts
            print(standard.summary(name, facts), flush=True)

        # Clear the synthetic household save, then populate both libraries by hand.
        if not ref:
            await button("Load").first.click()
            await settle()
            await button(re.compile("^Delete ")).first.click()
            await settle()
        for i, count in [(2,4), (3,5), (1,4)]:
            await field("Load a sample meal").select_option(index=i)
            await settle()
            assert await field("Dish name").count() == count
        for chip in [re.compile(r"^in 45",re.I), re.compile(r"^in 1",re.I), re.compile(r"^in 2",re.I)]:
            await button(chip).click()
            await settle()
        await button("+ Add a dish").last.click()
        await settle()
        await fill("Dish name", "Toast", -1)
        for _ in range(2):
            await button(re.compile(r"^\+? ?Add step$")).last.click()
            await settle()
        await fill("Step name", "Warm slices", -1)
        await fill("Minutes", "8", -1)
        await field("Attention").last.select_option("passive")
        await settle()
        await field("Equipment").last.select_option("oven")
        await settle()
        await fill("Oven temperature °F", "375", -1)
        await button("Move step up").last.click()
        await settle()
        assert await field("Step name").nth(-2).input_value() == "Warm slices"
        await button("Move step down").nth(-2).click()
        await settle()
        assert await field("Minutes").last.input_value() == "8"
        assert await field("Oven temperature °F").last.input_value() == "375"
        await button("Remove step").last.click()
        await settle()
        await button("Remove Toast").click()
        await settle()
        await button("Remove Lemon butter").click()
        await settle()
        await fill("Meal name", "Salmon dinner")
        await fill("Everything ready at", "2026-11-30T19:00")
        for name, value in [("Cooks","2"),("Ovens","2"),("Cooks","1"),("Ovens","1"),("Burners","4")]:
            await fill(name, value)
        assert await field("Dish name").count() == 3
        await shot("plan")
        await button("Save to library").click()
        await button("Load").first.wait_for()
        await fill("Meal name", "Scratch")
        await button("Load").first.click()
        await settle()
        assert await field("Meal name").input_value() == "Salmon dinner"
        await shot("library")
        await button("Copy share link").click()
        await settle()
        url = await page.evaluate("navigator.clipboard.readText()")
        assert "#m=" in url and url.startswith(await page.evaluate("location.origin"))
        await page.goto("about:blank")
        await page.goto(url)
        await page.get_by_text(re.compile("Loaded a shared meal")).first.wait_for()
        await shot("shared")
        await button(re.compile("Dismiss|Got it|OK")).first.click()
        await fill("Everything ready at","2026-11-30T19:00")
        await tab("Plan the meal")
        await (button(re.compile("See the timeline")) if ref else page.get_by_role("link", name=re.compile("See the timeline"))).click()
        await button("Print").wait_for()
        assert "6:24 PM" in await page.locator("body").inner_text()
        await shot("timeline")
        await page.evaluate("window.print=()=>{window.printCalled=true}")
        await button("Print").click()
        assert await page.evaluate("window.printCalled")
        assert (await page.pdf()).startswith(b"%PDF")
        await tab("Cook")
        await page.get_by_role("checkbox").first.wait_for()
        await shot("cook")
        await page.get_by_role("checkbox").first.click()
        await settle()
        await shot("checked")
        for label in ["Notify me at each step","Notifications on","Keep screen on","Screen staying on"]:
            if label == "Keep screen on":
                await context.clear_permissions()
            await button(re.compile(label)).first.click()
            await settle()
        await tab("Plan the meal")
        await button("Delete Salmon dinner").first.click()
        await settle()
        assert await button("Load").count() == 0
        for _ in range(3):
            await button(re.compile("^Remove (?!step)")).first.click()
            await settle()
        assert await field("Dish name").count() == 0
        await shot("empty")
        await field("Load a sample meal").select_option(index=1)
        await settle()
        await fill("Burners","0")
        await tab("Timeline")
        await page.get_by_text("Heads up",exact=True).first.wait_for()
        await page.get_by_text(re.compile("then hold",re.I)).first.wait_for()
        await shot("holds")
        await fill("Everything ready at", "2026-11-30T18:40")
        await tab("Cook")
        await page.get_by_text(re.compile("Dinner is served")).first.wait_for()
        await shot("served")
        for name in ["Plan the meal", "Timeline", "Cook"]:
            await tab(name)
            await page.set_viewport_size({"width":390,"height":844})
            await settle()
            assert await page.evaluate("document.documentElement.scrollWidth<=390"), name
            await page.set_viewport_size({"width":1440,"height":900})
        print("Chrome", browser.version)
        await browser.close()
    (LAYOUT / (args.side + ".json")).write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
    if any("measurement_error" in item for item in results.values()):
        raise SystemExit(1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("side", choices=["reference", "candidate"])
    parser.add_argument("--skill", default=APP.parents[1] / "skills/env/skills/gui-layout-compare/scripts")
    asyncio.run(collect(parser.parse_args()))
