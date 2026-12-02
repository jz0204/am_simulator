# Serve the outdoor game

## Startup and streaming

Publish the same game program for every place. Keep coordinate origin, spawn, resource variants, shared assets, chunk bounds and coarse cross-chunk links in a small versioned manifest. Load spawn ground, nearby collision and essential visuals first. Wire the actual controls and camera for keyboard and touch. The loading view can become playable as soon as the player can stand and move safely.

Load neighboring collision around the player in every direction. Predict a little farther ahead at riding speed and request nearby visual detail after essential surfaces. Reuse shared materials and release distant chunks under a memory budget. Keep the current ground resident while its successor is loading. A client changing direction should still have somewhere to stand. Show a recoverable loading state when required data fails. [Rendering and loading diagnostics](visual-performance.md)

## Shared play when requested

Use the project's service or an explicitly configured service. Players entering a compatible version of the same place join one logical public world by default. Chunks organize streaming and nearby subscriptions. Cross-boundary neighbors remain visible to each other. Clients get the static map once and exchange nearby player transforms, actions and shared events.

Decorative pedestrians and traffic can follow local walking surfaces and lanes with distance-dependent visual updates. Use one authority for interactive vehicles, traffic controls and actors that can block players. Distant traffic may use schedules or coarse state. Keep gameplay and authority independent of the graphics setting.

## Release

- Launch from the normal player entry. Verify real movement, touch controls where available, outdoor connections and a chunk crossing. For shared play, verify two clients can meet and cross a chunk boundary together. Describe which modes were exercised.
- Check cold time to first movement, startup bytes and frame pacing on named device classes. Measure the delivered asset variants, not the source art. Label emulated or unmeasured hardware. [Render acceptance](visual-performance.md)
- Upload immutable assets first and switch the manifest after its references are available. Keep older assets available to active clients. Without a selected and authorized host, give the user a portable static build and its actual local launch method.
- Track known geographic gaps separately from broken routes. If a previously functioning outdoor passage or a required asset fails, retain the last playable release until the candidate passes. Partial first builds can be delivered with their actual accessible extent.
