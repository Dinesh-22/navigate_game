"""Enrich the 2.048 km Marina window after generate-drive-world.py. No downloads."""
import gzip
import json
import math
import re
from pathlib import Path
import subprocess
import tempfile
import zlib

from pyproj import Transformer
from shapely import STRtree, LineString, Polygon, box, union_all, prepare

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data/raw/chennai"
WORLD = ROOT / "public/world/generated"
SIZE = 512
WINDOW = box(-1536, -9728, 512, -7680)
# Tile slot 6 holds street features as [type, x, z, heading].
SIGNAL, CROSSING, BUS_STOP, STALL, BOAT, CART = range(6)
HERITAGE = re.compile(r"university|college|senate|police head|vivekananda|ice house|library|palace|church|cathedral", re.I)
PROJECT = Transformer.from_crs(4326, 32644, always_xy=True)


def local(point):
    x, y = PROJECT.transform(*point[:2])
    return round(x - 422400, 1), round(1433600 - y, 1)


def owner(point):
    return f"{math.floor(point.x / SIZE)}_{math.floor(point.y / SIZE)}"


def coordinates(line):
    return [[round(x, 2), round(y, 2)] for x, y in line.coords]


def features():
    with tempfile.TemporaryDirectory() as directory:
        osmium = ROOT / ".cache/osmium/install/usr/bin/osmium"
        exe = osmium if osmium.exists() else "osmium"
        clip = Path(directory) / "district.osm.pbf"
        subprocess.run([exe, "extract", "-b", "80.261,13.032,80.295,13.061",
                        DATA / "osm/chennai-buffer.osm.pbf", "-o", clip], check=True)
        with subprocess.Popen([exe, "export", clip, "-f", "geojsonseq", "--add-unique-id=type_id"],
                              stdout=subprocess.PIPE) as process:
            for line in process.stdout:
                yield json.loads(line.lstrip(b"\x1e"))
            if process.wait():
                raise RuntimeError("District export failed")


def supplemental():
    # The district lies entirely inside one zoom-9 Microsoft quadkey.
    with gzip.open(DATA / "buildings/microsoft/123312212.geojsonl.gz") as rows:
        for row in rows:
            feature = json.loads(row)
            ring = feature["geometry"]["coordinates"][0]
            x, y = ring[0]
            if 80.264 < x < 80.291 and 13.033 < y < 13.059:
                yield Polygon([local(p) for p in ring]), feature["properties"]


def main():
    manifest = json.loads((WORLD / "manifest.json").read_text())
    assert manifest["crs"] == "EPSG:32644" and manifest["tileSize"] == SIZE
    assert manifest["origin"] == [422400, 1433600]
    tiles, streets, buildings, metadata = {}, [], [], {}
    beaches = []
    for key in manifest["tiles"]:
        i, j = map(int, key.split("_"))
        if not (-4 <= i <= 1 and -20 <= j <= -15):
            continue
        roads, blocks, parks = json.loads(gzip.decompress((WORLD / f"{key}.json.gz").read_bytes()))[:3]
        blocks = [b for b in blocks if len(b) == 3 or not b[3].startswith("ms-")]
        for road in roads:
            x, z, a, b, width, kind, oneway, bridge = road[:8]
            # Estimate: untagged one-way main carriageways here (Kamarajar Salai) carry three lanes.
            if kind == 2 and oneway and width == 6.4:
                width = road[4] = 9.6
            if not bridge:
                streets.append((LineString([(x,z),(a,b)]), width, kind))
        if -3 <= i <= 0 and -19 <= j <= -16:
            tiles[key] = [roads, [], parks, [], [], [], []]
        for block in blocks:
            poly = Polygon(block[2])
            if poly.is_valid:
                buildings.append((key, block, poly))

    for feature in features():
        props, geo = feature["properties"], feature["geometry"]
        if geo["type"] == "Point":
            code = {"traffic_signals": SIGNAL, "crossing": CROSSING, "bus_stop": BUS_STOP}.get(props.get("highway"))
            x, z = local(geo["coordinates"])
            key = f"{math.floor(x / SIZE)}_{math.floor(z / SIZE)}"
            if code is not None and key in tiles:
                tiles[key][6].append([code, x, z, 0])
        if geo["type"] not in ("Polygon", "MultiPolygon"):
            continue
        for rings in geo["coordinates"] if geo["type"] == "MultiPolygon" else [geo["coordinates"]]:
            ring = [local(p) for p in rings[0]]
            if props.get("man_made") == "lighthouse":
                poly = Polygon(ring)
                tiles[owner(poly.centroid)][5].append([float(props["height"]), ring[:-1]])
            if props.get("natural") in ("beach", "sand"):
                beaches.append(Polygon(ring).buffer(0))
            if props.get("building"):
                metadata[tuple(sorted(set(ring)))] = (feature["id"], props)

    street_area = union_all([line.buffer(w / 2, quad_segs=4) for line, w, _ in streets])
    prepare(street_area)
    accepted, supplemental_count, matched = [], 0, 0
    index, recent = STRtree([]), []

    def accept(poly):
        nonlocal index, recent
        if not poly.is_valid or poly.area < 9 or street_area.intersects(poly):
            return False
        if len(recent) >= 128:
            index, recent = STRtree(accepted), []
        if any(index.geometries[i].intersects(poly) for i in index.query(poly)):
            return False
        if any(p.intersects(poly) for p in recent):
            return False
        accepted.append(poly)
        recent.append(poly)
        return True

    # Prefer mapped OSM buildings, allowing adjoining walls and minor road-width errors.
    osm_index = STRtree([p for _, _, p in buildings])
    kept = set()
    for n, (key, block, poly) in enumerate(buildings):
        if key not in tiles:
            accepted.append(poly)
            continue
        if any(i in kept and poly.intersection(osm_index.geometries[i]).area > 0.5 * min(poly.area, osm_index.geometries[i].area)
               for i in osm_index.query(poly)):
            continue
        kept.add(n)
        accepted.append(poly)
        ident, tags = metadata.get(tuple(sorted(map(tuple, block[2]))), ("osm-unknown", {}))
        matched += bool(tags)
        method = "tag" if tags.get("height") else "levels" if tags.get("building:levels") else "inferred"
        usage = tags.get("building", "yes")
        if usage == "yes":
            usage = "heritage" if HERITAGE.search(tags.get("name", "")) else next(
                (tags[k] for k in ("amenity", "office", "shop", "tourism") if tags.get(k)), "yes")
        tiles[key][1].append(block[:3] + [ident, usage, method])
    index = STRtree(accepted)
    for poly, props in supplemental():
        key = owner(poly.centroid)
        if key not in tiles or not WINDOW.covers(poly) or not accept(poly):
            continue
        seed = zlib.crc32(poly.wkb)
        h = props.get("height")
        height = h if h and 2.4 <= h <= 85 else 3.05 * (1 + seed % 3)
        tiles[key][1].append([round(height, 1), seed % 24, coordinates(poly.exterior)[:-1],
                              f"ms-{seed}", "yes", "model" if h == height else "inferred", props.get("confidence")])
        supplemental_count += 1

    # Cut pavements at intersections using the whole road union, including neighbour tiles.
    built = union_all(accepted)
    prepare(built)
    pavement = street_area.buffer(1.75).difference(street_area).difference(built)
    prepare(pavement)
    slots = set()
    for line, width, kind in streets:
        if kind > 4:
            continue
        for side in [-1, 1]:
            edge = line.offset_curve(side * (width / 2 + 0.09))
            for k in range(math.ceil(edge.length / 2)):
                a, b = edge.interpolate(k*2), edge.interpolate(k*2+2)
                mid = edge.interpolate(k*2+1)
                key = owner(mid)
                if key not in tiles or a.distance(b) < .3 or not pavement.covers(LineString([a,b])):
                    continue
                tiles[key][3].append([round(v,2) for v in (a.x,a.y,b.x,b.y,side)])
            verge = line.offset_curve(side * (width / 2 + 2.3))
            for k in range(6, int(verge.length), 12):
                p = verge.interpolate(k)
                key = owner(p)
                slot = (round(p.x/7),round(p.y/7))
                if key in tiles and slot not in slots and not street_area.intersects(p.buffer(1.8)) and not built.intersects(p.buffer(2)):
                    slots.add(slot)
                    tiles[key][4].append([round(p.x,2),round(p.y,2)])
    # Estimated beach life: rows of food stalls near the promenade and boats above the waterline.
    beach = union_all(beaches).intersection(WINDOW)
    clear = beach.difference(street_area.buffer(5)).difference(built.buffer(5))
    prepare(clear)
    props = 0
    for z in range(-9720, -7690, 8):
        cut = beach.intersection(LineString([(-1536, z), (512, z)]))
        if cut.is_empty:
            continue
        west, _, east, _ = cut.bounds
        seed = zlib.crc32(str(z).encode())
        spots = [(BOAT, east - 34 - seed % 17, 1.2 + seed % 7 / 10)] if seed % 3 == 0 else []
        if seed % 5 < 3 and (z // 160) % 2 == 0:
            spots += [(STALL, west + 58 + 12 * k + seed % 3, seed % 4 * math.pi / 2) for k in range(3)]
        if seed % 4 == 1:
            spots.append((CART, west + 34 + seed % 90, seed % 6))
        for code, x, heading in spots:
            point = LineString([(x - 2, z), (x + 2, z)])
            key = owner(point.centroid)
            if key in tiles and clear.covers(point):
                tiles[key][6].append([code, round(x, 1), z, round(heading, 2)])
                props += 1
    assert matched > 500 and supplemental_count and slots
    for key, tile in tiles.items():
        data = gzip.compress(json.dumps(tile, separators=(",", ":")).encode(), mtime=0)
        path = WORLD / f"{key}.json.gz"
        if path.read_bytes() != data:
            path.write_bytes(data)
    print(len(tiles), "tiles,", matched, "OSM matches,", supplemental_count, "MS additions,", len(slots), "trees,",
          sum(len(t[3]) for t in tiles.values()), "curbs,", sum(len(t[5]) for t in tiles.values()), "lighthouses,",
          props, "beach props,", sum(p[0] <= BUS_STOP for t in tiles.values() for p in t[6]), "street points,",
          sum(b[4] == "heritage" for t in tiles.values() for b in t[1]), "heritage buildings")


if __name__ == "__main__":
    main()
