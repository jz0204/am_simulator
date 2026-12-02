---
name: 3d-simulation-builder
description: Build or update a freely walkable outdoor 3D browser game for a real campus, neighborhood or town. Use for place-based map acquisition, procedural buildings, exterior walkability, streaming, or improving visual quality within a desktop or mobile frame budget. 支持真实地点室外自由探索建模与游戏画质、性能优化。
---

# 3D Simulation Builder

Deliver an outdoor world that a visitor can explore freely from a normal game entry point. Plazas, accessible lawns, courtyards with an outdoor entrance, bridge decks and passages below them count as playable space. Buildings end at their exterior walls and accessible landings. Answer in the user's language. [Installation and first request / 安装与使用](README.md)

## Start from the user's place and environment

- A place name plus locality, or a supplied boundary polygon, is sufficient to begin. Resolve an unambiguous name automatically. Ask once at the start if two places match or if an access decision materially changes the result. Pick ordinary buildings, landmarks, spawn points and map partitions automatically.
- Accept an empty working directory. Put the game and its data in the user's chosen workspace. Resolve this skill's own references relative to its installed folder. For an existing game, use its normal renderer, controller, asset formats and build commands. For a new web game, Python for offline geodata and Three.js for rendering are portable defaults.
- Fill the place from the user's request. The blank template also accepts a GeoJSON boundary in the project. The defaults provide outdoor walking, automatic graphics, desktop and touch controls, and local delivery. Keep an existing multiplayer mode when requested. [Place template](assets/place.example.json)
- For an explanation, answer in chat. For a graphics-only request, start with the running scene and the rendering guide. Fetch geographic data only when the requested change needs it. [Visual quality and performance](references/visual-performance.md)

## Build and deliver

1. **Select data for this location.** Reuse suitable inputs already provided. Resolve regional sources from the boundary, cache source versions, project into local metres and preserve feature identity, access and vertical relationships. [Data acquisition](references/outdoor-data.md) · [Updates and shared inputs](references/map-inputs.md)
2. **Build the walkable surface before the artwork.** Derive expected outdoor areas from land use, obstacles, access and separate height levels. Build collision and navigation, then check what the real controller can reach. [Outdoor walkability](references/walkability.md)
3. **Give the place its own appearance.** Build ordinary exteriors from real footprints and shared local archetypes. Spend individual modeling work on distinctive silhouettes and places seen at walking height. [Buildings and streets](references/scene.md)
4. **Set the rendering budget and preserve the cues players use.** Choose a frame target for the device. Prepare near and far assets, batch repeated objects per visible area, and stream appropriately sized textures. Adapt quality to the measured bottleneck. Keep walkable geometry and shared gameplay consistent across graphics tiers. [Rendering guide](references/visual-performance.md) · [Starting presets](assets/render-presets.json)
5. **Package for play.** Version shared assets and spatial chunks. Load spawn terrain and collision first. Add traffic and multiplayer according to the requested game. Run the normal entry point, verify outdoor movement and a representative render workload, and give the user the actual play link or launch command. Publish only to a destination authorized for this task. [Runtime and delivery](references/delivery.md)

On updates, rebuild changed features and their dependent chunks. Recalculate reachability beyond those chunks when a bridge or passage changes. Report missing geographic evidence and the device or renderer actually checked. Graphics targets are design settings until measured in the built game.
