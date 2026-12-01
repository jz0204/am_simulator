# Aggieland Campus Simulator

Explore Texas A&M in College Station on foot, on a scooter, or from above. Start at Kyle Field, travel to a landmark, or choose any outdoor point in the campus atlas. Streets, sidewalks and bus routes use mapped geographic coordinates.

## Run

Use Node.js 22.12+ or a current Node.js 24 release.

```sh
npm ci
npm run dev
```

The development server uses port 3000. Imagery, models, routes, fonts and other assets are included. A WebGL 2 browser runs the 3D scene. Devices without WebGL can explore an aerial map.

```sh
npm run build
npm run preview
```

Serve the contents of `dist/` from a static host. The build works at a domain root or in a subdirectory. For a single downloadable file with embedded assets, run `npm run build:offline` and open `dist/aggieland.html` in a WebGL 2 browser.

## Explore

- Drag to orbit, scroll or pinch to zoom, and right-drag or use WASD to pan. The arrow keys rotate the camera.
- Choose **Explore on foot** or press **V**. Use WASD to walk, hold Shift to run, and drag or use the arrow keys to look. At Kyle Field, **Exit to plaza** takes you out of the bowl. **Enter field** returns you to the turf.
- Choose **Ride a scooter** or press **E** to mount or dismount. W accelerates, S brakes and then reverses, A and D steer, and Space brakes. On touchscreens, use the movement pad and brake button. The scooter slows on grass.
- Open **Campus map** with **M**. Select **Entire campus**, tap a location, and choose **Walk here** or **Ride here**. Select an **AggieSpirit route** to see its alignment, stops and moving buses. Choose a named stop to explore it or **Watch bus** to follow a vehicle currently inside the map.
- Press **G** for the searchable landmark guide, **?** for controls and **F** for fullscreen. Each landmark has a linkable URL fragment such as `#academic-building`.
- Choose a lighting preset for a different time of day. **Controls → Render quality** adjusts aerial detail and shadows. Automatic adjusts rendering resolution during touchscreen movement and sharpens the image at rest. **Animate campus traffic** pauses or resumes traffic. Animation also pauses when the tab is hidden.

## Campus and transit

The explorable map measures 6.4 × 8.8 km (56.32 km²). It contains all six land parcels in the OpenStreetMap Texas A&M university boundary, including West Campus and the Bush Library grounds. The 3.2 × 3.2 km central area uses 2024 USDA imagery resampled to 62.5 cm, surveyed rooftops and lidar-derived vegetation. Beyond it, the model uses National Map NAIP aerials resampled to 1.56 m, a 32 m USGS elevation grid, lidar-derived tree crowns and additional mapped buildings. Building heights outside the core use available map tags and estimates. Landmark architecture, traffic, street-level materials and people are reconstructed.

The nine landmark destinations are Kyle Field, the Academic Building, Albritton Bell Tower, Aggie Park, the Memorial Student Center, the Century Tree, Bonfire Memorial, Reed Arena and the Zachry Engineering Education Complex. The scene models outdoor spaces. Buildings, water and the map perimeter constrain movement. Mapped bridges and covered passages provide crossings.

Cars, scooter riders and pedestrians follow a network of 6,824 mapped road and path sections. Cars follow one-way rules and respond to signals and queues. The simulator runs 38 buses on 18 regular AggieSpirit routes, including the seven on-campus routes in the source dataset. Route identities and stops draw on a Texas A&M GIS project and OpenStreetMap transit records. Buses follow the mapped streets, slow for stops and dwell at platforms. Vehicle positions, traffic density and departure intervals are simulated. Commuter buses continue their circuits beyond the explorable area.

## Data and rendering

Coordinates are metres east and south of NAD83 / UTM 14N (754800, 3389800), with heights relative to 100 m elevation. Baked data lives in `public/data/`. The atlas, route simulation and navigation use the same coordinates. Landmark presets live in `src/places.js`.

The renderer streams the nearest detailed aerial tiles and releases distant geometry. Automatic on phones loads up to three detailed aerial tiles at a time. Nearby buildings, trees, street surfaces and instanced traffic have separate detail budgets. Pausing campus activity lets the renderer sleep once the camera settles.

## Credits

Map data © OpenStreetMap contributors, under the Open Database License. Imagery and elevations come from USDA NAIP and USGS 3DEP. This is an independent campus project. Font licenses are in `public/fonts/`. [Map and transit sources](public/data/sources.txt)
