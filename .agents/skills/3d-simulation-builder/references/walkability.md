# Verify continuous outdoor access

Start with the full support surfaces allowed by the place's access policy. Include public courtyards, plazas, paved areas, usable road edges and lawns where walking is permitted. Remove water, fences, walls, restricted areas and drops the player cannot traverse. Apply the real controller's width, height, step and slope limits. Building facades finish at exterior landings. A marked indoor-only connection is outside this map's walking scope.

The player moves freely on collision surfaces. Pedestrian navigation can use the same geometry. A vehicle lane graph controls vehicle travel. Keep each outdoor height layer distinct.

| Example | Expected player behavior |
|---|---|
| A plaza has one path drawn down its middle | Cross diagonally through its open surface and walk around mapped planters. |
| A footbridge spans a public path | Walk above and below. Switch height only at mapped steps, ramps or other supported connections. |
| A building overhang spans an outdoor arcade | Preserve its ground-level opening and head clearance. |
| A courtyard is surrounded by buildings | Connect a verified outdoor gate or arcade. Record an indoor-only approach as outside the outdoor scope. |
| A sidewalk crosses a chunk seam | Both chunks agree on elevation and the shared edge. Neighboring collision arrives before the player reaches it. |

## Check the final exported world

1. Build expected outdoor areas and connections **from source evidence**, independently of the navigation export. Include area interiors, bridge ends, curb ramps, gates and chunk boundaries. A plaza entirely omitted by the generator must still appear in the expected set.
2. Traverse the final surfaces from a real in-game spawn or available entrance. Check expected area and connectivity at each physical level. For separate areas record the real entry or transport the player can use. A temporary test spawn is only a diagnostic.
3. Exercise the actual player controller across a seam and through the narrow, sloped and vertically separated connections. Walk away from the mapped centerline and move while visual detail levels switch.
4. Repair same-level seams or overbroad collision shapes when geographic evidence supports the connection. Check the affected area again. Changes to the only bridge linking two areas require another reachability calculation from the real entry point.

Record the location, height layer, source feature and reason for each gap. Distinguish a known restriction, incomplete geographic evidence and a generation defect. A graphics preset may change decoration and shading. Movement dimensions, collision, navigation and shared gameplay must remain consistent.
