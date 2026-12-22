# Chennai source library

The cache covers the Greater Chennai Corporation boundary from OSM relation [1766358](https://www.openstreetmap.org/relation/1766358) and nearby context. Downloads that use a rectangle use WGS84 bounds `80.10,12.82,80.36,13.26` in west, south, east, north order. Keep the original coordinate systems and source layers intact during ingestion. Use a projected metre grid for the engine.

The files live locally in [data/raw/chennai](../data/raw/chennai/). That directory is Git-ignored and outside the browser asset root. [inventory.json](../data/raw/chennai/inventory.json) records file sizes, SHA-256 checksums, and validation totals. The ready-to-open [street map](../data/raw/chennai/map/chennai-map.svg) and [PMTiles basemap](../data/raw/chennai/map/chennai.pmtiles) cover the full buffered rectangle.

The driving build consumes OSM roads, footprints and shoreline features, Sentinel-2 and WorldCover-derived surface colours, and the Tevy car and motorcycle. The remaining alternate sources stay separate for comparison and future asset authoring. The supplied Chennai bus, share-auto, and flyover photos live under `imagery/project-references/` as local visual references and inform the original simulated traffic models.

## Acquired sources

| Layer | Local path under `data/raw/chennai/` | Source and reuse |
| --- | --- | --- |
| OpenStreetMap roads, buildings, places, waterways, transit geometry and tags | `osm/chennai-corporation.osm.pbf`, `osm/chennai-buffer.osm.pbf` | Geofabrik Southern Zone download dated 22 December 2026, with an OSM replication timestamp of `2026-12-21T21:22:51Z`. The administrative and buffered extracts retain referenced road nodes and complete nearby ways. Attribute © OpenStreetMap contributors under ODbL 1.0. [Geofabrik](https://download.geofabrik.de/asia/india/southern-zone.html), [OpenStreetMap licence](https://www.openstreetmap.org/copyright) |
| Municipal, ward, zone and metro-area boundaries | `boundaries/` | The current OSM city polygon is separate from the historical DataMeet ward, zone and metropolitan layers. Preserve the DataMeet credit to the Transparent Chennai team. [DataMeet Chennai files](https://github.com/datameet/Municipal_Spatial_Data/tree/master/Chennai), [CC BY 4.0 declaration](https://github.com/datameet/Municipal_Spatial_Data#data-license) |
| Offline map view | `map/chennai-map.svg`, `map/chennai.pmtiles` | The SVG is generated from the OSM extract. The vector basemap is a bounded z0–15 extraction of the 22 December 2026 Protomaps build. [Protomaps data credits](https://github.com/protomaps/basemaps/blob/main/LICENSE_DATA.md) |
| Supplemental footprints, roads, places and other vector features | `overture/` | Overture GeoParquet release `2026-12-16.0`. Keep `sources` and dataset credits. Licences vary by theme and contributing source. [Overture data repository](https://github.com/OvertureMaps/data), [licences](https://docs.overturemaps.org/attribution/) |
| Supplemental building footprints and estimated heights | `buildings/microsoft/` | Four India quadkeys from the 12 November 2026 index overlap the bounds. Source tiles extend beyond Chennai. Heights can be absent or estimated. [Microsoft Global ML Building Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints), [CDLA Permissive 2.0](https://cdla.dev/permissive-2-0/) |
| Elevation and land cover | `rasters/dem/`, `rasters/land-cover/` | Copernicus GLO-30 DSM and ESA WorldCover 2021 v200 at 10 m. The DSM includes surface features such as buildings and trees. Use source-specific credits. [Copernicus DEM](https://registry.opendata.aws/copernicus-dem/), [ESA WorldCover CC BY 4.0](https://esa-worldcover.org/en/data-access) |
| True-colour satellite imagery | `rasters/sentinel/` | Sentinel-2 L2A TCI scenes `S2C_44PLV_20260305_0_L2A` and `S2C_44PMV_20260305_0_L2A`, plus a 10 m Chennai mosaic in UTM Zone 44N. Keep the STAC records and credit modified Copernicus Sentinel data (2026) for the mosaic. [Earth Search collection](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a), [Copernicus Sentinel licence](https://registry.opendata.aws/sentinel-2-l2a-cogs/) |
| Open street-level photos | `imagery/panoramax/` | Provider SD images and metadata for all 160 results in the bounding box, across three sequences. CC BY-SA 4.0. The catalog retains producer, image, and licence links. [Panoramax open imagery licences](https://docs.panoramax.fr/federated-catalog/) |
| Geotagged reference photos | `imagery/commons/geotags.json`, `imagery/commons-selected/` | The Commons search indexed 5,866 geotagged file pages. Five curated original photographs have individual credits and licences. The broader photo transfer is subject to Wikimedia API throttling. [Wikimedia Commons reuse rules](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) |
| Vehicle and human source models | `assets/` | Three GLB detail levels each for a hatchback, sport motorcycle and city scooter. The hatchback has a left-hand-drive interior that needs adapting before use in Chennai. The MakeHuman source is a human base mesh and skeleton for authoring dressed and animated characters. [Hatchback](https://tevy.dev/models/hatchback), [motorcycle](https://tevy.dev/models/sport-motorcycle), [scooter](https://tevy.dev/models/motor-scooter), [MakeHuman CC0 assets](https://github.com/makehumancommunity/makehuman/blob/master/LICENSE.md#c-the-license-for-the-bundled-assets) |

## Coverage and access

- Height fields are sparse. The municipal OSM extract contains 278,264 building features, with 58 `height` tags and 7,998 `building:levels` tags. The buffered Overture extract contains 1,108,407 building records, with 68 explicit heights and 8,418 floor counts. Footprints from the two sources can overlap. Treat geometry and building-height estimates as separate inputs.
- Street-level photography has partial coverage. The KartaView z12 coverage query returned empty tiles across the bounds. Mapillary offers CC BY-SA imagery via an API that requires an access token. [KartaView coverage API](https://kartaview.org/doc/maptiles-coverage), [Mapillary licence](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data), [Mapillary developer API](https://www.mapillary.com/developer/api-documentation/)
- Google Maps and Google Street View are viewable services with restrictions on bulk downloading and offline reuse. [Google Maps Platform terms](https://cloud.google.com/maps-platform/terms)
- CUMTA publishes transit feeds. The ChennaiGTFS repository identifies separate rights for mirrored Metro and suburban data. The cache uses OSM public transport geometry pending feed-specific reuse terms. [CUMTA](https://opendata.cumta.org/), [ChennaiGTFS provenance](https://github.com/ungalsoththu/ChennaiGTFS#license)

## Local commands

Run the extract with Osmium on the path or set `OSMIUM` to its executable. The script takes the Geofabrik source PBF as an optional argument and regenerates both Chennai extracts and the SVG overview. The satellite script uses GDAL and reads the two cached scene files.

```sh
tools/world/extract-chennai-osm.sh
tools/world/build-chennai-satellite.sh
python3 tools/world/fetch-chennai-imagery.py panoramax
python3 tools/world/fetch-chennai-imagery.py commons
python3 tools/world/verify-chennai-data.py --allow-partial
```

Imagery downloads reuse files already present. The verifier can snapshot an in-progress cache with `--allow-partial`.
