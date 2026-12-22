#!/usr/bin/env bash
set -euo pipefail

root_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
satellite="$root_dir/data/raw/chennai/rasters/sentinel"
west="$satellite/S2C_44PLV_20260305_0_L2A-TCI.tif"
east="$satellite/S2C_44PMV_20260305_0_L2A-TCI.tif"
output="$satellite/chennai-sentinel-2-20260305.tif"

"${GDALWARP:-gdalwarp}" -overwrite -of GTiff \
  -te 80.10 12.82 80.36 13.26 -te_srs EPSG:4326 \
  -t_srs EPSG:32644 -tr 10 10 -r near -srcnodata '0 0 0' -dstalpha \
  -co COMPRESS=DEFLATE -co TILED=YES "$west" "$east" "$output.part"
mv "$output.part" "$output"
