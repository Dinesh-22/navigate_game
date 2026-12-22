"""Validate the local Chennai cache and write a checksum inventory."""

import argparse
import collections
import hashlib
import json
from pathlib import Path
import struct
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[2] / "data/raw/chennai"


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def require_header(path, prefix):
    with path.open("rb") as source:
        if not source.read(len(prefix)) == prefix:
            raise ValueError(f"{path}: unexpected file signature")


def check_imagery(source):
    directory = ROOT / "imagery" / source
    catalog = load_json(directory / "catalog.json")
    items = catalog["items"]
    assert len({item["id"] for item in items}) == len(items), f"{source} has duplicate image IDs"
    present = 0
    for item in items:
        path = directory / item["file"]
        assert item["license"] and item["source"], f"{source} image has incomplete provenance"
        if not path.is_file():
            continue
        with path.open("rb") as image:
            header = image.read(12)
        if not (header.startswith((b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n")) or header[8:12] == b"WEBP"):
            raise ValueError(f"{path}: invalid image format")
        present += 1
    return {"listed": len(items), "stored": present, "licences": dict(collections.Counter(
        item["license"] for item in items
    ))}


def check_assets():
    glb_files = sorted((ROOT / "assets/vehicles").glob("*/lod*.glb"))
    if len(glb_files) != 9:
        raise ValueError("Expected three levels of detail for each of the three vehicle models.")
    for path in glb_files:
        with path.open("rb") as source:
            magic, version, size = struct.unpack("<4sII", source.read(12))
            assert (magic, version, size) == (b"glTF", 2, path.stat().st_size), path
            chunk_length, chunk_type = struct.unpack("<I4s", source.read(8))
            document = json.loads(source.read(chunk_length))
            assert chunk_type == b"JSON" and document["meshes"], path
    people = ROOT / "assets/people"
    with (people / "base.obj").open(encoding="utf-8") as mesh:
        vertices = sum(row.startswith("v ") for row in mesh)
    assert vertices > 1000
    assert load_json(people / "default.mhskel")["bones"]
    return {"vehicles": len(glb_files), "humanBaseVertices": vertices}


def entries():
    for path in sorted(ROOT.rglob("*")):
        if not path.is_file() or path.name == "inventory.json":
            continue
        if path.name.endswith((".part", ".state", ".log")):
            continue
        with path.open("rb") as source:
            sha = hashlib.sha256()
            for chunk in iter(lambda: source.read(1024 * 1024), b""):
                sha.update(chunk)
        yield {"path": str(path.relative_to(ROOT)), "bytes": path.stat().st_size, "sha256": sha.hexdigest()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--allow-partial", action="store_true", help="List missing imagery while a download is active.")
    args = parser.parse_args()
    boundary = load_json(ROOT / "boundaries/chennai-osm.geojson")["features"][0]
    assert boundary["properties"]["osm_id"] == 1766358 and boundary["geometry"]["type"] == "Polygon"
    for scope in ("corporation", "buffer"):
        with (ROOT / f"osm/chennai-{scope}.osm.pbf").open("rb") as source:
            assert b"OSMHeader" in source.read(80), scope
    ET.parse(ROOT / "map/chennai-map.svg")
    require_header(ROOT / "map/chennai.pmtiles", b"PMTiles")
    rasters = sorted((ROOT / "rasters").rglob("*.tif"))
    for path in rasters:
        with path.open("rb") as source:
            if source.read(4) not in (b"II*\0", b"MM\0*", b"II+\0", b"MM\0+"):
                raise ValueError(f"{path}: invalid TIFF header")
    parquet = sorted((ROOT / "overture").glob("*.parquet"))
    for path in parquet:
        require_header(path, b"PAR1")
        with path.open("rb") as source:
            source.seek(-4, 2)
            assert source.read(4) == b"PAR1", path

    imagery = {}
    for source in ("panoramax", "commons", "commons-selected"):
        if args.allow_partial and not (ROOT / "imagery" / source / "catalog.json").exists():
            imagery[source] = {"listed": 0, "stored": 0}
        else:
            imagery[source] = check_imagery(source)
    geotags = load_json(ROOT / "imagery/commons/geotags.json")
    imagery["commons"]["geotagged"] = len({item["pageId"] for item in geotags["items"]})
    summary = {"imagery": imagery, "assets": check_assets(),
               "rasters": len(rasters), "overtureLayers": [path.stem for path in parquet]}
    manifest = {"boundary": boundary["bbox"], "summary": summary, "files": list(entries())}
    pending = ROOT / "inventory.part"
    pending.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    pending.replace(ROOT / "inventory.json")
    print(json.dumps(summary, indent=2))
    if not args.allow_partial and any(count["stored"] < count["listed"] for count in imagery.values()):
        raise SystemExit("Some catalogued photos are missing from the cache.")


if __name__ == "__main__":
    main()
