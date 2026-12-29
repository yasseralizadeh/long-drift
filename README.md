# Long Drift

One unbroken flight for a VR headset or a flat screen: the real Columbia River Gorge, a summit meadow, the Oregon coast, a reef and the deep sea at true depths and sizes, living cells, a turn around the Earth, the solar system, then galaxies faster than light. You can leave the route at any time and fly to any place on Earth. Static files, no build step: serve over https and open in the headset browser. Earlier rounds are kept in `/v1` and `/v2`.

In the headset:

- Move your hands as if swimming. Push right to turn left, push left to turn right, push down to rise, push up to sink, pull back to go forward.
- Pinch: next music. Hold the right pinch: next place, or rejoin the trip.
- Leave VR: look down at your lap and choose Exit VR, hold both pinches for two seconds, or hold B or Y.

On a flat screen: drag to look, arrow keys fly, E rises, Q sinks, N is the next place. `?q=0.3` to `?q=1` sets the amount of detail.

- `earth.js` streams the whole globe (USGS and Sentinel-2 imagery, AWS Terrain Tiles). `globe.js` holds the Gorge, sea surface, clouds, sun, moon and night. `sea.js`, `micro.js` and `space.js` are the other scenes. `main.js` is the route, swimming and menus. `sound.js` plays `audio/`, rendered by `bake/pieces.py`.

Image, music and sample credits are in the page under Credits. Uses three.js (see THREE-LICENSE.txt).
