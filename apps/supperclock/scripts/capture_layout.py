"""Capture the three agreed business states. Run against a fresh authenticated Web Host."""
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
PAIRS = ("plan", "timeline", "cook")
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
        page = await context.new_page()
        if args.side == "reference":
            await page.clock.set_fixed_time(CLOCK)
            await page.goto("https://cooktime.org/", wait_until="networkidle")
            await page.get_by_role("button", name="Remove Lemon butter").click()
            await page.get_by_label("Meal name").fill("Salmon dinner")
            await page.get_by_label("Everything ready at").fill("2026-11-30T19:00")
            await page.get_by_label("Everything ready at").press("Tab")
            assert await page.get_by_label("Dish name", exact=True).count() == 3
        else:
            access = os.environ["SUPPERCLOCK_ACCESS"]
            await page.goto(access)
            await page.locator("[data-ready]").wait_for()
            origin = await page.evaluate("location.origin")
        for name in PAIRS:
            try:
                if args.side == "reference":
                    label = {"plan": "Plan the meal", "timeline": "Timeline", "cook": re.compile("^Cook")}[name]
                    await page.get_by_role("tab", name=label).click()
                    if name == "cook":
                        assert await page.get_by_role("heading", name="Now").is_visible()
                else:
                    await page.goto(origin + "/" + name + "/dinner-salmon")
                    await page.locator('[data-view="' + name + '"][data-ready]').wait_for()
                await page.evaluate("document.fonts.ready")
                await page.wait_for_timeout(1000)
                facts = await page.evaluate(standard.FACTS)
                shot = shots / standard.shot_name(name)
                await standard.shoot(page, str(shot), facts)
                facts["shot"] = shot.relative_to(LAYOUT).as_posix()
                if facts["scroll_h"] > 2400:
                    await page.screenshot(path=str(shots / (name + "-full.jpg")), full_page=True,
                                          type="jpeg", quality=70)
                results[name] = facts
                print(standard.summary(name, facts), flush=True)
            except Exception as exc:
                results[name] = {"facts_version": 9, "url": page.url.split("#")[0],
                                 "measurement_error": str(exc).split("Call log:")[0][:200]}
                print(name, "failed", type(exc).__name__, flush=True)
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
