# Long Drift

One unbroken flight for a VR headset or a flat screen: the real Columbia River Gorge, a summit meadow, the Oregon coast, a reef and the deep sea, single cells, orbit and deep space. Static files, no build step: serve over https and open in the headset browser. Round one is kept in `/v1`.

- Right pinch or trigger: next sound. Hold it for a second, or press grip: next place, through its crossing.
- Hold the left pinch and move that hand: steer.
- Leave VR: look down at your lap and choose Exit VR, hold both pinches for two seconds, or hold B or Y.
- `?q=0.3` to `?q=1` sets the amount of detail.
- `geo.js` streams real terrain (USGS photos, AWS Terrain Tiles) for any latitude, longitude and heading. `world.js` is the route. `sound.js` plays the files in `audio/`, which `bake/bake.py` renders from `bake/synth.js`. `kit.js` holds shared shaders.

Image and model credits are in the page under Credits. Uses three.js (see THREE-LICENSE.txt).
