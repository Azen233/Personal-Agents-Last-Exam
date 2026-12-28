"""Render the three records drawn by the upstream checker next to the saved source."""
import argparse
import json
import random
import re
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from build_catalog import APP, SHA, build

DIR = APP / "evidence/data"
RECIPE_INDICES = {"salmon":0,"rice":1,"green-beans":2,"lemon-butter":3,"chicken":4,"roast-potatoes":5,
                  "roast-green-beans":6,"gravy":7,"beef-filling":8,"taco-rice":9,"pico-de-gallo":10,"tortillas":11,"toppings":12}


def font(size, mono=False):
    options = ["consola.ttf","DejaVuSansMono.ttf", "LiberationMono-Regular.ttf"] if mono else ["arial.ttf","DejaVuSans.ttf","LiberationSans-Regular.ttf"]
    for face in options:
        try:
            return ImageFont.truetype(face,size)
        except OSError:
            pass
    return ImageFont.load_default(size=size)


def lineblock(d, x, y, lines, size=17, width=60):
    for line in lines:
        wraps=textwrap.wrap(line,width,replace_whitespace=False,drop_whitespace=False) or [""]
        for part in wraps:
            d.text((x,y),part,font=font(size,True),fill="#26362e")
            y+=size+8
    return y


def render(raw):
    catalog,public,sources = build(raw)
    seed = int(SHA(DIR/"labels.json")[:12],16)
    picks = random.Random(seed).sample(sorted((meta["kind"],rid) for rid,meta in public.items()),3)
    lines=(raw/"samples.ts").read_text(encoding="utf-8").splitlines()
    stamps=[idx for idx,line in enumerate(lines) if line.startswith("          name: '")]
    assert len(stamps)==len(RECIPE_INDICES)
    (DIR/"examples").mkdir(exist_ok=True)
    for kind,rid in picks:
        row=next(r for r in catalog[kind] if r["id"]==rid)
        sid=row["sourceId"]
        src=sources[sid]
        if sid!="meal-samples":
            raise ValueError("Source has changed. Inspect and crop the corresponding saved page for "+rid)
        actual=rid if kind=="recipes" else (row["recipeIds"][0] if kind=="menus" else row["recipeId"])
        start=stamps[RECIPE_INDICES[actual]]
        end=next(i for i in range(start+1,len(lines)) if lines[i].strip()=="},")
        excerpt=lines[start:end]
        if kind=="menus":
            start-=4
            excerpt=[line.strip() for line in lines[start:] if "name:" in line][:1+len(row["recipeIds"])]
        screen=Image.new("RGB",(1380,750),"#f3f2ec")
        d=ImageDraw.Draw(screen)
        d.text((30,25),"SupperClock  /  source comparison",font=font(34),fill="#19382e")
        d.text((32,76),f"{kind}  /  {rid}",font=font(20,True),fill="#43554c")
        for x in (30,706):
            d.rounded_rectangle((x,130,x+644,650),radius=15,fill="#ffffff",outline="#cdd7cd",width=2)
        d.text((51,154),"Saved original source",font=font(25),fill="#19382e")
        d.text((51,198),f"samples.ts, lines {start+1}–{end}",font=font(17,True),fill="#58665e")
        lineblock(d,51,258,[s.lstrip() for s in excerpt],17,55)
        d.text((727,154),"Shipped record",font=font(25),fill="#19382e")
        d.text((727,198),"data/catalog.json",font=font(17,True),fill="#58665e")
        displayed=row
        lines_out=[]
        for k,v in displayed.items():
            if k=="steps":
                lines_out.append("steps:")
                for step in v:
                    lines_out.extend(["  "+json.dumps(step,ensure_ascii=False)])
            else:
                lines_out.append(k+": "+json.dumps(v,ensure_ascii=False))
        lineblock(d,727,238,lines_out,15,63)
        d.text((32,678),"Source: Convivium contributors, AGPL-3.0-only. Edition f0f0b1e, retrieved 2026-12-14.",font=font(16),fill="#425249")
        d.text((32,707),"Excerpt rendered from the locally saved TypeScript file. Indentation and wrapping adjusted for legibility.",font=font(15),fill="#425249")
        screen.save(DIR/"examples"/(rid+".png"),optimize=True)
    return picks


if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--raw",required=True,type=Path)
    print(render(cli.parse_args().raw))
