#!/usr/bin/env bash
set -euo pipefail

root_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
data_dir="$root_dir/data/raw/chennai"
osm_dir="$data_dir/osm"
osmium_bin="${OSMIUM:-osmium}"
regional="${1:-$osm_dir/southern-zone.osm.pbf}"
bbox="80.10,12.82,80.36,13.26"

"$osmium_bin" extract --overwrite --set-bounds --strategy smart --bbox "$bbox" \
  --output "$osm_dir/chennai-buffer.osm.pbf" "$regional"
"$osmium_bin" extract --overwrite --set-bounds --strategy smart \
  --polygon "$data_dir/boundaries/chennai-osm.geojson" \
  --output "$osm_dir/chennai-corporation.osm.pbf" "$osm_dir/chennai-buffer.osm.pbf"
"$osmium_bin" check-refs "$osm_dir/chennai-buffer.osm.pbf"
"$osmium_bin" check-refs "$osm_dir/chennai-corporation.osm.pbf"

mkdir -p "$data_dir/map"
"$osmium_bin" tags-filter "$osm_dir/chennai-buffer.osm.pbf" \
  'w/highway=motorway,trunk,primary,secondary,tertiary,unclassified,residential' \
  'w/natural=coastline' 'w/railway=rail,subway' 'w/waterway=river,canal' \
  --overwrite --output "$data_dir/map/chennai-map.osm.pbf"
"$osmium_bin" export "$data_dir/map/chennai-map.osm.pbf" \
  --overwrite --output "$data_dir/map/chennai-map.geojsonseq"
python3 "$root_dir/tools/world/render-chennai-map.py"
