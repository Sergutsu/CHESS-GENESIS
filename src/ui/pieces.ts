// ============================================================================
//  CHESS GENESIS — Custom SVG Staunton pieces with Baroque sculptural
//  elegance. White: carved ivory #FAF3E3 / espresso ink #231710.
//  Black: polished ebony #1D1613 / warm-ivory rim #E6D5B8.
// ============================================================================

import { Color, PieceType } from "../engine/types";

const IVORY = "#FAF3E3";
const IVORY_SHADE = "#EADFC4";
const INK = "#231710";
const EBONY = "#1D1613";
const EBONY_SHADE = "#33291F";
const RIM = "#E6D5B8";

interface Palette {
  fill: string;
  shade: string;
  line: string;
  lineWidth: number;
  detail: string;
}

function palette(color: Color): Palette {
  return color === "w"
    ? { fill: IVORY, shade: IVORY_SHADE, line: INK, lineWidth: 1.6, detail: INK }
    : { fill: EBONY, shade: EBONY_SHADE, line: RIM, lineWidth: 1.2, detail: RIM };
}

// Each glyph is drawn on a 45x45 viewBox, shared base "plinth" for Staunton
// cohesion. Paths are hand-tuned, not derived from any standard font.
function plinth(p: Palette): string {
  return `
  <g>
    <path d="M9 38.5 C9 36.4 12.5 35 22.5 35 C32.5 35 36 36.4 36 38.5 L36 41 C36 42 32.5 42.6 22.5 42.6 C12.5 42.6 9 42 9 41 Z"
      fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lineWidth}"/>
    <path d="M12 38.2 C12 37.2 15.5 36.4 22.5 36.4 C29.5 36.4 33 37.2 33 38.2 L33 39.2 C33 39.9 29.5 40.3 22.5 40.3 C15.5 40.3 12 39.9 12 39.2 Z"
      fill="${p.shade}" stroke="none" opacity="0.55"/>
  </g>`;
}

function pawn(color: Color): string {
  const p = palette(color);
  return `
  ${plinth(p)}
  <path d="M22.5 7.5 a5.6 5.6 0 1 1 -0.01 0 Z" fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lineWidth}"/>
  <path d="M18.4 15.2 C16.4 18 14.6 24.5 14.2 31.6 C14.1 33.4 15 34 22.5 34 C30 34 30.9 33.4 30.8 31.6 C30.4 24.5 28.6 18 26.6 15.2 Z"
    fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lineWidth}"/>
  <path d="M20.2 16.4 C19 20 17.9 25 17.6 31.6 C17.55 32.4 18.6 32.8 22.5 32.8 C24.2 32.8 25 32.6 25 32 C24.9 25 24 20 23.2 16.4 Z"
    fill="${p.shade}" stroke="none" opacity="0.6"/>
  <path d="M16.8 14.4 L28.2 14.4" stroke="${p.detail}" stroke-width="1.5" stroke-linecap="round"/>
  `;
}

function rook(color: Color): string {
  const p = palette(color);
  return `
  ${plinth(p)}
  <path d="M11.5 34.2 L13.5 30 L13.5 14 L31.5 14 L31.5 30 L33.5 34.2 Z"
    fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lineWidth}"/>
  <path d="M11.5 8.5 h4.6 v3.4 h3.1 v-3.4 h4.6 v3.4 h3.1 v-3.4 h4.6 v7.2 h-20 Z"
    fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lineWidth}" stroke-linejoin="round"/>
  <path d="M17 17.5 L16.4 29.6 C16.35 30.6 17.4 31 22.5 31 C24.6 31 25.4 30.7 25.3 29.9 L25 17.5 Z"
    fill="${p.shade}" stroke="none" opacity="0.6"/>
  <path d="M12.6 15.9 L32.4 15.9" stroke="${p.detail}" stroke-width="1.4"/>
  `;
}

function knight(color: Color): string {
  const p = palette(color);
  return `
  ${plinth(p)}
  <path d="M15 34 C15.6 29 16.4 26 15.4 22.8 C14.6 20.4 13.2 19.6 13.2 19.6 L10.6 21 L9.6 18.2 C12.4 15 15.4 12.4 18.2 11.2 C18.4 9.4 18.9 7.4 20 5.6 L22.4 8.4 C26.6 8.6 31.4 11 32.6 16 C33.6 20.2 31.8 24.6 30.4 27.4 C29.4 29.4 29 31.6 29 34 Z"
    fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lineWidth}" stroke-linejoin="round"/>
  <path d="M20.4 11.6 C24.2 12 28.4 14 29.4 17.6 C30.2 20.6 28.8 24.4 27.2 27.4 C26.4 29 26 30.6 25.8 33 L19 33 C19.4 29.4 20.6 26.6 19.8 23.4 C19.2 21 17.8 19 17.8 19 C19 17 19.8 14.4 20.4 11.6 Z"
    fill="${p.shade}" stroke="none" opacity="0.6"/>
  <circle cx="17.6" cy="14.4" r="1.35" fill="${p.detail}"/>
  <path d="M12.4 18.8 L15.2 18" stroke="${p.detail}" stroke-width="1.3" stroke-linecap="round"/>
  <path d="M18.6 8.6 C17.6 9.8 16.9 11 16.6 12.2" stroke="${p.detail}" stroke-width="1.2" fill="none" stroke-linecap="round"/>
  `;
}

function bishop(color: Color): string {
  const p = palette(color);
  return `
  ${plinth(p)}
  <circle cx="22.5" cy="6.6" r="2.1" fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lineWidth}"/>
  <path d="M22.5 9.4 C26.4 11.4 30.6 15.4 30.6 20 C30.6 23.6 28 26.4 25.4 27.6 C27.2 28.6 28.6 30.6 29 33.4 L16 33.4 C16.4 30.6 17.8 28.6 19.6 27.6 C17 26.4 14.4 23.6 14.4 20 C14.4 15.4 18.6 11.4 22.5 9.4 Z"
    fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lineWidth}"/>
  <path d="M22.5 12 C25.2 13.8 28.2 16.6 28.2 20 C28.2 23 26 25.4 22.5 26.6 C21 25.4 20 23.4 20 20 C20 16.8 21 14.2 22.5 12 Z"
    fill="${p.shade}" stroke="none" opacity="0.6"/>
  <path d="M22.5 11.6 L22.5 25.6" stroke="${p.detail}" stroke-width="1.3"/>
  <path d="M22.5 15 L25.4 18.6" stroke="${p.detail}" stroke-width="1.3" stroke-linecap="round"/>
  <path d="M16.6 31 L28.4 31" stroke="${p.detail}" stroke-width="1.4"/>
  `;
}

function queen(color: Color): string {
  const p = palette(color);
  return `
  ${plinth(p)}
  <circle cx="22.5" cy="6.6" r="2.2" fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lineWidth}"/>
  <path d="M9.4 12.4 L13.4 20.6 C14 22 15 22.6 16.4 22.6 L28.6 22.6 C30 22.6 31 22 31.6 20.6 L35.6 12.4 L30 16.6 L27.4 11.4 L22.5 16.4 L17.6 11.4 L15 16.6 Z"
    fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lineWidth}" stroke-linejoin="round"/>
  <circle cx="9.2" cy="11.4" r="1.9" fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lineWidth}"/>
  <circle cx="35.8" cy="11.4" r="1.9" fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lineWidth}"/>
  <path d="M15.6 23.4 C15.8 27.4 16.8 30 16.8 30.6 L28.2 30.6 C28.2 30 29.2 27.4 29.4 23.4 Z"
    fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lineWidth}"/>
  <path d="M19 24.6 C19.2 27.4 20 29 20 29.8 L24.6 29.8 C24.6 29 25.4 27.4 25.6 24.6 Z"
    fill="${p.shade}" stroke="none" opacity="0.6"/>
  <path d="M15 22.8 L30 22.8" stroke="${p.detail}" stroke-width="1.4"/>
  `;
}

function king(color: Color): string {
  const p = palette(color);
  return `
  ${plinth(p)}
  <path d="M22.5 3.4 L22.5 11 M19.4 6.6 L25.6 6.6" stroke="${p.line}" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M22.5 10.4 C17.4 10.4 13 13.6 13 18.4 C13 21.8 15.2 24.4 17.6 25.6 C15.6 26.6 14.4 28.6 14 31.4 L31 31.4 C30.6 28.6 29.4 26.6 27.4 25.6 C29.8 24.4 32 21.8 32 18.4 C32 13.6 27.6 10.4 22.5 10.4 Z"
    fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lineWidth}"/>
  <path d="M22.5 12.4 C26.4 12.8 29.6 15.4 29.6 18.8 C29.6 21.6 27.6 23.8 24.4 25 C23.4 23 23 20.6 23 18.4 C23 16 22.8 14 22.5 12.4 Z"
    fill="${p.shade}" stroke="none" opacity="0.6"/>
  <path d="M22.5 11.6 L22.5 24.6" stroke="${p.detail}" stroke-width="1.3"/>
  <path d="M14.6 30.4 L30.4 30.4" stroke="${p.detail}" stroke-width="1.5"/>
  `;
}

const GLYPHS: Record<PieceType, (c: Color) => string> = {
  p: pawn,
  n: knight,
  b: bishop,
  r: rook,
  q: queen,
  k: king,
};

export function pieceSvg(color: Color, type: PieceType, extraClass = ""): string {
  return `<svg class="piece piece-${color} piece-${type} ${extraClass}" viewBox="0 0 45 45" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${GLYPHS[type](color)}</svg>`;
}

export function pieceDataUri(color: Color, type: PieceType): string {
  const svg = pieceSvg(color, type);
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}
