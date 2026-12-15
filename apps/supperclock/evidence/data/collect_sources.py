"""Fetch publisher sources locally and verify the licensed photo derivatives with Pillow."""
import argparse
import io
import json
import urllib.parse
import urllib.request
from pathlib import Path
from build_catalog import APP, SHA, write

EVIDENCE=APP/"evidence/data"
USER_AGENT="SupperClock/1.0 (https://github.com/Azen233/Personal-Agents-Last-Exam)"


def fetch(url):
    req=urllib.request.Request(url,headers={"User-Agent":USER_AGENT})
    with urllib.request.urlopen(req,timeout=35) as response:
        return response.read()


def collect(raw):
    raw.mkdir(parents=True,exist_ok=True)
    photos=json.loads((EVIDENCE/"photographs.json").read_text(encoding="utf-8"))
    by_id={p["id"]:p for p in photos}
    for source in json.loads((EVIDENCE/"source-files.json").read_text(encoding="utf-8")):
        target=raw/source["file"]
        sid=source["sourceId"]
        if not target.exists() and sid.startswith("image-"):
            p=by_id[sid[6:]]
            query=urllib.parse.urlencode(dict(action="query",format="json",titles="File:"+p["title"],prop="imageinfo",
                iiprop="url|size|sha1|extmetadata",iiurlwidth=500))
            reply=json.loads(fetch("https://commons.wikimedia.org/w/api.php?"+query))
            page=next(iter(reply["query"]["pages"].values()))
            assert page["imageinfo"][0]["sha1"]==p["sourceSha1"],sid+" source image changed"
            write(target,page)
        elif not target.exists():
            target.write_bytes(fetch(source["uri"]))
        if SHA(target)!=source["sha256"]:
            print("Snapshot differs from the reviewed local archive:",target.name)
    for p in photos:
        target=raw/p["rawFile"]
        if not target.exists():
            target.write_bytes(fetch(p["thumbnailUrl"]))
        if SHA(target)!=p["rawSha256"]:
            raise ValueError("Image bytes differ for "+p["id"]+"; review upstream before refreshing evidence")
    write(raw/"selected-photos.json",photos)


def verify_photos(raw):
    from PIL import Image,ImageOps
    photos=json.loads((EVIDENCE/"photographs.json").read_text(encoding="utf-8"))
    for p in photos:
        file=raw/p["rawFile"]
        if SHA(file)!=p["rawSha256"]:
            raise ValueError("Input image changed: "+p["id"])
        im=ImageOps.exif_transpose(Image.open(file)).convert("RGB")
        crop=p.get("crop")
        if crop:
            im=im.crop(tuple(round(v*(im.width if i%2==0 else im.height)) for i,v in enumerate(crop)))
        im.thumbnail((600,600))
        buf=io.BytesIO()
        im.save(buf,format="WEBP",quality=80,method=6)
        shipped=APP/"web/public/photos"/(p["id"]+".webp")
        if buf.getvalue()!=shipped.read_bytes() or SHA(shipped)!=p["sha256"]:
            raise ValueError("Derivative mismatch for "+p["id"]+"; compare Pillow/libwebp versions")
    print(f"{len(photos)} original downloads and shipped WebP files match the manifest and transformations.")


if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--raw",type=Path,required=True)
    cli.add_argument("--download",action="store_true",help="Fetch any missing inputs over HTTPS")
    args=cli.parse_args()
    if args.download:
        collect(args.raw)
    verify_photos(args.raw)
