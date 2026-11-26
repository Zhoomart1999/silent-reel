/**
 * renderIntertitle — draws an Art Deco silent-film intertitle card onto a
 * CanvasRenderingContext2D.
 *
 * Drawing order:
 *   1. Black background
 *   2. Outer gold border (strokeRect, lineWidth 3, inset 24 px)
 *   3. Inner gold border (strokeRect, lineWidth 1, inset 32 px)
 *   4. Diamond corner ornaments at outer-border corners
 *   5. Text (Cormorant Garamond, cream colour) — skipped when card.text is empty
 */

import type { IntertitleCard } from "@core/types.js";

const OUTER_INSET = 24;
const INNER_INSET = 32;
const DIAMOND_HALF = 5; // half of the 10×10 ornament
const GOLD = "#b8913f";
const CREAM = "#efe6d2";
const BLACK = "#000000";
const FONT_FAMILY = "'Cormorant Garamond', 'Cormorant', serif";

// ---------------------------------------------------------------------------
// Corner ornament
// ---------------------------------------------------------------------------

/**
 * Draw a 10×10 diamond ornament centred at (cx, cy).
 */
function drawDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - DIAMOND_HALF); // top
  ctx.lineTo(cx + DIAMOND_HALF, cy); // right
  ctx.lineTo(cx, cy + DIAMOND_HALF); // bottom
  ctx.lineTo(cx - DIAMOND_HALF, cy); // left
  ctx.closePath();
  ctx.fill();
}

// ---------------------------------------------------------------------------
// Word-wrap helper
// ---------------------------------------------------------------------------

/**
 * Break text into lines such that each line fits within maxWidth pixels.
 * Falls back to returning the whole text as a single line if it already fits.
 */
function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current.length === 0 ? word : `${current} ${word}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current.length > 0) lines.push(current);
      current = word;
    }
  }
  if (current.length > 0) lines.push(current);

  return lines.length > 0 ? lines : [""];
}

// ---------------------------------------------------------------------------
// Main render function
// ---------------------------------------------------------------------------

/**
 * Render an intertitle card onto the given 2D canvas context.
 *
 * @param ctx    - CanvasRenderingContext2D for a canvas of size width × height.
 * @param card   - The IntertitleCard to render.
 * @param width  - Canvas width in CSS/logical pixels.
 * @param height - Canvas height in CSS/logical pixels.
 */
export function renderIntertitle(
  ctx: CanvasRenderingContext2D,
  card: IntertitleCard,
  width: number,
  height: number,
): void {
  // 1. Black background
  ctx.fillStyle = BLACK;
  ctx.fillRect(0, 0, width, height);

  // 2. Outer gold border — inset 24 px, lineWidth 3
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.strokeRect(
    OUTER_INSET,
    OUTER_INSET,
    width - OUTER_INSET * 2,
    height - OUTER_INSET * 2,
  );

  // 3. Inner gold border — inset 32 px, lineWidth 1
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1;
  ctx.strokeRect(
    INNER_INSET,
    INNER_INSET,
    width - INNER_INSET * 2,
    height - INNER_INSET * 2,
  );

  // 4. Diamond ornaments at outer-border corners
  ctx.fillStyle = GOLD;
  drawDiamond(ctx, OUTER_INSET, OUTER_INSET);                       // top-left
  drawDiamond(ctx, width - OUTER_INSET, OUTER_INSET);               // top-right
  drawDiamond(ctx, OUTER_INSET, height - OUTER_INSET);              // bottom-left
  drawDiamond(ctx, width - OUTER_INSET, height - OUTER_INSET);      // bottom-right

  // 5. Text — skip entirely for empty cards
  if (card.text.trim() === "") {
    return;
  }

  const fontSize = Math.min(width, height) * 0.07;
  ctx.font = `${fontSize.toFixed(1)}px ${FONT_FAMILY}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const textMaxWidth = width - 80;
  const lines = wrapText(ctx, card.text, textMaxWidth);
  const lineHeight = fontSize * 1.4;
  const totalBlockHeight = lines.length * lineHeight;

  // Centre text block vertically within the inner frame.
  const innerTop = INNER_INSET;
  const innerHeight = height - INNER_INSET * 2;
  const startY = innerTop + (innerHeight - totalBlockHeight) / 2 + lineHeight / 2;

  ctx.fillStyle = CREAM;
  lines.forEach((line, i) => {
    ctx.fillText(line, width / 2, startY + i * lineHeight);
  });
}
