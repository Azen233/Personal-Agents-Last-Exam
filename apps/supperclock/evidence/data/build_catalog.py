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
FDA = "https://www.fda.gov/food/buy-store-serve-safe-food/safe-food-handling"
MENUS = [
    ("salmon-dinner", "Weeknight salmon dinner", ["salmon", "rice", "green-beans", "lemon-butter"]),
    ("roast-chicken-dinner", "Sunday roast chicken", ["chicken", "roast-potatoes", "roast-green-beans", "gravy"]),
    ("taco-night", "Taco night", ["beef-filling", "taco-rice", "pico-de-gallo", "tortillas", "toppings"]),
]
LABELS = {
    "salmon": ["Heat the empty oven", "Prepare the fish", "Bake the fillets", "Let the fish stand"],
    "rice": ["Wash the grains", "Cook under a lid", "Leave covered off the burner", "Separate the grains"],
    "green-beans": ["Remove the stem ends", "Pan-cook the beans with garlic"],
    "lemon-butter": ["Whisk butter into the lemon sauce"],
    "chicken": ["Warm the oven", "Prepare the whole bird", "Cook the bird in the oven", "Cover loosely and rest", "Portion the bird"],
    "roast-potatoes": ["Skin and cut the potatoes", "Boil briefly", "Drain and shake the pieces", "Brown the pieces in the oven"],
    "roast-green-beans": ["Remove the tips", "Briefly boil the beans", "Toss the beans in hot butter"],
    "gravy": ["Whisk the pan juices into gravy"],
    "beef-filling": ["Prepare the aromatics", "Sear the ground meat", "Cook gently with the seasoning"],
    "taco-rice": ["Stir the grains in hot oil", "Cook the rice at low heat", "Leave the lid in place off heat"],
    "pico-de-gallo": ["Chop the vegetables and combine"],
    "tortillas": ["Heat the flatbreads on a griddle"],
    "toppings": ["Prepare the lettuce and cheese"],
}
# Labels and scheduling allocations below are authored. Source-specific timing and
# equipment observations are kept separately from modelled stage allocations.
EXTRAS = {
    "quinoa": ("Stovetop Quinoa", "https://foodhero.org/recipes/stovetop-quinoa", "2021-11-03",
              [("Rinse and measure the grain",5,True,None),("Heat the cooking water",5,False,"burner-a"),
               ("Simmer under a lid",12,False,"burner-a"),("Let the grain absorb the liquid",8,False,None)],
              [("prep",5,5),("cook",25,25),("simmer",12,12),("rest",5,10)]),
    "roasted-carrots": ("Roasted Parsnips and Carrots","https://foodhero.org/recipes/roasted-parsnips-and-carrots","2020-02-26",
              [("Slice and season the roots",5,True,None),("Roast the first side",14,False,"oven"),
               ("Turn the vegetables",1,True,"oven"),("Finish roasting",15,False,"oven")],
              [("prep",5,5),("cook",30,30),("roast",20,30)]),
    "couscous": ("Couscous Salad","https://foodhero.org/recipes/couscous-salad","2020-02-26",
              [("Chop the vegetables and measure the grain",11,True,None),("Bring water to a boil",3,False,"burner-a"),
               ("Cover the grain and let it hydrate",10,False,None),("Fold in dressing and vegetables",4,True,None)],
              [("prep",15,15),("rest",10,10)]),
    "scrambled-eggs": ("Scrambled Eggs","https://iowaegg.org/recipe/scrambled-eggs/","2023-06-15",
              [("Combine eggs and liquid",2,True,None),("Warm the skillet",1,True,"burner-a"),
               ("Gently fold the eggs as they set",4,True,"burner-a")], [("cook",5,5)]),
    "mashed-potatoes": ("Mashed Potatoes","https://foodhero.org/recipes/mashed-potatoes","2020-10-29",
              [("Cut the peeled or scrubbed potatoes",5,True,None),("Bring potatoes and water to a boil",3,False,"burner-a"),
               ("Simmer until soft",15,False,"burner-a"),("Drain and mash",2,True,None)],
              [("prep",5,5),("cook",20,20),("simmer",15,15)]),
}
NUTRITION = {
    "quinoa": ("StovetopQuinoaNF20_0.png", "3/4 cup",161,160,6),
    "roasted-carrots": ("RoastedParsnipsandCarrotsNF20.png","1/2 cup",116,90,1),
    "couscous": ("CouscousSaladNF20.png","1 cup",120,230,5),
    "mashed-potatoes": ("MashedPotatoesNF20.png","1/2 cup",125,90,3),
}
SHA = lambda file: hashlib.sha256(file.read_bytes()).hexdigest()

def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")

def build(raw):
    catalog = {key: [] for key in ("menus","recipes","facts","photos","sessions","observations","servings","corrections","households")}
    public, sources = {}, {}
    def source(sid, file, url, license, owner):
        sources[sid] = dict(file=file,uri=url,license=license,owner=owner)
        return sid
    def add(kind, row, sid, label, changed=None, reason=None):
        row["sourceId"] = sid
        catalog[kind].append(row)
        public[row["id"]] = dict(kind=kind,label=label,source_id=sid,fields=changed,reason=reason)
        return row
    src = source("meal-samples","samples.ts",SAMPLES,"AGPL-3.0-only source; factual extraction","Convivium contributors")
    samples = (raw/"samples.ts").read_text(encoding="utf-8")
    named = list(re.finditer(r"name: '([^']+)'",samples))
    blocks = {m.group(1):m for m in named if m.group(1) in {v[1] for v in MENUS}}
    assert len(blocks)==len(MENUS)
    def recipe(rid,title,origin,published):
        return dict(id=rid,name=title,revision="1",photo="/photos/"+rid+".webp",holdingMinutes=5,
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
            assert len(source_steps)==len(LABELS[rid]), (rid,source_steps)
            obj=recipe(rid,dish.group(1),"sample",EDITION)
            for j,((_,minutes,attention,tool,temp),caption) in enumerate(zip(source_steps,LABELS[rid]),1):
                resource=tool or None
                if tool=="stove":
                    resource="burner-b" if rid in ("green-beans","roast-green-beans","lemon-butter","gravy") else "burner-a"
                s=step(rid,j,caption,int(minutes),attention=="active",resource)
                s["sourceEquipment"]=tool or "none"
                f=dict(id="timing-"+s["id"],category="published step",recipeId=rid,stepIndex=j,
                       minutes=int(minutes),attention=attention,equipment=tool or "none",sourceDate=EDITION)
                if temp: f["ovenF"]=s["ovenF"]=int(temp)
                obj["steps"].append(s)
                obj["factIds"].append(add("facts",f,src,"real")["id"])
            add("recipes",obj,src,"mixed",["steps.label","steps.equipment","holdingMinutes"],
                "Directions are rewritten; a published stove maps to one local burner and holding time is a simulation preference.")
    for rid,(title,url,date,steps,facts) in EXTRAS.items():
        owner="Iowa Egg Council" if rid=="scrambled-eggs" else "Oregon State University Food Hero"
        sid=source("recipe-"+rid,rid+".html",url,"Publisher materials retained locally; factual extraction",owner)
        assert date in (raw/(rid+".html")).read_text(encoding="utf-8"), rid
        obj=recipe(rid,title,"extension" if rid!="scrambled-eggs" else "egg-council",date)
        obj["steps"]=[step(rid,i,*values) for i,values in enumerate(steps,1)]
        for stage,low,high in facts:
            row=dict(id="timing-"+rid+"-"+stage,category="published range",recipeId=rid,stage=stage,
                     minMinutes=low,maxMinutes=high,sourceDate=date)
            obj["factIds"].append(add("facts",row,sid,"real")["id"])
        if rid=="roasted-carrots":
            for s in obj["steps"][1:]: s["ovenF"]=400
        add("recipes",obj,sid,"mixed",["steps","holdingMinutes"],
            "Published preparation and cook times ground the record. Directions, attention, local resources and subdivisions into whole-minute scheduled stages are authored.")
    for rid,(file,portion,grams,kcal,protein) in NUTRITION.items():
        sid=source("label-"+rid,rid+"-nutrition.png","https://foodhero.org/sites/foodhero-prod/files/labels/"+file,
                   "Published nutrition values only; source label retained locally","Oregon State University Food Hero")
        # The label itself does not display a publication date. Record the observation date.
        row=add("facts",dict(id="nutrition-"+rid,recipeId=rid,category="nutrition",serving=portion,
            servingGrams=grams,energyKcal=kcal,proteinGrams=protein,sourceDate=RETRIEVED,
            dateBasis="observation; source label is undated"),sid,"real")
        next(r for r in catalog["recipes"] if r["id"]==rid)["factIds"].append(row["id"])
    sid=source("fda-temperatures","fda.html",FDA,"US government factual table","US Food and Drug Administration")
    for rid,food,value in [("salmon","fin fish",145),("chicken","poultry",165),("beef-filling","ground meat",160)]:
        row=add("facts",dict(id="reference-"+rid,recipeId=rid,category="safety reference",food=food,
                 minInternalF=value,sourceDate="2024-03-05"),sid,"real")
        next(r for r in catalog["recipes"] if r["id"]==rid)["factIds"].append(row["id"])
    if (raw/"selected-photos.json").exists():
        for p in json.loads((raw/"selected-photos.json").read_text(encoding="utf-8")):
            rid=p["id"]; sid=source("image-"+rid,p["filename"],p["source"],p["license"],p["creator"])
            file=APP/"web/public/photos"/(rid+".webp")
            add("photos",dict(id="photo-"+rid,recipeId=rid,photo="/photos/"+rid+".webp",
                sourceDate=p["published"],dateBasis="Commons file timestamp",bytes=file.stat().st_size),sid,"real")
    return catalog,public,sources

if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--raw",type=Path,required=True)
    args=ap.parse_args()
    catalog,_,_=build(args.raw)
    write(APP/"data/catalog.json",catalog)
