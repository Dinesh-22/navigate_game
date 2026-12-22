"""Build the searchable place and street indexes from the local OSM extract. No downloads.

places.json.gz   [[name, tamil, category, rank, x, z], ...]  rank 0 is the most prominent
streets.json.gz  [names, [[class, name index or -1, x, z, dx, dz, ...], ...]]  metres, delta encoded
"""
import gzip
import json
import math
from pathlib import Path
import subprocess
import tempfile

from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[2]
WORLD = ROOT / "public/world/generated"
SOURCE = ROOT / "data/raw/chennai/osm/chennai-buffer.osm.pbf"
PROJECT = Transformer.from_crs(4326, 32644, always_xy=True)
CLASSES = ["motorway", "trunk", "primary", "secondary", "tertiary", "residential", "living_street", "unclassified", "service"]
AREA, SIGHT, WORSHIP, TRANSIT, HEALTH, STUDY, FOOD, SHOP, STAY, PARK, CIVIC, WORK, BUILDING = range(13)
RANKS = {"city": 0, "town": 0, "suburb": 1, "village": 2, "quarter": 2, "neighbourhood": 3, "locality": 3, "hamlet": 3}


def classify(p):
    """Category and rank, or None for features that are not destinations."""
    get = p.get
    if get("place") in RANKS:
        return AREA, RANKS[get("place")]
    if get("aeroway") in ("aerodrome", "terminal"):
        return TRANSIT, 0
    if get("railway") in ("station", "halt") or get("amenity") == "bus_station":
        return TRANSIT, 1 if get("railway") == "station" else 2
    if get("natural") == "beach" or get("man_made") == "lighthouse":
        return SIGHT, 0
    if get("tourism") in ("attraction", "museum", "zoo", "theme_park", "viewpoint", "gallery", "aquarium") or get("historic"):
        return SIGHT, 1
    if get("leisure") == "stadium" or get("shop") == "mall":
        return (SIGHT if get("leisure") else SHOP), 1
    amenity = get("amenity")
    known = 1 if get("wikidata") or get("wikipedia") else 0
    if amenity == "place_of_worship" or get("building") in ("temple", "church", "mosque"):
        return WORSHIP, 3 - known
    if amenity in ("hospital", "clinic", "doctors", "dentist", "pharmacy", "blood_bank") or get("healthcare"):
        return HEALTH, (3 if amenity == "hospital" else 5) - known
    if amenity in ("school", "college", "university", "library", "kindergarten", "music_school"):
        return STUDY, {"university": 2, "college": 3}.get(amenity, 4) - known
    if amenity in ("restaurant", "cafe", "fast_food", "bar", "pub", "ice_cream", "food_court"):
        return FOOD, 5
    if amenity in ("cinema", "theatre", "arts_centre", "events_venue"):
        return SIGHT, 3
    if amenity in ("parking", "atm", "toilets", "bench", "drinking_water"):
        return None
    if get("shop") or amenity == "marketplace":
        return SHOP, 3 if amenity == "marketplace" else 5
    if get("tourism") in ("hotel", "hostel", "guest_house", "apartment", "motel"):
        return STAY, 4
    if get("leisure") in ("park", "garden", "nature_reserve", "sports_centre", "pitch", "playground", "swimming_pool", "golf_course"):
        return PARK, 3 if get("leisure") in ("park", "nature_reserve", "golf_course") else 5
    if get("natural") in ("water", "wetland", "wood", "bay"):
        return PARK, 3
    if amenity:
        return CIVIC, 4
    if get("office"):
        return (CIVIC if get("office") == "government" else WORK), 4
    if get("building") and get("building") != "no":
        return BUILDING, 5
    return None


def outline(geometry):
    kind, c = geometry["type"], geometry["coordinates"]
    return [c] if kind == "Point" else c if kind == "LineString" else c[0] if kind == "Polygon" else c[0][0] if kind == "MultiPolygon" else None


def main():
    manifest = json.loads((WORLD / "manifest.json").read_text())
    size, tiles, (ox, oz) = manifest["tileSize"], set(manifest["tiles"]), manifest["origin"]

    def local(point):
        x, y = PROJECT.transform(*point[:2])
        return round(x - ox), round(oz - y)

    osmium = ROOT / ".cache/osmium/install/usr/bin/osmium"
    exe = osmium if osmium.exists() else "osmium"
    places, seen, names, ways = [], {}, {}, []
    with tempfile.TemporaryDirectory() as directory:
        clip = Path(directory) / "named.osm.pbf"
        subprocess.run([exe, "tags-filter", SOURCE, "nwr/name", "w/highway=" + ",".join(CLASSES), "-o", clip], check=True)
        with subprocess.Popen([exe, "export", clip, "-f", "geojsonseq"], stdout=subprocess.PIPE) as process:
            for line in process.stdout:
                feature = json.loads(line.lstrip(b"\x1e"))
                p, ring = feature["properties"], outline(feature["geometry"])
                name = (p.get("name:en") or p.get("name") or "").strip()[:80]
                highway = p.get("highway", "").removesuffix("_link")
                if highway in CLASSES and feature["geometry"]["type"] == "LineString":
                    style = CLASSES.index(highway)
                    if p.get("tunnel") in (None, "no") and (style <= 4 or name):
                        points = [local(q) for q in ring]
                        flat, last = list(points[0]), points[0]
                        for q in points[1:]:
                            if math.dist(q, last) >= 6 or q == points[-1]:
                                flat += [q[0] - last[0], q[1] - last[1]]
                                last = q
                        ways.append([style, names.setdefault(name, len(names)) if name else -1, *flat])
                    continue
                if not name or not ring or p.get("highway"):
                    continue
                found = classify(p)
                if not found:
                    continue
                xs, ys = zip(*(q[:2] for q in ring))
                x, z = local(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2))
                if f"{math.floor(x / size)}_{math.floor(z / size)}" not in tiles:
                    continue
                key = (name.casefold(), found[0])
                if any(math.dist((x, z), other) < 180 for other in seen.get(key, [])):
                    continue
                seen.setdefault(key, []).append((x, z))
                tamil = p.get("name:ta", "")
                places.append([name, "" if tamil == name else tamil[:80], found[0], found[1], x, z])
            if process.wait():
                raise RuntimeError("Place export failed")
    places.sort(key=lambda row: (row[3], row[2], row[0], row[4]))
    assert len(places) > 10000 and len(names) > 2000
    for filename, data in (("places.json.gz", places), ("streets.json.gz", [list(names), ways])):
        payload = json.dumps(data, separators=(",", ":"), ensure_ascii=False).encode()
        (WORLD / filename).write_bytes(gzip.compress(payload, mtime=0))
        print(filename, (WORLD / filename).stat().st_size // 1024, "KB")
    print(len(places), "places,", len(names), "street names,", len(ways), "ways")


if __name__ == "__main__":
    main()
