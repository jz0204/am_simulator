# Find geographic data for any place

Read a supplied boundary directly. Otherwise resolve the place and its locality to a named polygon from a local authority or an OpenStreetMap relation. Save the actual polygon and source ID. An administrative boundary sets the work area. Pedestrian access is determined feature by feature. In an existing project, inventory baked assets, raw inputs and source manifests separately.

## Resolve sources by coverage

Start with the global catalog. Use a regional entry only when its coverage matches the requested location. A project can add a municipal open-data catalog, an authoritative survey, or a licensed local file. Prefer field-level evidence: a municipal sidewalk polygon may give width, an OSM gate may connect it to a courtyard, and a bare-earth elevation model may supply its grade. Match and merge those into one feature. [Machine-readable source catalog](../assets/outdoor-sources.json)

| Need | Where to look | How to use it |
|---|---|---|
| Buildings, paths, land use, water, fences, access | Local government or campus open-data portal, then the regional OSM extract. The Geofabrik index includes coverage polygons and download URLs. [Global index guide](https://download.geofabrik.de/technical.html) | Preserve inner rings and pedestrian access, barrier, bridge, tunnel and layer tags. A road centerline gives alignment. Obtain usable width from a surface polygon, a width attribute or a documented estimate. |
| Plazas, sidewalks, exterior steps, ramps and walls | In the responsible authority's catalog search for the local-language equivalents of sidewalk, pedestrian surface, building footprint and curb ramp. Inspect layer geometry, coverage, date, query capability and terms. [ArcGIS spatial queries](https://developers.arcgis.com/rest/services-reference/enterprise/query-map-service-layer/) | Keep traversable surfaces, height layers and obstacles separate. A publicly searchable layer may carry redistribution conditions. |
| Ground elevation | Prefer local bare-earth terrain or classified ground LiDAR. In the US, use the National Map catalog. In England, the Environment Agency provides a national composite DTM. Elsewhere, check the national mapping agency. [USGS](https://tnmaccess.nationalmap.gov/api/v1/docs) · [England DTM](https://environment.data.gov.uk/dataset/13787b9a-26a4-4775-8523-806d13af58fc) | Match vertical units and datum before combining sources. Copernicus GLO-30 is a global surface model that includes trees and roofs. Use it for coarse regional relief. Street-level grades, steps and bridge clearance need local evidence. [Copernicus DEM](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) |
| Buildings' exteriors, canopy and ground appearance | Look for redistributable public models, dated aerial imagery, building heights and point clouds. | Optional detail. With sparse imagery, use land-cover colors and architectural archetypes. Record inferred heights. Preserve verified walking connections when substituting art. |

## Three reusable acquisition recipes

**Regional OSM.** Intersect the buffered work area with the Geofabrik index and choose the smallest extract that contains it. Read its `properties.urls.pbf`. Cache the regional file and version across all places. The command below takes a project-generated WGS84 longitude/latitude polygon and an already downloaded extract, using Osmium when available. Assemble relations before the final exact clip. Check holes and features crossing the edge. [Osmium extract](https://docs.osmcode.org/osmium/latest/osmium-extract.html)

```sh
osmium extract --polygon area-with-margin.geojson --strategy smart -o place.osm.pbf region.osm.pbf
```

For a small missing area an Overpass query can fetch selected tags once. Its bbox order is south, west, north, east. Use cached bulk extracts for recurring builds and multiple towns. Serve baked assets to players. [Overpass bounding boxes](https://dev.overpass-api.de/overpass-doc/en/full_data/bbox.html) · [Shared service guidance](https://dev.overpass-api.de/overpass-doc/en/preface/commons.html)

**City or campus feature service.** Discover the service through the authority responsible for this place. Read its metadata with `f=pjson`, select the named layer and resolve its actual layer URL and limit. Use these parameters on that layer's `/query` endpoint. The bounding values come from the current boundary.

```text
where=1=1
geometry=<west>,<south>,<east>,<north>
geometryType=esriGeometryEnvelope
inSR=4326
spatialRel=esriSpatialRelIntersects
returnIdsOnly=true
f=json
```

Batch the returned IDs within the service limit. Query with `objectIds`, needed `outFields`, `returnGeometry=true`, and the intended `outSR`. Request GeoJSON when supported. Compare incoming feature IDs to the requested batch and clip to the polygon. Use the service's persistent source identifier for version tracking when available.

**Regional terrain.** Select the applicable catalog in the source file. For the US, read product tags from `/datasets`, query `/products` with a bare-earth dataset tag and `bbox=west,south,east,north`, page through the total, then take the intersecting items' `downloadURL` values. Try the next suitable resolution where coverage is missing. For England or another regional portal, use its coverage index, acquisition year and downloadable terrain tiles. Store product ID, date, grid spacing and vertical datum. Only download affected tiles.

For each build keep the selected source URLs or relative local paths, version or collection date, content digest, coordinate systems, attribution and any coverage gaps. Package only assets with suitable distribution rights.
