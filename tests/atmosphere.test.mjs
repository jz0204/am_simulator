import assert from "node:assert/strict";
import test from "node:test";
import { atmosphere, blendAtmosphere, skies, weathers } from "../src/daylight.js";

test("every weather works at every time of day", () => {
  for (const time of Object.keys(skies))
    for (const weather of Object.keys(weathers)) {
      const air = atmosphere(time, weather);
      for (const [key, value] of Object.entries(air))
        if (typeof value === "number") assert.ok(Number.isFinite(value), `${time} ${weather} ${key}`);
      assert.ok(Math.abs(air.dir.length() - 1) < 1e-6);
    }
});

test("clouds dim the sun, and a change of weather passes through the middle", () => {
  const clear = atmosphere("Afternoon", "Clear"),
    rain = atmosphere("Afternoon", "Rain");
  assert.ok(rain.strength < clear.strength * 0.2);
  assert.ok(rain.rain > 0 && clear.rain === 0 && rain.wet === 1);
  const between = blendAtmosphere(clear, rain, 0.5);
  assert.ok(between.strength < clear.strength && between.strength > rain.strength);
  const arrived = blendAtmosphere(clear, rain, 1);
  assert.ok(Math.abs(arrived.fogDensity - rain.fogDensity) < 1e-9);
  // Presets are shared, so blending must leave them untouched.
  assert.equal(atmosphere("Afternoon", "Clear").strength, clear.strength);
});
