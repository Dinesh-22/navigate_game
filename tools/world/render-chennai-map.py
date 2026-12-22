"""Render an offline, vector overview of the cached Chennai street network."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "data/raw/chennai"
WEST, SOUTH, EAST, NORTH = 80.10, 12.82, 80.36, 13.26
WIDTH, HEIGHT = 650, 1120
PAD = 44

STYLES = {
    "local": ("#78928a", 0.55, 0.46),
    "major": ("#d3a56b", 1.25, 0.96),
    "highway": ("#f1d085", 1.85, 0.96),
    "rail": ("#dadad2", 0.95, 0.73),
    "water": ("#77bccc", 1.3, 0.94),
    "coast": ("#8acbca", 1.6, 0.98),
}


def project(lon, lat):
    return (
        PAD + (lon - WEST) / (EAST - WEST) * (WIDTH - PAD * 2),
        PAD + (NORTH - lat) / (NORTH - SOUTH) * (HEIGHT - PAD * 2),
    )


def svg_path(coords):
    points = [project(*point[:2]) for point in coords]
    return "M" + "L".join(f"{x:.1f},{y:.1f}" for x, y in points)


def layer(tags):
    if tags.get("natural") == "coastline":
        return "coast"
    if "waterway" in tags:
        return "water"
    if "railway" in tags:
        return "rail"
    highway = tags.get("highway")
    if highway in {"motorway", "trunk"}:
        return "highway"
    if highway in {"primary", "secondary", "tertiary"}:
        return "major"
    return "local"


def main():
    boundary = json.loads((ROOT / "boundaries/chennai-osm.geojson").read_text(encoding="utf-8"))
    rings = boundary["features"][0]["geometry"]["coordinates"]
    outline = " ".join(svg_path(ring) + "Z" for ring in rings)
    groups = {name: [] for name in STYLES}
    with (ROOT / "map/chennai-map.geojsonseq").open(encoding="utf-8") as source:
        for row in source:
            feature = json.loads(row.lstrip("\x1e"))
            geometry = feature["geometry"]
            if geometry["type"] != "LineString":
                continue
            groups[layer(feature["properties"])].append(svg_path(geometry["coordinates"]))

    legend_labels = {"local": "Local streets", "major": "Major roads", "highway": "Highways",
                     "rail": "Rail", "water": "Waterways", "coast": "Coast"}
    with (ROOT / "map/chennai-map.svg").open("w", encoding="utf-8") as target:
        target.write(
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{HEIGHT}" '
            f'viewBox="0 0 {WIDTH} {HEIGHT}" role="img" aria-label="Chennai street map">\n'
            '<rect width="100%" height="100%" fill="#15272f"/>\n'
            f'<clipPath id="map"><rect x="{PAD}" y="{PAD}" '
            f'width="{WIDTH - 2 * PAD}" height="{HEIGHT - 2 * PAD}"/></clipPath>\n'
            '<g clip-path="url(#map)">\n'
            f'<path d="{outline}" fill-rule="evenodd" fill="#28413e" stroke="#92a78e" '
            'stroke-width="1.4" stroke-dasharray="4 4"/>\n'
        )
        for name, paths in groups.items():
            color, stroke, opacity = STYLES[name]
            target.write(f'<g fill="none" stroke="{color}" stroke-width="{stroke}" opacity="{opacity}">\n')
            for path in paths:
                target.write(f'<path d="{path}"/>\n')
            target.write("</g>\n")
        target.write(
            '</g><g font-family="sans-serif" fill="#f1e7ce">'
            '<text x="44" y="34" font-size="19" font-weight="bold">CHENNAI</text>'
            '<text x="606" y="34" text-anchor="end" font-size="13">N ↑</text>'
            '<text x="44" y="1103" font-size="11">© OpenStreetMap contributors · ODbL</text>'
            '<text x="606" y="1103" text-anchor="end" font-size="11">Dashed line · city boundary</text></g>\n'
            '<g font-family="sans-serif" font-size="10" fill="#f1e7ce">\n'
        )
        for index, (name, label) in enumerate(legend_labels.items()):
            x = 44 + 93 * index
            color = STYLES[name][0]
            target.write(f'<path d="M{x} 1083h13" stroke="{color}" stroke-width="2"/>'
                         f'<text x="{x + 17}" y="1086">{label}</text>\n')
        target.write("</g></svg>\n")

    print("Map paths:", ", ".join(f"{key} {len(paths)}" for key, paths in groups.items()))


if __name__ == "__main__":
    main()
