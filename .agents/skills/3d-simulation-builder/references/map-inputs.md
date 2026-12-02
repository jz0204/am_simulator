# Coordinate, cache and update map inputs

Resolve `boundary: auto` from the user's place name and locality. An explicit polygon also works. Keep a margin around the work area for roads, courtyard rings, elevational continuity and neighboring tiles. Use a suitable local metric projection, a documented scene origin and consistent horizontal and vertical units. Store source coordinates or the transformation needed to recover them. [Place settings](../assets/place.example.json) · [Source discovery](outdoor-data.md)

Use the same ground-height interpolation for character collision, street furniture and visible terrain. Keep bridge elevation separately. Distinguish roof elevation from height above ground and relative layer order from measured clearance. Record estimates. Use field observations and source constraints for decisions that open or block a passage.

## Build once, reuse at three scales

- **Across places.** Cache regional extracts and provider tiles by source and version. Two nearby towns can use one extract and any overlapping terrain tiles. Store licensed reusable models and materials independently of a place's layout.
- **Between releases.** Assign stable feature IDs using the source namespace and a persistent object identifier. Where sources lack native stable IDs, retain the import mapping. Keep local corrections to heights, arcades, access and material alongside the source, keyed by that ID. Dense draw-array positions may change between builds.
- **Within a place.** Key generated assets by input revision, area, generator and settings. Maintain dependencies on spatial chunks, neighboring edges and shared prototypes. Moving or removing a building affects its old and new footprint. Editing a shared material affects its users. A bridge update may change reachability far beyond the geometry rebuilt.

Publish a small versioned manifest that points to per-chunk assets and shared resources. Viewers reuse immutable content across releases. For a new town, the main new inputs are its geographic boundary, local evidence and visual identity.
