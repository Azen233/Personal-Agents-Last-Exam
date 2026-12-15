"""Recreate the public and private evidence views from a locally saved source archive."""
import argparse
import json
import random
from datetime import datetime, timezone
from pathlib import Path

from build_catalog import APP, RETRIEVED, SHA, build, write

EVIDENCE = APP / "evidence/data"
INDEX = "evidence/data/private-records.json"
CATALOG = "data/catalog.json"
PRIVATE = {
    "sessions": "Account-owned meal sessions are visible only in the household kitchen.",
    "observations": "The cook's step starts, pauses and finishes are private.",
    "servings": "Household serving times are private.",
    "corrections": "A cook's corrections belong to the private meal history.",
    "households": "Fictional households have separate kitchens and equipment."
}


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def prepare(raw, parsed):
    catalog, public, sources = build(raw)
    if len(catalog["photos"]) != len(catalog["recipes"]):
        raise ValueError("A licensed photo is required for each public recipe")
    private = load(APP / INDEX)
    pictures = load(raw / "selected-photos.json")
    write(EVIDENCE / "photographs.json", pictures)
    write(APP / CATALOG, catalog)
    labels = {}
    parsed.parent.mkdir(parents=True, exist_ok=True)
    with parsed.open("w", encoding="utf-8", newline="\n") as output:
        for kind, rows in catalog.items():
            for row in rows:
                rid = row["id"]
                meta = public[rid]
                sid = meta["source_id"]
                source = sources[sid]
                source_hash = SHA(raw / source["file"])
                labels[rid] = {k:v for k,v in meta.items() if k != "kind" and v is not None}
                labels[rid].update(collected_at=RETRIEVED, page_sha256=source_hash)
                fields = {k:row[k] for k in ("name", "category", "origin") if k in row}
                fields["url"] = source["uri"]
                if kind == "photos":
                    fields["creator"] = source["owner"]
                line = dict(kind=kind,source_id=sid,collected_at=RETRIEVED,page=source["file"],
                            date=row["sourceDate"],fields=fields)
                output.write(json.dumps(line, ensure_ascii=False) + "\n")
    for kind, reason in PRIVATE.items():
        for row in private[kind]:
            if row["id"] in labels:
                raise ValueError("Duplicate cross-kind ID: " + row["id"])
            labels[row["id"]] = {"label":"synthetic"}
    write(EVIDENCE / "labels.json", labels)

    dataset_file = APP / "contribution/dataset.json"
    dataset = load(dataset_file)
    private_source = next(s for s in dataset["sources"] if s["source_id"] == "household-simulation")
    descriptions = [private_source]
    source_files = []
    saved = {s["sourceId"]:s for s in load(EVIDENCE/"source-files.json")} if (EVIDENCE/"source-files.json").is_file() else {}
    for sid, src in sources.items():
        captured = datetime.fromtimestamp((raw/src["file"]).stat().st_mtime,timezone.utc).isoformat(timespec="seconds")
        prior = saved.get(sid, {})
        if prior.get("sha256")==SHA(raw/src["file"]):
            captured = prior.get("collectedAt",captured)
        photo = sid.startswith("image-")
        method = "Commons imageinfo and corresponding photograph downloaded over HTTPS; licence verified for the individual file." if photo else "Original publisher file downloaded over HTTPS; factual values normalized locally."
        descriptions.append(dict(source_id=sid,kind="collected",description=src["owner"]+" — "+("dish photograph" if photo else "public reference"),
                                 uri=src["uri"],license=src["license"],usage="permitted",generation=None,
                                 collection=dict(method=method,collected_at=captured)))
        source_files.append(dict(sourceId=sid,collectedAt=captured,**src,sha256=SHA(raw/src["file"]),bytes=(raw/src["file"]).stat().st_size))
    dataset["sources"] = descriptions
    dataset["record_source_ids"] = [s["source_id"] for s in descriptions]
    write(dataset_file, dataset)
    write(EVIDENCE / "source-files.json", source_files)
    base = dict(id_field="id",date_field="sourceDate",public=True,identifying_fields=["url"])
    kinds = [
        dict(kind="menus",path="menus",catalogue=True,**base),
        dict(kind="recipes",path="recipes",catalogue=True,filters=["origin"],distribution_fields=["origin"],text_fields=["steps.label"],text_policy="rewritten",picture_fields=["photo"],**base),
        dict(kind="facts",path="facts",distribution_fields=["category"],**base),
        dict(kind="photos",path="photos",id_field="id",date_field="sourceDate",public=True,picture_fields=["photo"],identifying_fields=["url","creator"]),
    ]
    for kind, reason in PRIVATE.items():
        kinds.append(dict(kind=kind,path=kind,public=False,id_field="id",date_field=None if kind=="households" else "at",reason=reason))
    report = dict(schema="pale.real-data.v1",app="supperclock",timezone="America/Los_Angeles",product="Convivium",
                  seed_files=[CATALOG,INDEX],labels="evidence/data/labels.json",kinds=kinds,
                  selection="All sample menus and dish occurrences exposed by the reference app. Two green-bean and two rice preparations remain separate. Five deliberately selected supplemental recipes cover grains, oven vegetables, eggs and potato mash. Each picture is a rights-cleared illustration of the dish or a documented serving suggestion. All completed private fixture sessions appear once.",
                  product_counts=[dict(kind="menus",query="All menus provided by the live sample selector",count=3,captured=RETRIEVED),
                                  dict(kind="recipes",query="Every dish occurrence across the three sample menus, excluding the five supplemental recipes",count=13,captured=RETRIEVED)],
                  clocks={CATALOG:"2026-11-30T18:45:00-08:00",INDEX:"2026-12-31T23:59:00-08:00"},
                  product_domains=["cooktime.org"],pictures=dict(licence="Public domain, CC0 or CC BY; see photographs.json for every file.",
                      policy="Offline, genuine photographs with per-file title, creator, licence link, source link, crop and digest. No photographs of personal household sessions."))
    write(EVIDENCE / "real-data.json", report)
    sampled = random.Random(int(SHA(EVIDENCE/"labels.json")[:12],16)).sample(sorted((meta["kind"],rid) for rid,meta in public.items()),3)
    return sampled


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--raw",type=Path,required=True)
    cli.add_argument("--parsed",type=Path,required=True)
    args = cli.parse_args()
    print("Checker-selected examples", prepare(args.raw, args.parsed))
