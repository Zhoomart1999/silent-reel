/**
 * Unit tests for src/render/intertitleRenderer.ts
 *
 * Uses a mock CanvasRenderingContext2D (plain object with vi.fn() methods) so
 * the tests run in jsdom without a real canvas.
 *
 * Tasks 19.1–19.4 — Requirements 9.1, 9.2, 9.4, 9.7
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderIntertitle } from "@render/intertitleRenderer.js";
import type { IntertitleCard } from "@core/types.js";

// ---------------------------------------------------------------------------
// Mock canvas context
// ---------------------------------------------------------------------------

type CallRecord = { method: string; args: unknown[] };

function makeMockCtx(): CanvasRenderingContext2D & { calls: CallRecord[] } {
  const calls: CallRecord[] = [];

  const record =
    (method: string) =>
    (...args: unknown[]) => {
      calls.push({ method, args });
    };

  const state: Record<string, unknown> = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
  };

  const ctx = new Proxy(
    {
      calls,
      fillRect: record("fillRect"),
      strokeRect: record("strokeRect"),
      fillText: record("fillText"),
      beginPath: record("beginPath"),
      moveTo: record("moveTo"),
      lineTo: record("lineTo"),
      closePath: record("closePath"),
      fill: record("fill"),
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      measureText: (_: string) => ({ width: 0 } as TextMetrics),
    },
    {
      get(target, prop) {
        if (prop in target) return target[prop as keyof typeof target];
        if (typeof prop === "string" && prop in state) return state[prop];
        return undefined;
      },
      set(_target, prop, value) {
        // Record property sets that matter to the tests.
        if (
          prop === "fillStyle" ||
          prop === "strokeStyle" ||
          prop === "lineWidth" ||
          prop === "font" ||
          prop === "textAlign" ||
          prop === "textBaseline"
        ) {
          calls.push({ method: `set:${String(prop)}`, args: [value] });
          state[prop as string] = value;
        }
        return true;
      },
    },
  ) as CanvasRenderingContext2D & { calls: CallRecord[] };

  return ctx;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCard(text: string): IntertitleCard {
  return {
    id: "test-id",
    words: text.trim() === "" ? [] : [{ text, startTime: 0, endTime: 1 }],
    text,
    startTime: 0,
    durationSeconds: 2,
  };
}

function methodCalls(calls: CallRecord[], method: string) {
  return calls.filter((c) => c.method === method);
}

function setPropCalls(calls: CallRecord[], prop: string) {
  return calls.filter((c) => c.method === `set:${prop}`);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("renderIntertitle — unit tests", () => {
  let ctx: CanvasRenderingContext2D & { calls: CallRecord[] };

  beforeEach(() => {
    ctx = makeMockCtx();
    vi.clearAllMocks();
  });

  // 19.1 — black background painted before any stroke
  it("19.1 fillRect with black (#000000) is called before any strokeRect", () => {
    renderIntertitle(ctx, makeCard("Hello world"), 1080, 1920);

    const calls = ctx.calls;

    // Find the first fillRect that is a full-canvas background fill
    const firstFillRectIdx = calls.findIndex((c) => c.method === "fillRect");
    const firstStrokeRectIdx = calls.findIndex((c) => c.method === "strokeRect");

    expect(firstFillRectIdx).toBeGreaterThanOrEqual(0);
    expect(firstStrokeRectIdx).toBeGreaterThanOrEqual(0);
    expect(firstFillRectIdx).toBeLessThan(firstStrokeRectIdx);

    // The fillStyle before that fillRect must be black
    const fillStylesBefore = setPropCalls(
      calls.slice(0, firstFillRectIdx + 1),
      "fillStyle",
    );
    const lastFillStyle = fillStylesBefore.at(-1);
    expect(lastFillStyle?.args[0]).toBe("#000000");
  });

  // 19.2 — double border (at least two strokeRect calls)
  it("19.2 strokeRect is called at least twice (double border)", () => {
    renderIntertitle(ctx, makeCard("Test card"), 1080, 1920);
    const strokeCalls = methodCalls(ctx.calls, "strokeRect");
    expect(strokeCalls.length).toBeGreaterThanOrEqual(2);
  });

  // 19.3 — fillStyle set to cream before fillText for non-empty card
  it("19.3 fillStyle is set to #efe6d2 before fillText for a non-empty card", () => {
    renderIntertitle(ctx, makeCard("Hello"), 1080, 1920);

    const calls = ctx.calls;
    const fillTextIdx = calls.findIndex((c) => c.method === "fillText");
    expect(fillTextIdx).toBeGreaterThanOrEqual(0);

    // The last fillStyle set before fillText must be cream
    const fillStylesBefore = setPropCalls(calls.slice(0, fillTextIdx), "fillStyle");
    const lastFillStyle = fillStylesBefore.at(-1);
    expect(lastFillStyle?.args[0]).toBe("#efe6d2");
  });

  // 19.4 — no fillText when card.text is empty
  it("19.4 fillText is NOT called when card.text is empty", () => {
    renderIntertitle(ctx, makeCard(""), 1080, 1920);
    const fillTextCalls = methodCalls(ctx.calls, "fillText");
    expect(fillTextCalls).toHaveLength(0);
  });

  // Extra: empty card still draws the frame (strokeRect called)
  it("empty card still renders the double border frame", () => {
    renderIntertitle(ctx, makeCard(""), 1080, 1920);
    const strokeCalls = methodCalls(ctx.calls, "strokeRect");
    expect(strokeCalls.length).toBeGreaterThanOrEqual(2);
  });
});
