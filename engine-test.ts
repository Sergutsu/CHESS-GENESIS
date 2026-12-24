import { decode960, encode960, mirrorRank } from "./src/engine/scharnagl";
import {
  parseFen,
  generateLegal,
  generatePseudoLegal,
  makeMoveState,
  createPosition,
  stateToFen,
} from "./src/engine/chess";
import { Game } from "./src/engine/game";
import { STARTING_FEN } from "./src/engine/types";

let fails = 0;
function check(name: string, cond: boolean) {
  if (!cond) {
    fails++;
    console.log("FAIL:", name);
  } else {
    console.log("ok  :", name);
  }
}

// 1. Scharnagl bijection
check("decode(518) === RNBQKBNR", decode960(518) === "RNBQKBNR");
let bijectionOk = true;
for (let n = 0; n < 960; n++) {
  if (encode960(decode960(n)) !== n) {
    bijectionOk = false;
    console.log("  bijection break at", n, decode960(n), encode960(decode960(n)));
    break;
  }
}
check("encode(decode(n)) === n for all 0..959", bijectionOk);

// 2. Classical start: 20 legal moves
const g = new Game(parseFen(STARTING_FEN));
const startMoves = generateLegal(g.currentState());
console.log("   classical move count =", startMoves.length);
check("classical start has 20 legal moves", startMoves.length === 20);

// 3. Make a move and verify SAN
const e4 = g.findMove(12, 28); // e2->e4
check("find e2-e4", !!e4);
if (e4) {
  const rec = g.play(e4);
  check("e4 SAN", rec.san === "e4");
  check("after e4, 20 legal replies", generateLegal(g.currentState()).length === 20);
}

// 4. Checkmate detection (Scholar's mate)
// Squares: sq = rank*8 + file   (e2=12, e4=28, e7=52, e5=36, Bc4 f1->c4 = 5->26,
//   c5 c7->c5 = 50->34, Qh5 d1->h5 = 3->39, Nf6 g8->f6 = 62->45, Qxf7 39->53)
const seq: [number, number][] = [
  [12, 28], // e4
  [52, 36], // e5
  [5, 26], // Bc4
  [50, 34], // c5
  [3, 39], // Qh5
  [62, 45], // Nf6
  [39, 53], // Qxf7#
];
const gm2 = new Game(parseFen(STARTING_FEN));
for (const [f, t] of seq) {
  const m = gm2.findMove(f, t);
  if (!m) {
    console.log("  missing move", f, t);
    break;
  }
  gm2.play(m);
}
const res = gm2.result();
check("Scholar's mate is checkmate", !!res && res.kind === "checkmate" && res.winner === "w");

// 5. Chess960 castling: a known position
const r960 = decode960(0); // BBQNNRKR
check("decode(0) = BBQNNRKR", r960 === "BBQNNRKR");
const pos0 = createPosition({ whiteRank: r960, blackRank: r960 });
const legal0 = generateLegal(pos0);
// In #0 the f1 rook blocks kingside castling (rook destination occupied by the
// other rook), so no castling is generated at the start. That is correct.
const castle0 = legal0.filter(
  (m) => m.flag === "kingCastle" || m.flag === "queenCastle"
);
check("position #0 start: castling correctly blocked", castle0.length === 0);

// 5b. Standard castling must be available once the path is clear.
const castlePos = parseFen("r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1");
const castleMoves = generateLegal(castlePos);
check(
  "standard O-O and O-O-O both generated",
  castleMoves.some((m) => m.flag === "kingCastle") &&
    castleMoves.some((m) => m.flag === "queenCastle")
);

// 5c. Chess960 partial no-op castling: kingside rook already on f1, king on e1.
// Only the king relocates (e1->g1); the rook stays on f1.
const noopPos = parseFen("6k1/8/8/8/8/8/8/4KR2 w F - 0 1");
const noopMoves = generateLegal(noopPos);
const noopCastle = noopMoves.find((m) => m.flag === "kingCastle");
check("960 castling with rook already on f1 is legal", !!noopCastle);
if (noopCastle) {
  const after = makeMoveState(noopPos, noopCastle);
  check(
    "king lands on g1, rook stays on f1",
    after.board[6]?.type === "k" && after.board[5]?.type === "r"
  );
}

// 5d. Adjacent king/rook swap: king on f1, kingside rook on g1 (king left of rook).
// Kingside castling swaps them: king f1->g1, rook g1->f1.
const swapPos = parseFen("6k1/8/8/8/8/8/8/5KR1 w G - 0 1");
const swapMoves = generateLegal(swapPos);
const swapCastle = swapMoves.find((m) => m.flag === "kingCastle");
check("960 adjacent K/R swap castling is legal", !!swapCastle);
if (swapCastle) {
  const after = makeMoveState(swapPos, swapCastle);
  check(
    "after swap: king g1, rook f1",
    after.board[6]?.type === "k" && after.board[5]?.type === "r"
  );
}

// 6. Verify no crash on random 960 generation + 5 random moves
let okRandom = true;
for (let i = 0; i < 50; i++) {
  const seed = Math.floor(Math.random() * 960);
  const r = decode960(seed);
  const p = createPosition({ whiteRank: r, blackRank: r });
  let s = p;
  for (let k = 0; k < 5; k++) {
    const lm = generateLegal(s);
    if (lm.length === 0) break;
    s = makeMoveState(s, lm[Math.floor(Math.random() * lm.length)]);
  }
}
check("50 random 960 games play 5 plies without error", okRandom);

// 7. En passant: standard position after pawn double push
const epSetup = parseFen("rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 1");
const epMoves = generateLegal(epSetup);
const epCapture = epMoves.find((m) => m.flag === "enPassant");
check("en passant available on d6", !!epCapture && epCapture.to === 43); // d6 = 3*8+? wait d6 file3 rank5 => 5*8+3=43

console.log(fails === 0 ? "\nALL TESTS PASSED" : `\n${fails} TEST(S) FAILED`);

// 8. createPosition must produce 16 pieces per side with correct colors
import { createPosition as _cp } from "./src/engine/chess";
const st = _cp({ whiteRank: "RNBQKBNR", blackRank: "RNBQKBNR" });
const wCount = st.board.filter((p) => p && p.color === "w").length;
const bCount = st.board.filter((p) => p && p.color === "b").length;
check("createPosition classical: 16 white pieces", wCount === 16);
check("createPosition classical: 16 black pieces", bCount === 16);
const st960 = _cp({ whiteRank: decode960(0), blackRank: decode960(0) });
check(
  "createPosition #0: kings are wk on g1 and bk on g8",
  st960.board[6]?.color === "w" && st960.board[6]?.type === "k" &&
    st960.board[62]?.color === "b" && st960.board[62]?.type === "k"
);
check(
  "createPosition #0: 16+16 pieces",
  st960.board.filter((p) => p?.color === "w").length === 16 &&
    st960.board.filter((p) => p?.color === "b").length === 16
);
