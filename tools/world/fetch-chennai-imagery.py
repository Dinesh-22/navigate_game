"""Cache redistributable Chennai imagery and its per-image provenance."""

import argparse
import concurrent.futures
import html
import json
from pathlib import Path
import re
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "data/raw/chennai/imagery"
BBOX = (80.10, 12.82, 80.36, 13.26)
UA = "ChennaiDriveOpenData/0.1 (offline Chennai reference imagery; urllib)"
COMMONS = "https://commons.wikimedia.org/w/api.php"
PANORAMAX = "https://api.panoramax.xyz/api"


def request(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=35)


def json_request(url, **params):
    if params:
        url += "?" + urllib.parse.urlencode(params)
    with request(url) as response:
        data = json.load(response)
    if "error" in data:
        raise RuntimeError(str(data["error"]))
    return data


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    pending = path.with_suffix(".part")
    pending.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    pending.replace(path)


def download_image(folder, item):
    path = folder / item["file"]
    if path.is_file():
        return True
    try:
        with request(item["download"]) as response:
            data = response.read(30 * 1024 * 1024 + 1)
            content_type = response.headers.get_content_type()
        if len(data) > 30 * 1024 * 1024 or not content_type.startswith("image/"):
            raise ValueError(f"Unexpected imagery payload: {content_type}, {len(data)} bytes")
        pending = path.with_suffix(".part")
        pending.write_bytes(data)
        pending.replace(path)
        return True
    except urllib.error.HTTPError as error:
        if error.code in (429, 503):
            raise
        print(f"Skipped {item['id']}: HTTP {error.code}", flush=True)
    except (OSError, ValueError) as error:
        print(f"Skipped {item['id']}: {error}", flush=True)
    return False


def panoramax(folder):
    endpoint = f"{PANORAMAX}/search"
    args = {"bbox": ",".join(map(str, BBOX)), "limit": 1000}
    features = []
    while endpoint:
        data = json_request(endpoint, **args)
        features.extend(data["features"])
        endpoint = next((link["href"] for link in data.get("links", []) if link["rel"] == "next"), None)
        if len(data["features"]) == 1000 and not endpoint:
            raise RuntimeError("Panoramax search hit its limit without a continuation URL.")
        args = {}
    collections = {
        ident: json_request(f"{PANORAMAX}/collections/{ident}")
        for ident in sorted({feature["collection"] for feature in features})
    }
    items = []
    for feature in features:
        properties = feature["properties"]
        license_name = properties.get("license")
        if license_name not in {"CC-BY-SA-4.0", "CC-BY-4.0", "CC0-1.0"}:
            continue
        asset = feature["assets"].get("sd")
        if not asset:
            continue
        ident = feature["id"]
        items.append({
            "id": ident,
            "file": f"photos/{ident}.jpg",
            "coordinates": feature["geometry"]["coordinates"],
            "collection": feature["collection"],
            "captured": properties.get("datetime"),
            "author": [p["name"] for p in collections[feature["collection"]].get("providers", [])],
            "heading": properties.get("view:azimuth"),
            "license": license_name,
            "licenseUrl": next(link["href"] for link in feature["links"] if link["rel"] == "license"),
            "source": next(link["href"] for link in feature["links"] if link["rel"] == "self"),
            "download": asset["href"],
            "original": feature["assets"].get("hd", {}).get("href"),
        })
    write_json(folder / "catalog.json", {"bbox": BBOX, "variant": "provider SD", "items": items})
    return items


def commons_query(**params):
    for attempt in range(2):
        try:
            result = json_request(COMMONS, action="query", format="json", formatversion=2, maxlag=5, **params)
        except urllib.error.HTTPError as error:
            if error.code not in (429, 503) or attempt:
                raise
            time.sleep(max(15, int(error.headers.get("Retry-After", "15"))))
        else:
            time.sleep(0.35)
            return result


def commons_geotags(folder):
    west, south, east, north = BBOX

    def search(left, bottom, right, top):
        params = {
            "list": "geosearch", "gsnamespace": 6, "gsprimary": "all", "gslimit": 500,
            "gsbbox": f"{top:.7f}|{left:.7f}|{bottom:.7f}|{right:.7f}",
        }
        rows = []
        continuation = {}
        while True:
            response = commons_query(**params, **continuation)
            page = response["query"]["geosearch"]
            rows.extend(page)
            continuation = response.get("continue")
            if not continuation:
                break
        if len(page) == 500:
            if max(right - left, top - bottom) < 0.00005:
                raise RuntimeError("Wikimedia geosearch remains capped in a dense cell.")
            middle_x, middle_y = (left + right) / 2, (bottom + top) / 2
            rows = []
            for x0, x1 in ((left, middle_x), (middle_x, right)):
                for y0, y1 in ((bottom, middle_y), (middle_y, top)):
                    rows.extend(search(x0, y0, x1, y1))
        return rows

    hits = {}
    for y in range(5):
        for x in range(3):
            cache = folder / "geosearch" / f"{x}-{y}.json"
            if not cache.exists():
                rows = search(west + (east - west) * x / 3, south + (north - south) * y / 5,
                              west + (east - west) * (x + 1) / 3, south + (north - south) * (y + 1) / 5)
                write_json(cache, rows)
            for row in json.loads(cache.read_text(encoding="utf-8")):
                hits[row["pageid"]] = row
    write_json(folder / "geotags.json", {
        "bbox": BBOX, "queryTiles": 15,
        "items": [{
            "pageId": ident, "title": hits[ident]["title"],
            "coordinates": [hits[ident]["lon"], hits[ident]["lat"]],
            "source": f"https://commons.wikimedia.org/?curid={ident}",
        } for ident in sorted(hits)],
    })
    return hits


def clean_html(value):
    return html.unescape(re.sub(r"<[^>]+>", "", value)).strip()


def commons(folder):
    hits = commons_geotags(folder)
    print(f"Wikimedia Commons geotagged files: {len(hits)}", flush=True)
    page_ids = sorted(hits)
    items = []
    for offset in range(0, len(page_ids), 30):
        batch = page_ids[offset:offset + 30]
        cached = folder / "imageinfo" / f"{batch[0]}-{batch[-1]}.json"
        if not cached.exists():
            pages = commons_query(
                pageids="|".join(map(str, batch)),
                prop="imageinfo", iiprop="url|mime|extmetadata|size", iiurlwidth=960,
                iiextmetadatafilter="LicenseShortName|LicenseUrl|Artist|Credit|Attribution",
            )["query"]["pages"]
            write_json(cached, pages)
        else:
            pages = json.loads(cached.read_text(encoding="utf-8"))
        for page in pages:
            ident = page["pageid"]
            if not page.get("imageinfo"):
                continue
            info = page["imageinfo"][0]
            extension = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}.get(info["mime"])
            metadata = info.get("extmetadata", {})
            license_name = metadata.get("LicenseShortName", {}).get("value", "")
            allowed = re.fullmatch(r"CC BY(?:-SA)? [0-9.]+(?: [\w .()'-]+)?", license_name)
            if not extension or not (allowed or license_name in {"CC0", "CC0 1.0", "Public domain"}):
                continue
            items.append({
                "id": ident,
                "title": page["title"],
                "file": f"photos/{ident}.{extension}",
                "coordinates": [hits[ident]["lon"], hits[ident]["lat"]],
                "license": license_name,
                "licenseUrl": metadata.get("LicenseUrl", {}).get("value"),
                "author": clean_html(metadata.get("Artist", {}).get("value", "")),
                "credit": clean_html(metadata.get("Credit", {}).get("value", "")),
                "attribution": clean_html(metadata.get("Attribution", {}).get("value", "")),
                "source": info["descriptionurl"],
                "download": info.get("thumburl", info["url"]),
                "original": info["url"],
                "bytes": info["size"],
            })
    write_json(folder / "catalog.json", {
        "bbox": BBOX, "geotaggedFiles": len(hits), "variant": "up to 960 px provider preview", "items": items,
    })
    return items


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", choices=("panoramax", "commons"))
    parser.add_argument("--catalog-only", action="store_true")
    args = parser.parse_args()
    folder = CACHE / args.source
    (folder / "photos").mkdir(parents=True, exist_ok=True)
    catalog = folder / "catalog.json"
    index = panoramax if args.source == "panoramax" else commons
    items = json.loads(catalog.read_text(encoding="utf-8"))["items"] if catalog.exists() else index(folder)
    print(f"{args.source}: {len(items)} indexed images", flush=True)
    if args.catalog_only:
        return
    if args.source == "panoramax":
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
            sum(pool.map(lambda item: download_image(folder, item), items))
    else:
        for item in items:
            if (folder / item["file"]).is_file():
                continue
            try:
                if download_image(folder, item):
                    time.sleep(0.4)
            except urllib.error.HTTPError as error:
                print(f"Wikimedia returned HTTP {error.code}; stopping this run.", flush=True)
                break
    count = sum((folder / item["file"]).is_file() for item in items)
    print(f"{args.source}: {count}/{len(items)} stored images", flush=True)
    if count < len(items):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
