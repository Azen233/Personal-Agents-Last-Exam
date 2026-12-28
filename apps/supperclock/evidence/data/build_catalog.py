"""Build SupperClock's factual catalogue from locally saved publisher materials."""
import argparse
import hashlib
import json
import re
from pathlib import Path

APP = Path(__file__).resolve().parents[2]
RETRIEVED = "2026-12-14"
EDITION = "2026-11-24"
SAMPLES = "https://raw.githubusercontent.com/bell-kevin/convivium/f0f0b1ed15a9ecf4b0572ecd68277a955bf7736d/src/lib/samples.ts"
MENUS = [
    ("salmon-dinner", "Weeknight salmon dinner", ["salmon", "rice", "green-beans", "lemon-butter"]),
    ("roast-chicken-dinner", "Sunday roast chicken", ["chicken", "roast-potatoes", "roast-green-beans", "gravy"]),
    ("taco-night", "Taco night", ["beef-filling", "taco-rice", "pico-de-gallo", "tortillas", "toppings"]),
]
SHA = lambda file: hashlib.sha256(file.read_bytes()).hexdigest()

def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")

def build(raw):
    catalog = {key: [] for key in ("menus","recipes","facts","sessions","observations","servings","corrections","households")}
    public, sources = {}, {}
    def source(sid, file, url, license, owner):
        sources[sid] = dict(file=file,uri=url,license=license,owner=owner)
        return sid
    def add(kind, row, sid, label, changed=None, reason=None):
        row["sourceId"] = sid
        catalog[kind].append(row)
        public[row["id"]] = dict(kind=kind,label=label,source_id=sid,fields=changed,reason=reason)
        return row
    src = source("meal-samples","samples.ts",SAMPLES,"AGPL-3.0-only","Convivium contributors")
    samples = (raw/"samples.ts").read_text(encoding="utf-8")
    named = list(re.finditer(r"name: '([^']+)'",samples))
    blocks = {m.group(1):m for m in named if m.group(1) in {v[1] for v in MENUS}}
    assert len(blocks)==len(MENUS)
    def recipe(rid,title,origin,published):
        return dict(id=rid,name=title,revision="1",holdingMinutes=5,
                    origin=origin,sourceDate=published,steps=[],factIds=[])
    def step(r,j,label,mins,hands,resource):
        return dict(id=r+"-"+str(j),label=label,minutes=mins,attended=hands,equipment=[resource] if resource else [],
                    after=[r+"-"+str(j-1)] if j>1 else [])
    for mid,mname,ids in MENUS:
        m=blocks[mname]; pos=named.index(m)
        add("menus",dict(id=mid,name=mname,recipeIds=ids,sourceDate=EDITION),src,"real")
        for k,rid in enumerate(ids,1):
            dish=named[pos+k]; stop=named[pos+k+1].start() if pos+k+1<len(named) else len(samples)
            source_steps=re.findall(r"s\('([^']*)',\s*(\d+),\s*'(active|passive)'(?:,\s*'(oven|stove)'(?:,\s*(\d+))?)?\)",samples[dish.end():stop])
            assert source_steps, rid
            obj=recipe(rid,dish.group(1),"sample",EDITION)
            for j,(caption,minutes,attention,tool,temp) in enumerate(source_steps,1):
                resource=tool or None
                if tool=="stove":
                    resource="burner-b" if rid in ("green-beans","roast-green-beans","lemon-butter","gravy") else "burner-a"
                s=step(rid,j,caption,int(minutes),attention=="active",resource)
                s["sourceEquipment"]=tool or "none"
                f=dict(id="timing-"+s["id"],category="published step",name=caption,recipeId=rid,stepIndex=j,
                       minutes=int(minutes),attention=attention,equipment=tool or "none",sourceDate=EDITION)
                if temp: f["ovenF"]=s["ovenF"]=int(temp)
                obj["steps"].append(s)
                obj["factIds"].append(add("facts",f,src,"real")["id"])
            add("recipes",obj,src,"mixed",["steps.equipment","holdingMinutes"],
                "Published names, times and equipment retained. Local burner assignment and holding preference are simulation fields.")
    assert len(catalog["facts"]) == 33
    return catalog, public, sources


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw", type=Path, required=True)
    write(APP / "data/catalog.json", build(parser.parse_args().raw)[0])
