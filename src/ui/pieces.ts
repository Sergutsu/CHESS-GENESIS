// ============================================================================
//  CHESS GENESIS — Three hand-drawn SVG Staunton piece sets.
//
//  topdown — overhead plan view: pieces read as shapes from above
//            (pawn = concentric discs, rook = crenellated square,
//             knight = head from above, queen/king = crowns from above).
//  noir  — flat vector, crisp contour, restrained top-light.
//  blanc — porcelain: soft gradient fill, warm-grey contour, ambient shadow.
//  swiss — chunky poster style: hard offset shadow, heavy black contour.
//
//  The piece set follows the active UI theme (html[data-theme]); a theme
//  argument overrides it. All silhouettes are drawn from scratch here.
// ============================================================================

import { Color, PieceType } from "../engine/types";

export type PieceTheme = "topdown" | "noir" | "blanc" | "swiss";

export const PIECE_THEMES: PieceTheme[] = ["topdown", "noir", "blanc", "swiss"];

export function currentPieceTheme(): PieceTheme {
  try {
    const t = document?.documentElement?.getAttribute?.("data-theme");
    if (t === "topdown" || t === "noir" || t === "blanc" || t === "swiss") return t;
  } catch {
    /* jsdom / SSR guard */
  }
  return "topdown";
}

interface Palette {
  fill: string; // main fill
  fill2: string; // shade overlay
  line: string; // contour
  lw: number; // contour width
  detail: string; // inner detail ink
  hl: string; // highlight colour
  hlOp: number; // highlight opacity
  ground: string | null; // ambient ground-shadow colour
  groundOp: number;
  hard: string | null; // hard offset-shadow colour (swiss)
  hardDx: number;
  hardDy: number;
}

const BLANC_LIGHT: Record<Color, string> = { w: "#FCF8EE", b: "#463C31" };

function palette(theme: PieceTheme, color: Color): Palette {
  if (theme === "topdown") {
    return color === "w"
      ? { fill: "#EFEFEA", fill2: "#D6D6CC", line: "#141419", lw: 1.6, detail: "#141419", hl: "#FFFFFF", hlOp: 0, ground: null, groundOp: 0, hard: null, hardDx: 0, hardDy: 0 }
      : { fill: "#232329", fill2: "#33333D", line: "#E9E5DA", lw: 1.4, detail: "#E9E5DA", hl: "#FFFFFF", hlOp: 0, ground: null, groundOp: 0, hard: null, hardDx: 0, hardDy: 0 };
  }
  if (theme === "blanc") {
    // fill is a gradient reference so every body shape shares the
    // porcelain sheen; defs are emitted in pieceSvg().
    return color === "w"
      ? { fill: "url(#bl-w)", fill2: "#E7DBBF", line: "#7E6F57", lw: 1.35, detail: "#7E6F57", hl: "#FFFFFF", hlOp: 0.9, ground: "#3A2E1F", groundOp: 0.22, hard: null, hardDx: 0, hardDy: 0 }
      : { fill: "url(#bl-b)", fill2: "#29221A", line: "#CBBFA6", lw: 1.35, detail: "#CBBFA6", hl: "#FFFFFF", hlOp: 0.22, ground: "#3A2E1F", groundOp: 0.26, hard: null, hardDx: 0, hardDy: 0 };
  }
  if (theme === "swiss") {
    return color === "w"
      ? { fill: "#F2EDE3", fill2: "#D9CFBB", line: "#141414", lw: 2.2, detail: "#141414", hl: "#FFFFFF", hlOp: 0, ground: null, groundOp: 0, hard: "#141414", hardDx: 2.4, hardDy: 2.4 }
      : { fill: "#22483A", fill2: "#173428", line: "#141414", lw: 2.2, detail: "#F2EDE3", hl: "#FFFFFF", hlOp: 0, ground: null, groundOp: 0, hard: "#0E241C", hardDx: 2.4, hardDy: 2.4 };
  }
  // noir — flat, tournament-grade
  return color === "w"
    ? { fill: "#EFEFEA", fill2: "#D6D6CC", line: "#141419", lw: 1.55, detail: "#141419", hl: "#FFFFFF", hlOp: 0.35, ground: null, groundOp: 0, hard: null, hardDx: 0, hardDy: 0 }
    : { fill: "#232329", fill2: "#33333D", line: "#E9E5DA", lw: 1.35, detail: "#E9E5DA", hl: "#FFFFFF", hlOp: 0.1, ground: null, groundOp: 0, hard: null, hardDx: 0, hardDy: 0 };
}

// ---------- shape helpers ---------------------------------------------------
const body = (d: string, p: Palette) =>
  `<path d="${d}" fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lw}" stroke-linejoin="round"/>`;
const shade = (d: string, p: Palette, op = 0.5) =>
  `<path d="${d}" fill="${p.fill2}" stroke="none" opacity="${op}"/>`;
const hardShadow = (d: string, p: Palette) =>
  p.hard ? `<path d="${d}" fill="${p.hard}" stroke="none" transform="translate(${p.hardDx} ${p.hardDy})"/>` : "";
const line = (x1: number, y1: number, x2: number, y2: number, p: Palette, w = 1.4) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${p.detail}" stroke-width="${w}" stroke-linecap="round"/>`;
const dot = (cx: number, cy: number, r: number, p: Palette, fill?: string) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill ?? p.detail}"/>`;
const ring = (cx: number, cy: number, rx: number, ry: number, p: Palette) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="${p.line}" stroke-width="${p.lw}"/>`;
const hlArc = (d: string, p: Palette) =>
  p.hlOp > 0
    ? `<path d="${d}" fill="none" stroke="${p.hl}" stroke-width="1.3" stroke-linecap="round" opacity="${p.hlOp}"/>`
    : "";
const ground = (p: Palette) =>
  p.ground
    ? `<ellipse cx="22.5" cy="42.4" rx="11.5" ry="2.5" fill="${p.ground}" opacity="${p.groundOp}"/>`
    : "";
const band = (x1: number, x2: number, y: number, p: Palette) =>
  `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${p.detail}" stroke-width="${p.lw * 1.1}" stroke-linecap="square"/>`;

// ---------- shared Staunton anatomy (45x45) ---------------------------------
const PLINTH =
  "M9 38.3 C9 36.7 13 35.3 22.5 35.3 C32 35.3 36 36.7 36 38.3 L36 40.5 C36 41.8 32 42.4 22.5 42.4 C13 42.4 9 41.8 9 40.5 Z";
const PLINTH_TOP = "M12 38.1 C12 37.1 15.5 36.3 22.5 36.3 C29.5 36.3 33 37.1 33 38.1 L33 39 C33 39.7 29.5 40.2 22.5 40.2 C15.5 40.2 12 39.7 12 39 Z";

function plinth(p: Palette): string {
  return (
    ground(p) +
    hardShadow(PLINTH, p) +
    body(PLINTH, p) +
    shade(PLINTH_TOP, p, 0.45)
  );
}

function pawn(p: Palette): string {
  const head = "M17.9 9.5 a4.6 4.6 0 1 1 9.2 0 a4.6 4.6 0 1 1 -9.2 0 Z";
  const bodyPath =
    "M17.8 16.8 C16.3 21 15.1 26.8 14.7 33.2 C14.5 34.5 15.7 35 22.5 35 C29.3 35 30.5 34.5 30.3 33.2 C29.9 26.8 28.7 21 27.2 16.8 Z";
  return (
    plinth(p) +
    hardShadow(bodyPath, p) +
    hardShadow(head, p) +
    body(bodyPath, p) +
    body(head, p) +
    hlArc("M19.6 8.2 C20.4 7.2 21.6 6.7 22.7 6.9", p) +
    band(16.9, 28.1, 15.9, p) +
    shade("M20.3 17.4 C19.1 21.2 18.2 26 17.9 32.6 C17.85 33.3 18.7 33.6 22.5 33.6 C24 33.6 25 33.4 25.2 32.9 C24.8 26 23.9 21.2 23.1 17.4 Z", p, 0.4)
  );
}

function rook(p: Palette): string {
  const top =
    "M12 34.2 L13.2 30.6 L13.2 13 L16.6 13 L16.6 10.2 L20.2 10.2 L20.2 13 L24.8 13 L24.8 10.2 L28.4 10.2 L28.4 13 L31.8 13 L31.8 30.6 L33 34.2 Z";
  return (
    plinth(p) +
    hardShadow(top, p) +
    body(top, p) +
    shade("M16.2 14.4 L16.2 31.8 C16.2 32.9 17.2 33.5 22.5 33.5 C24.2 33.5 25.6 33.3 26.3 33 C26.9 32.6 27.2 32.2 27.2 31.4 L27.2 14.4 Z", p, 0.35) +
    band(14.2, 30.8, 19.2, p) +
    band(14.2, 30.8, 21.4, p)
  );
}

function knight(p: Palette): string {
  // Horse head facing left — pointed muzzle, forehead, ear spike, mane.
  const head =
    "M9.8 19.2 C9.6 17.4 10.6 16 12.4 15.4 L14.2 14.6 C15 11.2 17.2 8.8 20.2 8.2 C21.6 7.9 22.9 8.2 24 9 L27.2 11.4 C29.4 13.2 30.6 16 30.9 19.2 L31.2 30 C31.2 32.6 29.7 33.6 22.5 33.6 C17 33.6 15.4 32.7 15.4 30.2 L15.7 23.6 C15.8 21.8 15 20.6 13.7 20.1 L11.3 19.7 C10.4 19.6 9.9 19.5 9.8 19.2 Z";
  return (
    plinth(p) +
    hardShadow(head, p) +
    body(head, p) +
    // ear spike
    `<path d="M19.6 8.8 L20.3 4.4 L22.3 7.7 Z" fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lw}" stroke-linejoin="round"/>` +
    // mane strokes along the back
    `<path d="M27.4 12 C29.3 14.6 30.3 17.8 30.5 21.2" fill="none" stroke="${p.detail}" stroke-width="1.5" stroke-linecap="round"/>` +
    `<path d="M25.8 11.4 C27.3 13.4 28.1 16 28.2 19.2" fill="none" stroke="${p.detail}" stroke-width="1.1" stroke-linecap="round" opacity="0.7"/>` +
    // eye + muzzle line
    dot(15.6, 14.8, 1.15, p) +
    line(10.6, 18.2, 13.6, 17.4, p, 1.2) +
    band(15.6, 31, 24.6, p)
  );
}

function bishop(p: Palette): string {
  const mitre =
    "M22.5 6.4 C16.9 10.4 15.1 15.4 15.5 20.9 C15.9 25.8 18.3 29.6 22.5 32.1 C26.7 29.6 29.1 25.8 29.5 20.9 C29.9 15.4 28.1 10.4 22.5 6.4 Z";
  return (
    plinth(p) +
    hardShadow(mitre, p) +
    body(mitre, p) +
    dot(22.5, 4.6, 2.3, p, p.fill) +
    ring(22.5, 4.6, 2.3, 2.3, p) +
    hlArc("M19.2 11.6 C18.2 14.2 17.9 17.4 18.3 20.6", p) +
    // diagonal cut + cross detail
    line(17.6, 20.4, 27.4, 12.8, p, 1.5) +
    dot(22.5, 27.6, 1.5, p) +
    band(17.6, 27.4, 23.4, p)
  );
}

function queen(p: Palette): string {
  const crown =
    "M11.8 30.4 L13.4 16.8 L17.9 23.2 L22.5 13.2 L27.1 23.2 L31.6 16.8 L33.2 30.4 C32.4 32.2 28.8 33.5 22.5 33.5 C16.2 33.5 12.6 32.2 11.8 30.4 Z";
  return (
    plinth(p) +
    hardShadow(crown, p) +
    body(crown, p) +
    shade("M15.4 30.6 C16.6 32.2 18.8 33.1 22.5 33.1 C26.2 33.1 28.4 32.2 29.6 30.6 Z", p, 0.4) +
    dot(13.4, 14.6, 1.9, p, p.fill) + ring(13.4, 14.6, 1.9, 1.9, p) +
    dot(31.6, 14.6, 1.9, p, p.fill) + ring(31.6, 14.6, 1.9, 1.9, p) +
    dot(17.9, 21, 1.4, p, p.fill) + ring(17.9, 21, 1.4, 1.4, p) +
    dot(27.1, 21, 1.4, p, p.fill) + ring(27.1, 21, 1.4, 1.4, p) +
    dot(22.5, 10.9, 2.6, p, p.fill) + ring(22.5, 10.9, 2.6, 2.6, p) +
    band(14.6, 30.4, 28.2, p)
  );
}

function king(p: Palette): string {
  const crown =
    "M12.8 30.4 L14.3 15.2 L18.4 22.2 L22.5 10.6 L26.6 22.2 L30.7 15.2 L32.2 30.4 C31.4 32.2 28.6 33.5 22.5 33.5 C16.4 33.5 13.6 32.2 12.8 30.4 Z";
  return (
    plinth(p) +
    hardShadow(crown, p) +
    body(crown, p) +
    // cross
    `<rect x="21.2" y="3.6" width="2.6" height="7.4" rx="0.8" fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lw}"/>` +
    `<rect x="18.6" y="6" width="8" height="2.6" rx="0.8" fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lw}"/>` +
    hlArc("M17.2 17.4 C16.2 21 15.9 25 16.3 29.2", p) +
    band(15.2, 29.8, 27.6, p)
  );
}


// ---------- top-down (overhead plan view) ---------------------------------
// Drawn as seen directly from above: every piece is a flat plan of its
// base and head, so silhouette alone identifies the piece.
const circ = (cx: number, cy: number, r: number, p: Palette) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lw}"/>`;
const circRing = (cx: number, cy: number, r: number, p: Palette) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${p.line}" stroke-width="${p.lw}"/>`;

function tdPawn(p: Palette): string {
  // Concentric discs: base, collar, head.
  return (
    circ(22.5, 22.5, 13, p) +
    circRing(22.5, 22.5, 9.2, p) +
    circ(22.5, 22.5, 6, p) +
    dot(22.5, 22.5, 2.1, p)
  );
}

function tdRook(p: Palette): string {
  // Crenellated square plan: battlement knobs at the four corners.
  const sq = (x: number, y: number, s: number) =>
    `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lw}"/>`;
  return (
    sq(11, 11, 23) +
    `<rect x="16" y="16" width="13" height="13" fill="none" stroke="${p.line}" stroke-width="${p.lw}"/>` +
    sq(8.5, 8.5, 6) + sq(30.5, 8.5, 6) + sq(8.5, 30.5, 6) + sq(30.5, 30.5, 6) +
    dot(22.5, 22.5, 2.1, p)
  );
}

function tdKnight(p: Palette): string {
  // Horse head from above: ears at the top, muzzle at the bottom.
  const head =
    "M22.5 39 C18.2 37.4 15.6 34.2 15.9 29.4 C16.1 24.6 17.6 20.4 18.9 16.3 L16.9 10.4 C16.4 8.7 17.7 7.1 19.3 7.5 L22.5 10.6 L25.7 7.5 C27.3 7.1 28.6 8.7 28.1 10.4 L26.1 16.3 C27.4 20.4 28.9 24.6 29.1 29.4 C29.4 34.2 26.8 37.4 22.5 39 Z";
  return (
    body(head, p) +
    dot(19.4, 18.4, 1.2, p) +
    dot(25.6, 18.4, 1.2, p) +
    line(22.5, 12.4, 22.5, 30.5, p, 1.3) +
    shade("M20.8 14.5 C20.2 20 20 26 20.6 32.6 C20.7 33.4 21.6 33.8 22.5 33.8 C23.4 33.8 24.3 33.4 24.4 32.6 C25 26 24.8 20 24.2 14.5 Z", p, 0.4)
  );
}

function tdBishop(p: Palette): string {
  // Mitre from above: pointed leaf with a diagonal cut and top ball.
  const leaf =
    "M22.5 7 C27.9 12.9 30.9 19.6 29.4 27.4 C28.2 32.7 25.4 35.6 22.5 35.6 C19.6 35.6 16.8 32.7 15.6 27.4 C14.1 19.6 17.1 12.9 22.5 7 Z";
  return (
    body(leaf, p) +
    dot(22.5, 5.2, 2.3, p, p.fill) +
    ring(22.5, 5.2, 2.3, 2.3, p) +
    line(17.6, 26.5, 27.4, 15.2, p, 1.6) +
    dot(22.5, 24.5, 1.5, p)
  );
}

// Spike polygon for crown points (queen/king seen from above).
function crownSpike(cx: number, cy: number, angleDeg: number, len: number, halfW: number, p: Palette): string {
  const a = (angleDeg * Math.PI) / 180;
  const ux = Math.cos(a), uy = Math.sin(a);
  const px = -uy, py = ux;
  const tip = `${(cx + ux * len).toFixed(2)},${(cy + uy * len).toFixed(2)}`;
  const l = `${(cx - ux * 2 + px * halfW).toFixed(2)},${(cy - uy * 2 + py * halfW).toFixed(2)}`;
  const r = `${(cx - ux * 2 - px * halfW).toFixed(2)},${(cy - uy * 2 - py * halfW).toFixed(2)}`;
  return `<polygon points="${tip} ${l} ${r}" fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lw}" stroke-linejoin="round"/>`;
}

function tdQueen(p: Palette): string {
  // Six-point crown seen from above, gem in the middle.
  let out = circ(22.5, 22.5, 13.5, p);
  for (let i = 0; i < 6; i++) out += crownSpike(22.5, 22.5, i * 60 - 90, 19.5, 3.4, p);
  out += circ(22.5, 22.5, 6.4, p) + dot(22.5, 22.5, 2.2, p);
  return out;
}

function tdKing(p: Palette): string {
  // Four-point crown with a cross at its centre — bigger than the queen.
  let out = circ(22.5, 22.5, 13.5, p);
  for (let i = 0; i < 4; i++) out += crownSpike(22.5, 22.5, i * 90 - 90, 19.5, 3.6, p);
  out += circ(22.5, 22.5, 6.2, p);
  out +=
    `<rect x="21.1" y="17.6" width="2.8" height="9.8" rx="0.8" fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lw}"/>` +
    `<rect x="17.6" y="21.1" width="9.8" height="2.8" rx="0.8" fill="${p.fill}" stroke="${p.line}" stroke-width="${p.lw}"/>`;
  return out;
}

const TD_GLYPHS: Record<PieceType, (p: Palette) => string> = {
  p: tdPawn,
  n: tdKnight,
  b: tdBishop,
  r: tdRook,
  q: tdQueen,
  k: tdKing,
};

const GLYPHS: Record<PieceType, (p: Palette) => string> = {
  p: pawn,
  n: knight,
  b: bishop,
  r: rook,
  q: queen,
  k: king,
};

export function pieceSvg(
  color: Color,
  type: PieceType,
  extraClass = "",
  theme: PieceTheme = currentPieceTheme()
): string {
  const p = palette(theme, color);
  const glyphs = theme === "topdown" ? TD_GLYPHS : GLYPHS;
  const defs =
    theme === "blanc"
      ? `<defs><linearGradient id="bl-${color}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${BLANC_LIGHT[color]}"/><stop offset="1" stop-color="${p.fill2}"/></linearGradient></defs>`
      : "";
  return `<svg class="piece piece-${color} piece-${type} ${extraClass}" viewBox="0 0 45 45" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${defs}${glyphs[type](p)}</svg>`;
}

export function pieceDataUri(color: Color, type: PieceType, theme?: PieceTheme): string {
  const svg = pieceSvg(color, type, "", theme ?? currentPieceTheme());
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}
