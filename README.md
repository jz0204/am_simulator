# Aggieland Campus Simulator

Explore Texas A&M in College Station on foot, on a scooter, or from above. Start in third person in Academic Plaza, travel to a landmark, or choose any outdoor point in the campus atlas. Streets, sidewalks and bus routes use mapped geographic coordinates.

## Run

Use Node.js 22.12+ or a current Node.js 24 release.

```sh
npm ci
npm run dev
```

The development server uses port 3000. Imagery, models, routes, fonts and other assets are included. A WebGL 2 browser runs the 3D scene. Devices without WebGL can explore an aerial map.

```sh
npm run build
npm start
```

The production server serves the build and the shared public campus on port 3000. Set `PORT` to change it. For HTTPS hosting, forward WebSocket upgrades on `/campus-rooms` to this server. You can also serve the contents of `dist/` from a static host. The build works at a domain root or in a subdirectory. For a single downloadable file with embedded assets, run `npm run build:offline` and open `dist/aggieland.html` in a WebGL 2 browser.

## Explore

- Drag to orbit, use the + and − buttons or a mouse wheel to zoom, and right-drag or use WASD to pan. The arrow keys rotate the camera.
- Select **Fly** or press **U** to see the campus from above. Use WASD or the touch pad to fly, and look around with the mouse or a swipe. Space and Shift raise and lower the camera. The + and − buttons also adjust height. **Return** takes you back to your Aggie. Starting a class run or multiplayer race closes the flyover.
- On foot, use WASD to move at 5 m/s and hold Shift to sprint at 10.5 m/s. Push the touch pad fully forward to sprint on a phone. Drag or use the arrow keys to turn. The camera follows the student and moves closer near walls. Press **V** to switch between third person and orbit. At Kyle Field, **Exit to plaza** takes you out of the bowl. **Enter field** returns you to the turf.
- Choose **Ride a scooter** or press **E** to mount or dismount. W accelerates, S brakes and then reverses, A and D steer, and Space brakes. On touchscreens, use the movement pad and brake button. The scooter reaches 17 m/s on pavement and 10 m/s on grass.
- Open **Campus map** with **M**. Select **Entire campus**, tap a location, and choose **Walk here** or **Ride here**. Select an **AggieSpirit route** to see its alignment, stops and moving buses. Choose a named stop to explore it or **Watch bus** to follow a vehicle currently inside the map.
- Press **G** for the searchable landmark guide, **?** for controls and **F** for fullscreen. Each landmark has a linkable URL fragment such as `#academic-building`.
- Start in Afternoon for clear daylight, choose Golden hour for low sunlight across the walks, or switch to Blue hour for path lamps, lit windows and landmark entrance lighting. Open **Simulation** (T) to select Low, Medium, High, Ultra or Automatic graphics quality. Low reduces aerial texture resolution, switches off shadow maps and draws cheaper distant models. Medium, High and Ultra add grass geometry where the site plan records lawn. Quality preferences stay on the device.
- In **Simulation**, choose Everyday or **Scooter Madness**, Quiet, Normal or Busy traffic, and playback speeds from ½× to 2×. **Animate campus traffic** pauses the simulation. Player movement stays independent. Scooter Madness increases the number and speed of riders. Oriented collision boxes stop walkers, cars, buses and scooters at contact. Riders wobble, hesitate and try to move around queues.

## Play together

Enter a character name on the welcome screen, or leave it blank to use the suggested campus nickname. Selecting **Start exploring** connects players to the public campus at their chosen landmarks. Press **P** to see the roster or change your display name. One browser relays player presence, rider bells and player-to-player contacts. Each browser simulates its own traffic and buses. When that player leaves, remaining browsers elect a successor. Players can keep exploring during reconnection.

The Node server carries messages over a same-origin WebSocket. Static sites use PeerJS Cloud for discovery and WebRTC for gameplay. On Vercel, pairs that cannot establish a direct data channel exchange snapshots and acknowledged events through short-lived, same-origin HTTPS mailboxes. Set `VITE_CAMPUS_LINK=1` to enable the same fallback on a custom Vercel domain. A static site can also use the Node relay by setting `VITE_ROOM_RELAY_URL` to its `wss://…/campus-rooms` address and setting `ROOM_ORIGINS` on the server to the allowed web origins.

The campus map shows other connected Aggies by name. Nearby players appear as teal dots on the minimap. When you meet a rider within 24 m with a clear line of sight, press **Q** or tap **Challenge to race**. The other player can accept with **Q**, decline with **Z**, or let the invitation expire. After both are ready, they start side by side near Zachry, racing to the same classroom in Scooter Madness. Opponents can knock each other off their scooters. The campus host awards the win on the first confirmed arrival. Ending an active race forfeits it.

During exploration, **Traffic** or **Y** opens your local traffic presets. **J** or the **Bell** button rings the scooter bell for nearby players. **Simulation → Sound** has separate controls for effects and music. Free roam streams Jason Shaw’s “Mountain Sun.” Timed class runs switch to “Travel Light.” Nearby pedestrians react to brushes and falls with different recorded interjections. Heavier hits add a quiet, low-pitched thump.

## Campus and transit

The explorable map measures 6.4 × 8.8 km (56.32 km²). It contains all six land parcels in the OpenStreetMap Texas A&M university boundary, including West Campus and the Bush Library grounds. At street level, 352 Texas StratMap orthophotos cover the full area. The 217 tiles touching the campus parcels and their immediate surroundings resolve 19.5 cm per pixel. The other 135 resolve 39 cm. Sidewalks, parking lots, ponds, fields and streets have material boundaries from Texas A&M GIS. The overview uses a campus-wide landscape palette derived from those same boundaries. At street level, asphalt aggregate, concrete gutters, control joints and brick-edged plaza walks replace the aerial road surface. Lane markings follow street direction, use mapped lane counts where available, and break for junctions and crossings.

The base campus survey contains 4,529 mapped building footprints, including 331 additional structures from university GIS. For 190 buildings, exterior geometry comes from the university’s archived SketchUp campus scene. Other buildings use lidar-derived roof shapes or simpler extrusions. Windows, doors, exterior finishes and evening lighting are reconstructed. Window reflections, water highlights and tree shade respond to the selected sky. High and Ultra also reflect nearby architecture and trees in mapped ponds. Shoreline plantings follow the banks. The regional terrain uses a 32 m USGS elevation grid and survey-derived tree crowns. The source surveys span multiple years.

Ordinary buildings use distinct facades for stone halls, brick buildings, glass offices, parking decks and small buildings. Window rows share a single elevation around each building on sloping ground. Mapped building uses guide the residential roofs, storefronts and workshop doors around College Station. Where elevation drawings are unavailable, these details are inferred.

At street level the player and nearby students use articulated limbs, fitted clothing and modeled backpacks. Scooter riders reach the grips as they steer. Vehicles, benches and lamps have separate modeled components. Buildings use reconstructed window bays, with relief shading on High and Ultra. CC0 surface scans and credits are listed in `public/data/sources.txt`. To regenerate the included material maps, run `python scripts/prepare-materials.py` with Pillow and NumPy installed.

Along the mapped sections of University Drive and University Drive East, 211 building footprints within 130 m of the road have reconstructed exteriors, including 75 footprints added to the base map. The storefronts, apartments, campus buildings and parking garages use OpenStreetMap and City of College Station geometry. Heights use mapped measurements where available. Facade details and missing heights are estimated.

The landmark guide includes the Taco Bell Dumpster behind 731 University Drive. Cross University Drive from Zachry to explore the Taco Bell and McDonald’s frontages, or start at the dumpster via the guide. The scene models outdoor spaces. Buildings, water and the map perimeter constrain movement. Mapped bridges and covered passages provide crossings.

Farther along University Drive, the timber porch of the Dixie Chicken and the brick wall of the Dry Bean frame Bottle Cap Alley. Both ends of the alley are open. The storefront and bottle-cap textures are drawn for the simulator. [Dixie Chicken exterior photograph](https://www.dixiechicken.com/wp-content/uploads/2025/12/Dixie-Chicken-2026.jpg) · [Bottle Cap Alley photographs](https://www.atlasobscura.com/places/bottle-cap-alley)

On West Campus, the George H. W. Bush Presidential Library and Museum has a modeled limestone entrance, glazed rotunda frontage, and flag-lined fountain plaza. A short walk north leads to a stylized interpretation of Veryl Goodnight’s five-horse sculpture, *The Day the Wall Came Down*. All four destinations have their own guide entry, map pin and street-level starting point. [Library exterior photograph](https://commons.wikimedia.org/wiki/File:George_Bush_Presidential_Library.jpg) · [Sculptor’s reference photographs](https://verylgoodnight.com/the-day-the-wall-came-down/)

Cars, scooter riders and pedestrians follow a network of 6,824 mapped road and path sections. Cars follow one-way rules and respond to signals and queues. The simulator runs 38 buses on 18 regular AggieSpirit routes, including the seven on-campus routes in the source dataset. Route identities and stops draw on a Texas A&M GIS project and OpenStreetMap transit records. Buses follow the mapped streets, slow for stops and dwell at platforms. Roadside STOP and YIELD signs face the approaches they control. The signal heads, cars and buses share a local green, amber and all-red cycle. Parallel pedestrian crossings follow the same cycle. Stop lines mark where to wait during a class run. Signal timing, vehicle positions, traffic density and departure intervals are simulated. Commuter buses continue their circuits beyond the explorable area.

## Data and rendering

Coordinates are metres east and south of NAD83 / UTM 14N (754800, 3389800), with heights relative to 100 m elevation. Baked data lives in `public/data/`. The atlas, route simulation and navigation use the same coordinates. Landmark presets live in `src/places.js`.

The renderer streams a sliding four-tile color and surface atlas near the player. Automatic quality on phones uses up to 1,024 pixels per tile. Desktop high quality uses up to 2,048. The low-altitude material blends into the overview imagery at a distance. Nearby trees switch to branching 3D geometry. Buildings, vehicles and street fixtures use separate detail budgets.

To regenerate reference assets, run `python scripts/fetch-campus-reference.py CACHE` to download the university feature layers and architectural scene. With NumPy, SciPy, Pillow, Shapely, pyproj and laspy with LAZ support installed, run the following commands from the repository root. Supply the OSM and USGS lidar inputs described in the preparation scripts.

```sh
python scripts/prepare-campus-detail.py CACHE/surfaces OSM_WAYS_DIRECTORY LIDAR_DIRECTORY
python scripts/prepare-structures.py CACHE/structures
python scripts/prepare-university-drive.py OSM_WAYS_DIRECTORY
python scripts/prepare-district-uses.py OSM_WAYS_DIRECTORY
python scripts/prepare-traffic-controls.py OSM_WAYS_DIRECTORY  # requires GDAL Python bindings
node scripts/prepare-roadside.mjs CACHE/surfaces/Streets.json
python scripts/prepare-photography.py
python scripts/prepare-landscape.py CACHE/surfaces
```

## Credits

Map data © OpenStreetMap contributors, under the Open Database License. Imagery comes from Texas StratMap, the City of College Station and USDA NAIP. Terrain, rooftops and tree crowns use USGS 3DEP. Building models and campus site plans draw on Texas A&M’s published GIS collections. This is an independent campus project. Font licenses are in `public/fonts/`. [Map and transit sources](public/data/sources.txt)

## Class change

Select **Run to class** and choose **Normal**, **Busy**, or **Scooter Madness**. Route and traffic preparation happen behind a three-beat countdown. The target clock starts when “Go!” appears. Reaching the classroom completes the run at any time and score. Each run sets traffic on that player’s device and restores their exploration settings when it ends. The HUD names the course and its classroom or teaching building. Three runs pair archived classroom assignments into a fictional day. Other practice runs include an Academic Building seminar and an Evans Library workshop. Walking into the entrance marker opens a representative 3D classroom with the course on the board. On the results screen, **Run to next class** starts the displayed lesson from the building you just reached.

Follow the gold line. Walk to the street, mount the scooter, make a full stop at mapped signs and dismount for the final approach. The top-right counter records traffic violations. Rolling a stop deducts 15 points. Riding three metres on a sidewalk earns five arcade points once per continuous visit, with at least 15 seconds between awards. After the bell the clock shows how late you are. The minimap guides you to a green arrival ring. A crash costs travel time. The player gets up and can remount. Kick on foot with **K** or the **Kick** button. Knocking down a new NPC adds 10 points for a kick or 5 for a collision. The run starts at 100 points and bonuses can take it higher. Free roam keeps its own score for the session. The celebration shows your score, travel time, early or late arrival, unique knockdowns, falls, sidewalk bonuses and violations.

Lecture and lab assignments come from the [MATH 311 course page](https://people.tamu.edu/~yvorobets/MATH311-2024C/MATH311-504.html), [MATH 304 course page](https://people.tamu.edu/~yvorobets/MATH304/MATH304-508.html), [Spring 2022 CSCE 312 syllabus](https://people.engr.tamu.edu/djimenez/classes/312-Spring22/syllabus.html) and [Fall 2023 CSCE 312 syllabus](https://people.engr.tamu.edu/djimenez/classes/312/syllabus.html). The challenge routes use campus streets. TAMU also permits designated micromobility lanes and paths under its sidewalk restriction effective January 1, 2027. [TAMU micromobility regulations](https://transport.tamu.edu/Alternative/bicycles/regulations.aspx)
