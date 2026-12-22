"""Build Chennai Drive's static, projected city tiles from the local licensed cache."""

import argparse
from collections import defaultdict
import gzip
import json
import math
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import zlib

import numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
import rasterio
from rasterio.transform import from_bounds
from rasterio.warp import reproject, Resampling
from shapely.geometry import shape, box
from shapely import make_valid

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data/raw/chennai"
SIZE = 512
ORIGIN = (422400, 1433600)
PROJECT = Transformer.from_crs(4326, 32644, always_xy=True)
WGS = (80.10, 12.82, 80.36, 13.26)
CLASSES = ("motorway", "trunk", "primary", "secondary", "tertiary", "residential",
           "unclassified", "living_street", "service", "track")
SPAWNS = [
    ("marina", "Marina Beach", "மெரினா கடற்கரை", 80.28082, 13.04780),
    ("anna-nagar", "Anna Nagar", "அண்ணா நகர்", 80.21539, 13.08430),
    ("adyar", "Adyar", "அடையாறு", 80.25645, 13.00650),
    ("kathipara", "Kathipara", "கத்திப்பாரா", 80.2051, 13.00757),
    ("north", "Tondiarpet", "தண்டையார்பேட்டை", 80.28666, 13.12314),
    ("south", "Thoraipakkam", "துரைப்பாக்கம்", 80.24738, 12.94125),
]


def local(lon, lat):
    x, north = PROJECT.transform(lon, lat)
    return round(x - ORIGIN[0], 1), round(ORIGIN[1] - north, 1)


def pack(path, data):
    path.write_bytes(gzip.compress(json.dumps(data, separators=(",", ":"), ensure_ascii=False).encode(), mtime=0))


def number(value, default):
    match = re.match(r"^\s*(\d+(?:\.\d+)?)", str(value))
    return float(match.group(1)) if match else default


def key(x, z):
    return f"{math.floor(x / SIZE)}_{math.floor(z / SIZE)}"


def add_box(tiles, group, item, bounds):
    x0, z0, x1, z1 = bounds
    for ix in range(math.floor(x0 / SIZE), math.floor(x1 / SIZE) + 1):
        for iz in range(math.floor(z0 / SIZE), math.floor(z1 / SIZE) + 1):
            tiles[f"{ix}_{iz}"][group].append(item)


def make_maps(output, bounds, roads):
    x0, z0, x1, z1 = bounds
    width = 1536
    height = round((z1 - z0) / (x1 - x0) * width)
    transform = from_bounds(x0 + ORIGIN[0], ORIGIN[1] - z1,
                            x1 + ORIGIN[0], ORIGIN[1] - z0, width, height)
    classes = np.zeros((height, width), dtype=np.uint8)
    landcover = next((DATA / "rasters/land-cover").glob("*.tif"))
    with rasterio.open(landcover) as source:
        reproject(rasterio.band(source, 1), classes, dst_transform=transform,
                  dst_crs="EPSG:32644", resampling=Resampling.nearest)
    palette = np.full((256, 3), (169, 151, 124), dtype=np.uint8)
    palette[0] = (111, 146, 145)
    for code, color in {10: (100, 112, 77), 20: (147, 143, 104), 30: (158, 153, 112),
                        40: (155, 153, 116), 50: (153, 141, 122), 60: (204, 179, 145),
                        80: (92, 134, 139), 90: (113, 132, 103), 95: (89, 114, 89)}.items():
        palette[code] = color
    rgb = palette[classes].astype(np.float32)
    satellite = DATA / "rasters/sentinel/chennai-sentinel-2-20260305.tif"
    if satellite.is_file():
        pixels = np.zeros((3, height, width), dtype=np.uint8)
        with rasterio.open(satellite) as source:
            for band in (1, 2, 3):
                reproject(rasterio.band(source, band), pixels[band - 1], dst_transform=transform,
                          dst_crs="EPSG:32644", resampling=Resampling.bilinear)
        texture = pixels.transpose(1, 2, 0).astype(np.float32)
        rgb = rgb * 0.89 + (texture * 0.6 + 72) * 0.11
    Image.fromarray(rgb.astype(np.uint8)).save(output / "terrain.webp", quality=84)
    Image.fromarray(classes).save(output / "cover.png")

    map_colors = np.full((256, 3), (30, 43, 45), dtype=np.uint8)
    map_colors[[0, 80]] = (25, 56, 69)
    map_colors[[10, 20, 30, 90, 95]] = (39, 64, 53)
    canvas = Image.fromarray(map_colors[classes])
    draw = ImageDraw.Draw(canvas)
    all_layers = defaultdict(list)
    for x, z, ex, ez, style in roads:
        all_layers[style].append(((x - x0) / (x1 - x0) * width, (z - z0) / (z1 - z0) * height,
                                  (ex - x0) / (x1 - x0) * width, (ez - z0) / (z1 - z0) * height))
    for style in sorted(all_layers, reverse=True):
        color = (190, 172, 124) if style <= 2 else (113, 131, 132) if style <= 4 else (72, 93, 98)
        for line in all_layers[style]:
            draw.line(line, fill=color, width=2 if style <= 2 else 1)
    canvas.save(output / "map.webp", quality=88)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DATA / "osm/chennai-buffer.osm.pbf")
    parser.add_argument("--output", type=Path, default=ROOT / "public/world/generated")
    parser.add_argument("--osmium", default="osmium")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)

    lo_x, hi_z = local(WGS[0], WGS[1])
    hi_x, lo_z = local(WGS[2], WGS[3])
    bounds = [math.floor(lo_x / SIZE) * SIZE, math.floor(lo_z / SIZE) * SIZE,
              math.ceil(hi_x / SIZE) * SIZE, math.ceil(hi_z / SIZE) * SIZE]
    tiles = defaultdict(lambda: [[], [], []])
    map_roads, graph_nodes, edges = [], {}, []
    candidates = [[] for _ in SPAWNS]
    positions = [local(params[3], params[4]) for params in SPAWNS]

    def graph_node(point):
        if point not in graph_nodes:
            graph_nodes[point] = len(graph_nodes)
        return graph_nodes[point]

    def road(coords, props):
        category = props.get("highway", "").removesuffix("_link")
        if category not in CLASSES or props.get("tunnel") not in (None, "no"):
            return
        style = CLASSES.index(category)
        elevated = props.get("bridge") not in (None, "no")
        oneway = props.get("oneway", "yes" if props.get("junction") == "roundabout" or style == 0 else "no")
        if oneway == "-1":
            coords = coords[::-1]
        single = oneway in ("yes", "1", "true", "-1")
        count = number(props.get("lanes"), 2 if style <= 4 or not single else 1)
        width = number(props.get("width"), 3.2 * count if style <= 4 else (5 if style < 7 else 3.6))
        width = round(min(28, max(3, width)), 1)
        points = [local(*p[:2]) for p in coords]
        lengths = [math.dist(a,b) for a,b in zip(points,points[1:])]
        total = sum(lengths)
        progress = 0
        for index, ((x, z), (ex, ez)) in enumerate(zip(points, points[1:])):
            length = lengths[index]
            travelled = progress
            progress += length
            if length < 0.5:
                continue
            if style < 9:
                map_roads.append((x, z, ex, ez, style))
                if props.get("access") not in ("private", "no") and props.get("motor_vehicle") != "no":
                    edges.append((graph_node((x, z)), graph_node((ex, ez)), style, int(single)))
            parts = math.ceil(length / 55)
            for i in range(parts):
                a, b = i / parts, (i + 1) / parts
                start_x, start_z = round(x + (ex-x)*a, 1), round(z + (ez-z)*a, 1)
                end_x, end_z = round(x + (ex-x)*b, 1), round(z + (ez-z)*b, 1)
                mx, mz = (start_x+end_x)/2, (start_z+end_z)/2
                def deck_height(fraction):
                    d = travelled + fraction * length
                    return round(5.0 * min(1, d/28, (total-d)/28), 2) if elevated else 0
                item = (start_x,start_z,end_x,end_z,width,style,int(single),int(elevated),deck_height(a),deck_height(b))
                tiles[key(mx, mz)][0].append(item)
                if not elevated and width >= 4.8 and style <= 5:
                    for j, (px,pz) in enumerate(positions):
                        distance = math.hypot(mx-px, mz-pz)
                        if distance < 320:
                            name = props.get("name", "")
                            penalty = 500 if j == 0 and (name != "Kamarajar Salai" or end_z >= start_z) else 0
                            candidates[j].append((distance + penalty, item, name))

    def area(geometry, props, ident):
        building = props.get("building")
        use = (1 if props.get("natural") in ("beach", "sand") else 2 if
               props.get("leisure") == "park" or props.get("landuse") in ("grass", "recreation_ground") else 0)
        if (not building or building == "no") and not use:
            return
        seed = zlib.crc32(ident.encode())
        floors = number(props.get("building:levels"), 1 if building in ("shed", "hut", "garage", "roof") else 2 + seed % 4)
        height = min(85, max(2.4, number(props.get("height"), floors * 3.05)))
        for polygon in (geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]):
            exterior = [local(*p[:2]) for p in polygon[0]]
            if len(exterior) < 4:
                continue
            if use and not building:
                poly = make_valid(shape({"type": "Polygon", "coordinates": [exterior]}))
                if poly.is_empty:
                    continue
                bx, bz, ex, ez = poly.bounds
                for ix in range(math.floor(bx/SIZE), math.floor(ex/SIZE)+1):
                    for iz in range(math.floor(bz/SIZE), math.floor(ez/SIZE)+1):
                        clipped = poly.intersection(box(ix*SIZE, iz*SIZE, (ix+1)*SIZE, (iz+1)*SIZE))
                        for part in ([clipped] if clipped.geom_type == "Polygon" else getattr(clipped, "geoms", [])):
                            if part.geom_type == "Polygon" and part.area > 20:
                                points = [(round(x,1),round(z,1)) for x,z in list(part.exterior.coords)[:-1]]
                                tiles[f"{ix}_{iz}"][2].append((use, points))
                continue
            pts = list(dict.fromkeys(exterior[:-1]))
            if len(pts) < 3:
                continue
            bx, ex = min(p[0] for p in pts), max(p[0] for p in pts)
            bz, ez = min(p[1] for p in pts), max(p[1] for p in pts)
            if (ex-bx)*(ez-bz) < 11:
                continue
            tiles[key((bx+ex)/2,(bz+ez)/2)][1].append((round(height,1),seed % 24,pts))

    with tempfile.TemporaryDirectory() as working:
        filtered = Path(working) / "render.osm.pbf"
        subprocess.run([args.osmium, "tags-filter", str(args.source), "w/highway", "a/building",
                        "a/natural=beach,sand", "a/leisure=park", "a/landuse=grass,recreation_ground",
                        "-o", str(filtered)], check=True)
        with subprocess.Popen([args.osmium,"export",str(filtered),"-f","geojsonseq","--add-unique-id=type_id"],
                              stdout=subprocess.PIPE) as export:
            for row in export.stdout:
                feature = json.loads(row.lstrip(b"\x1e"))
                geo, props = feature["geometry"], feature["properties"]
                if geo["type"] == "LineString" and "highway" in props:
                    road(geo["coordinates"], props)
                elif geo["type"] in ("Polygon","MultiPolygon"):
                    area(geo, props, str(feature.get("id", geo["coordinates"][0][0])))
            if export.wait() != 0:
                raise RuntimeError("OpenStreetMap export failed")

    spawn_list = []
    for params, ranked in zip(SPAWNS,candidates):
        _, (x,z,ex,ez,width,_,single,_,_,_), street = min(ranked, key=lambda a: a[0])
        dx,dz = ex-x,ez-z
        if not single and dz > 0:
            dx,dz = -dx,-dz
        length = math.hypot(dx,dz)
        offset = width * 0.25
        spawn_list.append(dict(id=params[0],name=params[1],tamil=params[2],street=street or params[1],
                               x=round((x+ex)/2+dz/length*offset,1),z=round((z+ez)/2-dx/length*offset,1),
                               heading=round(math.atan2(-dx,-dz),6)))

    for tile, data in tiles.items():
        pack(args.output / f"{tile}.json.gz", data)
    coordinates = [None] * len(graph_nodes)
    for coord, index in graph_nodes.items():
        coordinates[index] = coord
    pack(args.output / "navigation.json.gz", [coordinates,edges])
    make_maps(args.output,bounds,map_roads)
    for model in ("hatchback","sport-motorcycle","motor-scooter"):
        for level in (0,2):
            shutil.copyfile(DATA / f"assets/vehicles/{model}/lod{level}.glb", args.output / f"{model}-{level}.glb")
    basis = args.output / "basis"
    basis.mkdir(exist_ok=True)
    for filename in ("basis_transcoder.js", "basis_transcoder.wasm"):
        shutil.copyfile(ROOT / "node_modules/three/examples/jsm/libs/basis" / filename, basis / filename)
    manifest = dict(version=1,crs="EPSG:32644", origin=ORIGIN,bounds=bounds,tileSize=SIZE,
                    tiles=sorted(tiles),spawns=spawn_list,source="OpenStreetMap contributors")
    (args.output / "manifest.json").write_text(json.dumps(manifest,ensure_ascii=False)+"\n")
    print(f"{len(tiles)} tiles, {len(graph_nodes)} navigation nodes, {len(edges)} graph links.")
    print(spawn_list)


if __name__ == "__main__":
    main()
