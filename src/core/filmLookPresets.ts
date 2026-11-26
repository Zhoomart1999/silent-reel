/**
 * Named FilmLook presets.
 *
 * Values are sourced from the design specification (design.md).
 * All numeric fields are in [0.0, 1.0].
 *
 * Task 20 — Requirement 10.9
 */

import type { FilmLook } from "./types.js";

export const FILM_LOOK_PRESETS: Record<string, FilmLook> = {
  "Classic Sepia": {
    name: "Classic Sepia",
    colorMode: "sepia",
    grainIntensity: 0.65,
    scratchDensity: 0.4,
    gateWeaveAmplitude: 0.3,
    flickerStrength: 0.4,
    vignetteRadius: 0.7,
  },
  "Nitrate BW": {
    name: "Nitrate BW",
    colorMode: "bw",
    grainIntensity: 0.5,
    scratchDensity: 0.15,
    gateWeaveAmplitude: 0.15,
    flickerStrength: 0.25,
    vignetteRadius: 0.6,
  },
};
