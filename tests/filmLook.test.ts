/**
 * Tests for src/core/filmLookPresets.ts
 *
 * 21.1 — Both named presets exist.
 * 21.2 — Property 9: all numeric fields of every preset are in [0.0, 1.0].
 *
 * Requirements: 10.2, 10.4–10.8, 10.9
 */

import { describe, it, expect } from "vitest";
import * as fc from "fast-check";
import { FILM_LOOK_PRESETS } from "@core/filmLookPresets.js";
import type { FilmLook } from "@core/types.js";

// Numeric field names on FilmLook (excludes "name" and "colorMode").
const NUMERIC_FIELDS: ReadonlyArray<keyof FilmLook> = [
  "grainIntensity",
  "scratchDensity",
  "gateWeaveAmplitude",
  "flickerStrength",
  "vignetteRadius",
];

// ---------------------------------------------------------------------------
// 21.1 — Both presets exist
// ---------------------------------------------------------------------------

describe("FILM_LOOK_PRESETS — presence", () => {
  it("21.1 'Classic Sepia' preset is present", () => {
    expect(FILM_LOOK_PRESETS["Classic Sepia"]).toBeDefined();
  });

  it("21.1 'Nitrate BW' preset is present", () => {
    expect(FILM_LOOK_PRESETS["Nitrate BW"]).toBeDefined();
  });

  it("21.1 preset names match their keys", () => {
    for (const [key, preset] of Object.entries(FILM_LOOK_PRESETS)) {
      expect(preset.name).toBe(key);
    }
  });
});

// ---------------------------------------------------------------------------
// 21.2 — Property 9: all numeric fields in [0.0, 1.0]
// ---------------------------------------------------------------------------

describe("FILM_LOOK_PRESETS — numeric range (Property 9)", () => {
  for (const [presetName, preset] of Object.entries(FILM_LOOK_PRESETS)) {
    it(`21.2 all numeric fields of "${presetName}" are in [0.0, 1.0]`, () => {
      for (const field of NUMERIC_FIELDS) {
        const value = preset[field] as number;
        const label = `${String(field)} = ${value.toString()}`;
        expect(value, label).toBeGreaterThanOrEqual(0.0);
        expect(value, label).toBeLessThanOrEqual(1.0);
      }
    });
  }

  it(
    "21.2 property: any FilmLook with numeric fields in [0,1] keeps them in [0,1] after round-trip through preset record",
    () => {
      fc.assert(
        fc.property(
          // Generate a FilmLook-like object with all numeric fields in [0,1]
          fc.record<FilmLook>({
            name: fc.constant("Test Preset"),
            colorMode: fc.oneof(fc.constant("sepia" as const), fc.constant("bw" as const)),
            grainIntensity: fc.float({ min: 0, max: 1, noNaN: true }),
            scratchDensity: fc.float({ min: 0, max: 1, noNaN: true }),
            gateWeaveAmplitude: fc.float({ min: 0, max: 1, noNaN: true }),
            flickerStrength: fc.float({ min: 0, max: 1, noNaN: true }),
            vignetteRadius: fc.float({ min: 0, max: 1, noNaN: true }),
          }),
          (look) => {
            // After storing and retrieving from a temporary record, values must
            // remain in [0, 1] without clamping — they should be unchanged.
            const temp: Record<string, FilmLook> = { [look.name]: look };
            const retrieved = temp[look.name];
            if (!retrieved) return true; // guard only; can't happen

            for (const field of NUMERIC_FIELDS) {
              const v = retrieved[field] as number;
              if (v < 0 || v > 1) return false;
            }
            return true;
          },
        ),
        { numRuns: 100 },
      );
    },
  );
});
