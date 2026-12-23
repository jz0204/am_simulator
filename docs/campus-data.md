# Campus data and asset preparation

The explorable map measures 6.4 × 8.8 km (56.32 km²). It contains all six land parcels in the OpenStreetMap Texas A&M university boundary, including West Campus and the Bush Library grounds. At street level, 352 Texas StratMap orthophotos cover the full area. The 217 tiles touching the campus parcels and their immediate surroundings resolve 19.5 cm per pixel. The other 135 resolve 39 cm. Sidewalks, parking lots, ponds, fields and streets have material boundaries from Texas A&M GIS. The overview uses a campus-wide landscape palette derived from those same boundaries. At street level, asphalt aggregate, concrete gutters, control joints and brick-edged plaza walks replace the aerial road surface. Lane markings follow street direction, use mapped lane counts where available, and break for junctions and crossings.

The base campus survey contains 4,529 mapped building footprints, including 331 additional structures from university GIS. For 190 buildings, exterior geometry comes from the university’s archived SketchUp campus scene. Other buildings use lidar-derived roof shapes or simpler extrusions. Windows, doors, exterior finishes and evening lighting are reconstructed. Window reflections, water highlights and tree shade respond to the selected sky. High and Ultra also reflect nearby architecture and trees in mapped ponds. Shoreline plantings follow the banks. The regional terrain uses a 32 m USGS elevation grid and survey-derived tree crowns. The source surveys span multiple years.

Ordinary buildings use distinct facades for stone halls, brick buildings, glass offices, parking decks and small buildings. Window rows share a single elevation around each building on sloping ground. Mapped building uses guide the residential roofs, storefronts and workshop doors around College Station. Where elevation drawings are unavailable, these details are inferred.

At street level the player and nearby students use articulated limbs, fitted clothing and modeled backpacks. Scooter riders reach the grips as they steer. Vehicles, benches and lamps have separate modeled components. Buildings use reconstructed window bays, with relief shading on High and Ultra. CC0 surface scans and credits are listed in `public/data/sources.txt`. To regenerate the included material maps, run `python scripts/prepare-materials.py` with Pillow and NumPy installed.

Along the mapped sections of University Drive and University Drive East, 211 building footprints within 130 m of the road have reconstructed exteriors, including 75 footprints added to the base map. The storefronts, apartments, campus buildings and parking garages use OpenStreetMap and City of College Station geometry. Heights use mapped measurements where available. Facade details and missing heights are estimated.

The landmark guide includes the Taco Bell Dumpster behind 731 University Drive. Cross University Drive from Zachry to explore the Taco Bell and McDonald’s frontages, or start at the dumpster via the guide. The scene models outdoor spaces. Buildings, water and the map perimeter constrain movement. Mapped bridges and covered passages provide crossings.

Farther along University Drive, the timber porch of the Dixie Chicken and the brick wall of the Dry Bean frame Bottle Cap Alley. Both ends of the alley are open. The storefront and bottle-cap textures are drawn for the simulator. [Dixie Chicken exterior photograph](https://www.dixiechicken.com/wp-content/uploads/2025/12/Dixie-Chicken-2026.jpg) · [Bottle Cap Alley photographs](https://www.atlasobscura.com/places/bottle-cap-alley)

Academic Plaza includes the four-column portico, the bronze Sully statue and its penny-covered stone plinth, and the seal on Military Walk. The sculpture and façades are original approximations. [AggieMap exterior](https://aggiemap.tamu.edu/images/compressed_test/0462.jpg) · [TAMU points of interest](https://services1.arcgis.com/oxXAea6csqnDZ6WT/arcgis/rest/services/Points_of_Interest_view/FeatureServer/0) · [Pennies on Sully](https://www.tamu.edu/campus-community/traditions/aggie-culture/pennies-on-sully.html)

The Southside Commons exterior follows the canopy, square columns, recessed lobby and sheltered benches in AggieMap’s building 0440 photograph. The glazing and dining terrace are reconstructed from the survey and terrain. [AggieMap exterior](https://aggiemap.tamu.edu/images/compressed_test/0440.jpg) · [Commons building outline](https://www.openstreetmap.org/way/155052765)

On West Campus, the George H. W. Bush Presidential Library and Museum has a modeled limestone entrance, glazed rotunda frontage, and flag-lined fountain plaza. A short walk north leads to a stylized interpretation of Veryl Goodnight’s five-horse sculpture, *The Day the Wall Came Down*. The library and sculpture have their own guide entries, map pins and street-level starting points. [Library exterior photograph](https://commons.wikimedia.org/wiki/File:George_Bush_Presidential_Library.jpg) · [Sculptor’s reference photographs](https://verylgoodnight.com/the-day-the-wall-came-down/)

Cars, scooter riders and pedestrians follow a network of 6,824 mapped road and path sections. Cars follow one-way rules and respond to signals and queues. The simulator runs 38 buses on 18 regular AggieSpirit routes, including the seven on-campus routes in the source dataset. Route identities and stops draw on a Texas A&M GIS project and OpenStreetMap transit records. Buses follow the mapped streets, slow for stops and dwell at platforms. Roadside STOP and YIELD signs face the approaches they control. The signal heads, cars and buses share a local green, amber and all-red cycle. Parallel pedestrian crossings follow the same cycle. Stop lines mark where to wait during a class run. Exploring starts with quiet traffic, without scooter riders, and campus users who meet step aside instead of falling. Signal timing, vehicle positions, traffic density and departure intervals are simulated. Commuter buses continue their circuits beyond the explorable area.

## Coordinates, rendering and asset preparation

Coordinates are metres east and south of NAD83 / UTM 14N (754800, 3389800), with heights relative to 100 m elevation. Baked data lives in `public/data/`. The atlas, route simulation and navigation use the same coordinates. Landmark presets live in `src/places.js`.

The renderer streams a sliding four-tile color and surface atlas near the player. Automatic quality on phones uses up to 1,024 pixels per tile. Desktop high quality uses up to 2,048. The low-altitude material blends into the overview imagery at a distance. Nearby trees switch to branching 3D geometry, with leaf cards grouped into rounded masses that shade one another. Distant trees are views baked from the same models, with a second atlas for the direction and openness of the leaves. To redraw the leaves, call `foliage()` in `scripts/prepare-materials.py`; to rebake the distant views, run `python scripts/bake-tree-atlas.py DEV_SERVER_URL`. High and Ultra add ambient occlusion, contact shadows, sunlit haze and bloom. Buildings, vehicles and street fixtures use separate detail budgets.

`detailed-buildings.json` and `detailed-buildings.bin.gz` hold 102 campus buildings modeled from street photographs, with window bays, cornices, entrances and roof equipment. They replace the mapped shells of the same buildings and share one mesh per material on each 800 m tile. To regenerate them from a campus digital twin run, use `node scripts/prepare-detailed-buildings.mjs SHOWCASE_RUN COMPONENT_SITE`.

Lighting combines a time of day with a weather preset, both in `src/daylight.js`. The air, sun, wet ground and settled snow are shared shader code in `src/atmosphere.js`. High and ultra quality render in HDR with ambient occlusion, bloom and puddle reflections (`src/cinematic-finish.js`). Balanced and mobile quality draw directly to the screen.

People walk and run with joint angles solved from the path of each shoe (`src/gait.js`), so planted feet stay in place at any speed.

To regenerate reference assets, run `python scripts/fetch-campus-reference.py CACHE` to download the university feature layers and architectural scene. With NumPy, SciPy, Pillow, Shapely, pyproj and laspy with LAZ support installed, run the following commands from the repository root. Supply the OSM and USGS lidar inputs described in the preparation scripts.

```sh
python scripts/prepare-campus-detail.py CACHE/surfaces OSM_WAYS_DIRECTORY LIDAR_DIRECTORY
python scripts/prepare-structures.py CACHE/structures
python scripts/prepare-university-drive.py OSM_WAYS_DIRECTORY
python scripts/prepare-district-uses.py OSM_WAYS_DIRECTORY
python scripts/prepare-traffic-controls.py OSM_WAYS_DIRECTORY  # requires GDAL Python bindings
node scripts/prepare-roadside.mjs CACHE/surfaces/Streets.json
python scripts/prepare-photography.py
python scripts/prepare-compact-photography.py
python scripts/prepare-landscape.py CACHE/surfaces
```

## Class and traffic references

Lecture and lab assignments come from the [MATH 311 course page](https://people.tamu.edu/~yvorobets/MATH311-2024C/MATH311-504.html), [MATH 304 course page](https://people.tamu.edu/~yvorobets/MATH304/MATH304-508.html), [Spring 2022 CSCE 312 syllabus](https://people.engr.tamu.edu/djimenez/classes/312-Spring22/syllabus.html) and [Fall 2023 CSCE 312 syllabus](https://people.engr.tamu.edu/djimenez/classes/312/syllabus.html). The challenge routes use campus streets. TAMU also permits designated micromobility lanes and paths under its sidewalk restriction effective January 1, 2027. [TAMU micromobility regulations](https://transport.tamu.edu/Alternative/bicycles/regulations.aspx)

## Credits

Map data © OpenStreetMap contributors, under the Open Database License. Imagery comes from Texas StratMap, the City of College Station and USDA NAIP. Terrain, rooftops and tree crowns use USGS 3DEP. Building models and campus site plans draw on Texas A&M’s published GIS collections. This is an independent campus project. Font licenses are in `public/fonts/`. [Map and transit sources](../public/data/sources.txt)
