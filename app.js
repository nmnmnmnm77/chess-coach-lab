/* Chess Coach Lab Web v1.6.0 — Stockfish Web + Multi-Worker Engine, Strict Chess.com Grading, Dual-Side ECO, Turning Points, 60fps FX */
(() => {
  "use strict";

  const { PIECE_SVG, CLS_META, CLS_ORDER, CRIT_SET, CLASSIC_CATS, CLASSIC_GAMES, ECO_RAW } = window.CCL_DATA;
  const PIECE_NAME_VI = { p: "Tốt", n: "Mã", b: "Tượng", r: "Xe", q: "Hậu", k: "Vua" };
  const PIECE_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const FILES = "abcdefgh";
  const HIST_KEY = "ccl_web_history_v16";
  const SF_CDN = "https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js";

  /*************************************************************************
   * 1. ZERO-DEPENDENCY CHESS RULES ENGINE
   *************************************************************************/
  const sqToRC = s => [8 - parseInt(s[1], 10), FILES.indexOf(s[0])];
  const rcToSq = (r, c) => FILES[c] + (8 - r);
  const isUp = ch => ch && ch === ch.toUpperCase();
  const pCol = ch => !ch ? null : (isUp(ch) ? "w" : "b");

  function initState() {
    return {
      board: [
        ["r","n","b","q","k","b","n","r"],
        ["p","p","p","p","p","p","p","p"],
        [null,null,null,null,null,null,null,null],
        [null,null,null,null,null,null,null,null],
        [null,null,null,null,null,null,null,null],
        [null,null,null,null,null,null,null,null],
        ["P","P","P","P","P","P","P","P"],
        ["R","N","B","Q","K","B","N","R"]
      ],
      turn: "w", castling: { K:true, Q:true, k:true, q:true }, ep: null, halfmove: 0, fullmove: 1
    };
  }
  function cloneState(st) {
    return { board: st.board.map(r => r.slice()), turn: st.turn, castling: { ...st.castling }, ep: st.ep, halfmove: st.halfmove, fullmove: st.fullmove };
  }
  function toFEN(st) {
    const rows = [];
    for (let r = 0; r < 8; r++) {
      let e = 0, s = "";
      for (let c = 0; c < 8; c++) {
        const p = st.board[r][c];
        if (!p) e++; else { if (e) { s += e; e = 0; } s += p; }
      }
      if (e) s += e;
      rows.push(s);
    }
    const cas = (st.castling.K?"K":"") + (st.castling.Q?"Q":"") + (st.castling.k?"k":"") + (st.castling.q?"q":"") || "-";
    return `${rows.join("/")} ${st.turn} ${cas} ${st.ep || "-"} ${st.halfmove} ${st.fullmove}`;
  }
  function fenKey(fen) {
    const p = fen.split(" ");
    return p.length >= 3 ? `${p[0]} ${p[1]} ${p[2]}` : fen;
  }
  function findKing(b, col) {
    const t = col === "w" ? "K" : "k";
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (b[r][c] === t) return [r, c];
    return null;
  }
  function sqAttacked(b, r, c, by) {
    const pd = by === "w" ? 1 : -1, pc = by === "w" ? "P" : "p";
    if (r + pd >= 0 && r + pd < 8) {
      if (c - 1 >= 0 && b[r + pd][c - 1] === pc) return true;
      if (c + 1 < 8 && b[r + pd][c + 1] === pc) return true;
    }
    const nc = by === "w" ? "N" : "n";
    for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
      const nr = r + dr, cc = c + dc;
      if (nr >= 0 && nr < 8 && cc >= 0 && cc < 8 && b[nr][cc] === nc) return true;
    }
    const kc = by === "w" ? "K" : "k";
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nr = r + dr, cc = c + dc;
      if (nr >= 0 && nr < 8 && cc >= 0 && cc < 8 && b[nr][cc] === kc) return true;
    }
    const rc = by === "w" ? "R" : "r", qc = by === "w" ? "Q" : "q", bc = by === "w" ? "B" : "b";
    for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
      let nr = r + dr, cc = c + dc;
      while (nr >= 0 && nr < 8 && cc >= 0 && cc < 8) {
        const p = b[nr][cc];
        if (p) { if (p === rc || p === qc) return true; break; }
        nr += dr; cc += dc;
      }
    }
    for (const [dr, dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
      let nr = r + dr, cc = c + dc;
      while (nr >= 0 && nr < 8 && cc >= 0 && cc < 8) {
        const p = b[nr][cc];
        if (p) { if (p === bc || p === qc) return true; break; }
        nr += dr; cc += dc;
      }
    }
    return false;
  }
  function inCheck(b, col) {
    const k = findKing(b, col);
    return k ? sqAttacked(b, k[0], k[1], col === "w" ? "b" : "w") : false;
  }
  function genPseudo(st, col) {
    const moves = [], b = st.board, enemy = col === "w" ? "b" : "w";
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const p = b[r][c]; if (!p || pCol(p) !== col) continue;
      const pt = p.toLowerCase();
      if (pt === "p") {
        const dir = col === "w" ? -1 : 1, sr = col === "w" ? 6 : 1, pr = col === "w" ? 0 : 7, nr = r + dir;
        if (nr >= 0 && nr < 8 && !b[nr][c]) {
          if (nr === pr) for (const q of ["q","r","b","n"]) moves.push({ from:[r,c], to:[nr,c], piece:p, promo:col==="w"?q.toUpperCase():q });
          else {
            moves.push({ from:[r,c], to:[nr,c], piece:p });
            if (r === sr && !b[r + 2 * dir][c]) moves.push({ from:[r,c], to:[r + 2 * dir,c], piece:p, doublePush:true });
          }
        }
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const t = b[nr][nc];
            if (t && pCol(t) === enemy) {
              if (nr === pr) for (const q of ["q","r","b","n"]) moves.push({ from:[r,c], to:[nr,nc], piece:p, capture:t, promo:col==="w"?q.toUpperCase():q });
              else moves.push({ from:[r,c], to:[nr,nc], piece:p, capture:t });
            } else if (st.ep && rcToSq(nr, nc) === st.ep) {
              moves.push({ from:[r,c], to:[nr,nc], piece:p, capture:b[r][nc], isEP:true });
            }
          }
        }
      } else if (pt === "n") {
        for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const t = b[nr][nc];
            if (!t || pCol(t) === enemy) moves.push({ from:[r,c], to:[nr,nc], piece:p, capture:t || null });
          }
        }
      } else if (pt === "b" || pt === "r" || pt === "q") {
        const dirs = [];
        if (pt !== "r") dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
        if (pt !== "b") dirs.push([-1,0],[1,0],[0,-1],[0,1]);
        for (const [dr, dc] of dirs) {
          let nr = r + dr, nc = c + dc;
          while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const t = b[nr][nc];
            if (!t) moves.push({ from:[r,c], to:[nr,nc], piece:p, capture:null });
            else { if (pCol(t) === enemy) moves.push({ from:[r,c], to:[nr,nc], piece:p, capture:t }); break; }
            nr += dr; nc += dc;
          }
        }
      } else if (pt === "k") {
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const t = b[nr][nc];
            if (!t || pCol(t) === enemy) moves.push({ from:[r,c], to:[nr,nc], piece:p, capture:t || null });
          }
        }
        if (col === "w" && r === 7 && c === 4 && !inCheck(b, "w")) {
          if (st.castling.K && !b[7][5] && !b[7][6] && !sqAttacked(b,7,5,"b") && !sqAttacked(b,7,6,"b")) moves.push({ from:[7,4], to:[7,6], piece:p, castle:"K" });
          if (st.castling.Q && !b[7][3] && !b[7][2] && !b[7][1] && !sqAttacked(b,7,3,"b") && !sqAttacked(b,7,2,"b")) moves.push({ from:[7,4], to:[7,2], piece:p, castle:"Q" });
        }
        if (col === "b" && r === 0 && c === 4 && !inCheck(b, "b")) {
          if (st.castling.k && !b[0][5] && !b[0][6] && !sqAttacked(b,0,5,"w") && !sqAttacked(b,0,6,"w")) moves.push({ from:[0,4], to:[0,6], piece:p, castle:"k" });
          if (st.castling.q && !b[0][3] && !b[0][2] && !b[0][1] && !sqAttacked(b,0,3,"w") && !sqAttacked(b,0,2,"w")) moves.push({ from:[0,4], to:[0,2], piece:p, castle:"q" });
        }
      }
    }
    return moves;
  }
  function applyMove(st, mv) {
    const n = cloneState(st), b = n.board, [fr, fc] = mv.from, [tr, tc] = mv.to, p = b[fr][fc];
    b[fr][fc] = null; if (mv.isEP) b[fr][tc] = null;
    b[tr][tc] = mv.promo ? mv.promo : p;
    if (mv.castle === "K") { b[7][5] = b[7][7]; b[7][7] = null; }
    if (mv.castle === "Q") { b[7][3] = b[7][0]; b[7][0] = null; }
    if (mv.castle === "k") { b[0][5] = b[0][7]; b[0][7] = null; }
    if (mv.castle === "q") { b[0][3] = b[0][0]; b[0][0] = null; }
    if (p === "K") { n.castling.K = false; n.castling.Q = false; }
    if (p === "k") { n.castling.k = false; n.castling.q = false; }
    if ((fr===7&&fc===0)||(tr===7&&tc===0)) n.castling.Q = false;
    if ((fr===7&&fc===7)||(tr===7&&tc===7)) n.castling.K = false;
    if ((fr===0&&fc===0)||(tr===0&&tc===0)) n.castling.q = false;
    if ((fr===0&&fc===7)||(tr===0&&tc===7)) n.castling.k = false;
    n.ep = mv.doublePush ? rcToSq((fr + tr) / 2, fc) : null;
    n.turn = st.turn === "w" ? "b" : "w";
    if (st.turn === "b") n.fullmove++;
    n.halfmove = (mv.capture || p.toLowerCase() === "p") ? 0 : st.halfmove + 1;
    return n;
  }
  function legalMoves(st, col = st.turn) {
    return genPseudo(st, col).filter(m => !inCheck(applyMove(st, m).board, col));
  }
  function toUCI(m) {
    return rcToSq(m.from[0], m.from[1]) + rcToSq(m.to[0], m.to[1]) + (m.promo ? m.promo.toLowerCase() : "");
  }
  function toSAN(st, mv) {
    const n = applyMove(st, mv), chk = inCheck(n.board, n.turn), mate = chk && legalMoves(n).length === 0, suf = mate ? "#" : chk ? "+" : "";
    if (mv.castle === "K" || mv.castle === "k") return "O-O" + suf;
    if (mv.castle === "Q" || mv.castle === "q") return "O-O-O" + suf;
    const pt = mv.piece.toUpperCase();
    let s = "";
    if (pt !== "P") {
      s += pt;
      const o = legalMoves(st).filter(m => m.piece === mv.piece && m.to[0] === mv.to[0] && m.to[1] === mv.to[1] && (m.from[0] !== mv.from[0] || m.from[1] !== mv.from[1]));
      if (o.length) {
        if (!o.some(m => m.from[1] === mv.from[1])) s += FILES[mv.from[1]];
        else if (!o.some(m => m.from[0] === mv.from[0])) s += (8 - mv.from[0]);
        else s += rcToSq(mv.from[0], mv.from[1]);
      }
    } else if (mv.capture) s += FILES[mv.from[1]];
    if (mv.capture) s += "x";
    s += rcToSq(mv.to[0], mv.to[1]);
    if (mv.promo) s += "=" + mv.promo.toUpperCase();
    return s + suf;
  }
  function parseSAN(st, raw) {
    const clean = raw.replace(/[+#!?]+$/g, "").trim(), leg = legalMoves(st);
    if (clean === "O-O" || clean === "0-0") return leg.find(m => m.castle === (st.turn === "w" ? "K" : "k")) || null;
    if (clean === "O-O-O" || clean === "0-0-0") return leg.find(m => m.castle === (st.turn === "w" ? "Q" : "q")) || null;
    let s = clean, promo = null;
    if (s.includes("=")) { const p = s.split("="); s = p[0]; promo = st.turn === "w" ? p[1][0].toUpperCase() : p[1][0].toLowerCase(); }
    s = s.replace("x", "");
    let pt = "P";
    if (/^[NBRQK]/.test(s)) { pt = s[0]; s = s.slice(1); }
    const tgt = s.slice(-2);
    if (!/^[a-h][1-8]$/.test(tgt)) return null;
    const [tr, tc] = sqToRC(tgt), dis = s.slice(0, -2), want = st.turn === "w" ? pt : pt.toLowerCase();
    return leg.find(m => {
      if (m.piece !== want || m.to[0] !== tr || m.to[1] !== tc) return false;
      if (promo && m.promo !== promo) return false;
      if (!promo && m.promo && m.promo.toLowerCase() !== "q") return false;
      if (dis.length === 1) {
        if (/[a-h]/.test(dis) && FILES[m.from[1]] !== dis) return false;
        if (/[1-8]/.test(dis) && String(8 - m.from[0]) !== dis) return false;
      } else if (dis.length === 2 && rcToSq(m.from[0], m.from[1]) !== dis) return false;
      return true;
    }) || null;
  }

  function pvUCIsToSANs(startState, ucis) {
    let st = cloneState(startState);
    const out = [];
    for (const u of (ucis || [])) {
      const mv = legalMoves(st).find(m => toUCI(m) === u);
      if (!mv) break;
      out.push(toSAN(st, mv));
      st = applyMove(st, mv);
    }
    return out;
  }

  function cleanPgnTokens(raw) {
    let s = raw.replace(/\[[^\]]*\]/g, " ").replace(/\{[^}]*\}/g, " ");
    let prev; do { prev = s; s = s.replace(/\([^()]*\)/g, " "); } while (s !== prev);
    s = s.replace(/;\S*/g, " ").replace(/\$\d+/g, " ").replace(/\d+\.(\.\.)?/g, " ").replace(/(1-0|0-1|1\/2-1\/2|\*)/g, " ");
    return s.trim().split(/\s+/).filter(Boolean);
  }

  function parsePgnGame(raw) {
    const toks = cleanPgnTokens(raw);
    if (!toks.length) return { error: "Không tìm thấy nước đi nào trong PGN." };
    const nodes = [];
    let st = initState();
    nodes.push({ state: st, fen: toFEN(st), move: null, san: "", uci: "" });
    for (let i = 0; i < toks.length; i++) {
      const mv = parseSAN(st, toks[i]);
      if (!mv) return { error: `Nước đi không hợp lệ ở vị trí ${i+1} (nước ${Math.ceil((i+1)/2)}): "${toks[i]}"` };
      const san = toSAN(st, mv), uci = toUCI(mv);
      st = applyMove(st, mv);
      nodes.push({ state: st, fen: toFEN(st), move: mv, san, uci });
    }
    return { nodes };
  }

  /*************************************************************************
   * 2. DUAL-SIDE ECO DATABASE (3,865+ VARIATIONS + O(1) TRANSPOSITION MAP)
   *************************************************************************/
  const ECO_SEQ_MAP = new Map();
  const ECO_FEN_MAP = new Map();
  const ECO_CURATED_MAP = new Map();

  function inferViFamily(baseName) {
    const lo = baseName.toLowerCase();
    if (lo.includes("sicilian")) return "Phòng thủ Sicilian";
    if (lo.includes("french")) return "Phòng thủ Pháp";
    if (lo.includes("caro-kann")) return "Phòng thủ Caro-Kann";
    if (lo.includes("ruy lopez") || lo.includes("spanish")) return "Ván cờ Tây Ban Nha";
    if (lo.includes("italian") || lo.includes("giuoco") || lo.includes("evans")) return "Ván cờ Ý (Italian Game)";
    if (lo.includes("scotch")) return "Ván cờ Scotland";
    if (lo.includes("russian") || lo.includes("petrov")) return "Phòng thủ Petrov (Nga)";
    if (lo.includes("philidor")) return "Phòng thủ Philidor";
    if (lo.includes("king's gambit")) return "Gambit Vua";
    if (lo.includes("vienna")) return "Ván cờ Vienna";
    if (lo.includes("pirc")) return "Phòng thủ Pirc";
    if (lo.includes("modern")) return "Phòng thủ Hiện đại";
    if (lo.includes("alekhine")) return "Phòng thủ Alekhine";
    if (lo.includes("scandinavian")) return "Phòng thủ Scandinavian";
    if (lo.includes("queen's gambit")) return "Gambit Hậu (Queen's Gambit)";
    if (lo.includes("slav")) return "Phòng thủ Slav";
    if (lo.includes("london")) return "Hệ thống London";
    if (lo.includes("catalan")) return "Khai cuộc Catalan";
    if (lo.includes("nimzo-indian")) return "Phòng thủ Nimzo-Ấn Độ";
    if (lo.includes("queen's indian")) return "Phòng thủ Ấn Độ Hậu";
    if (lo.includes("king's indian")) return "Phòng thủ Ấn Độ Vua";
    if (lo.includes("grünfeld") || lo.includes("grunfeld")) return "Phòng thủ Grünfeld";
    if (lo.includes("benoni") || lo.includes("benko")) return "Phòng thủ Benoni / Benko";
    if (lo.includes("dutch")) return "Phòng thủ Hà Lan";
    if (lo.includes("english")) return "Khai cuộc Anh (English)";
    if (lo.includes("réti") || lo.includes("reti") || lo.includes("zukertort")) return "Khai cuộc Réti / Zukertort";
    if (lo.includes("bird")) return "Khai cuộc Bird";
    if (lo.includes("polish") || lo.includes("sokolsky")) return "Khai cuộc Ba Lan (1. b4)";
    if (lo.includes("larsen")) return "Khai cuộc Larsen (1. b3)";
    if (lo.includes("budapest")) return "Gambit Budapest";
    if (lo.includes("trompowsky")) return "Tấn công Trompowsky";
    if (lo.includes("torre")) return "Tấn công Torre";
    if (lo.includes("colle")) return "Hệ thống Colle";
    return baseName;
  }

  function inferEcoStyle(fullName, fallback) {
    const lo = fullName.toLowerCase();
    if (lo.includes("countergambit") || lo.includes("trap") || lo.includes("stafford") || lo.includes("traxler") || lo.includes("halloween")) return "Bẫy / Siêu lắt léo (Tricky)";
    if (lo.includes("gambit")) return "Gambit / Tấn công sắc bén";
    if (lo.includes("attack") || lo.includes("dragon") || lo.includes("najdorf") || lo.includes("king's indian") || lo.includes("winawer")) return "Sắc bén / Tấn công";
    if (lo.includes("exchange") || lo.includes("symmetrical")) return "Trao đổi / Cân bằng";
    if (lo.includes("closed") || lo.includes("london") || lo.includes("slav") || lo.includes("caro-kann") || lo.includes("berlin") || lo.includes("petrov")) return "Chắc chắn / Chiến lược";
    return fallback;
  }

  function findCuratedAncestor(moveKey) {
    const tok = moveKey.split(" ");
    for (let len = tok.length - 1; len >= 1; len--) {
      const e = ECO_CURATED_MAP.get(tok.slice(0, len).join(" "));
      if (e) return e;
    }
    return null;
  }

  for (const r of ECO_RAW) {
    const moveKey = r[7].trim().replace(/\s+/g, " ");
    const moves = moveKey.split(" ");
    let st = initState(), ok = true;
    for (const san of moves) {
      const mv = parseSAN(st, san);
      if (!mv) { ok = false; break; }
      st = applyMove(st, mv);
    }
    const entry = {
      eco: r[0], name: r[1], family: r[2], variation: r[3],
      whiteOpening: r[4], blackDefense: r[5], style: r[6],
      plies: moves.length, curated: true, fenKey: ok ? fenKey(toFEN(st)) : null
    };
    ECO_SEQ_MAP.set(moveKey, entry);
    ECO_CURATED_MAP.set(moveKey, entry);
    if (entry.fenKey) {
      const ex = ECO_FEN_MAP.get(entry.fenKey);
      if (!ex || entry.plies >= ex.plies) ECO_FEN_MAP.set(entry.fenKey, entry);
    }
  }

  for (const r of (window.CCL_OPENINGS_EXT || [])) {
    const [eco, fullName, moveKey, fKey] = r;
    if (ECO_SEQ_MAP.has(moveKey)) continue;
    const moves = moveKey.split(" ");
    const parent = findCuratedAncestor(moveKey);
    const colon = fullName.indexOf(":");
    const baseName = colon > 0 ? fullName.slice(0, colon).trim() : fullName;
    const subVar = colon > 0 ? fullName.slice(colon + 1).trim() : "Biến chính";
    const loBase = baseName.toLowerCase();
    const loSub = subVar.toLowerCase();
    let family, variation, whiteOpening, blackDefense, style;
    if (parent) {
      family = parent.family;
      variation = colon > 0 ? subVar : parent.variation;
      whiteOpening = (subVar !== "Biến chính" && (loSub.includes("attack") || loSub.includes("gambit") || loSub.includes("system")) && !parent.whiteOpening.includes(subVar))
        ? `${parent.whiteOpening} — ${subVar}` : parent.whiteOpening;
      blackDefense = (subVar !== "Biến chính" && (loSub.includes("defense") || loSub.includes("counter") || loSub.includes("declined") || loSub.includes("accepted")) && !parent.blackDefense.includes(subVar))
        ? `${parent.blackDefense} — ${subVar}` : parent.blackDefense;
      style = inferEcoStyle(fullName, parent.style);
    } else {
      family = inferViFamily(baseName);
      variation = subVar;
      const w1 = moves[0] || "", b1 = moves[1] || "";
      whiteOpening = (loBase.includes("defense") || loBase.includes("countergambit"))
        ? `${w1 ? "Mở 1. " + w1 : "Khai cuộc trung tâm"} chống ${baseName}${subVar !== "Biến chính" ? " (" + subVar + ")" : ""}`
        : `${baseName}${subVar !== "Biến chính" ? " — " + subVar : (w1 ? " (1. " + w1 + ")" : "")}`;
      blackDefense = (loBase.includes("defense") || loBase.includes("countergambit") || loBase.includes("gambit accepted"))
        ? `${baseName}${subVar !== "Biến chính" ? " — " + subVar : (b1 ? " (1... " + b1 + ")" : "")}`
        : `${b1 ? "Đáp trả 1... " + b1 : "Phản công linh hoạt"}${subVar !== "Biến chính" ? " (" + subVar + ")" : ""}`;
      style = inferEcoStyle(fullName, "Cân bằng / Linh hoạt");
    }
    const ext = { eco, name: fullName, family, variation, whiteOpening, blackDefense, style, plies: moves.length, curated: false, fenKey: fKey };
    ECO_SEQ_MAP.set(moveKey, ext);
    const curF = ECO_FEN_MAP.get(fKey);
    if (!curF || (!curF.curated && ext.plies > curF.plies)) ECO_FEN_MAP.set(fKey, ext);
  }

  function detectECO(nodes) {
    const len = Math.max(0, nodes.length - 1);
    const maxChk = Math.min(len, 36);
    const seq = [];
    const prefixes = [""];
    for (let i = 0; i < maxChk; i++) {
      seq.push(nodes[i + 1].san.replace(/[+#]/g, ""));
      prefixes.push(seq.join(" "));
    }
    let best = null, bestPlies = 0;
    for (let ply = maxChk; ply >= 1; ply--) {
      const e = ECO_SEQ_MAP.get(prefixes[ply]);
      if (e) { best = e; bestPlies = ply; break; }
    }
    for (let ply = maxChk; ply > bestPlies; ply--) {
      const tr = ECO_FEN_MAP.get(fenKey(nodes[ply].fen));
      if (tr) { best = tr; bestPlies = ply; break; }
    }
    if (best) return { ...best, bookPlies: bestPlies };
    const w1 = seq[0] || "", b1 = seq[1] || "";
    return {
      eco: "A00", name: `Khai cuộc tự do (${w1}${b1 ? " " + b1 : ""})`, family: "Khai cuộc tự do",
      variation: "Biến không chính thống",
      whiteOpening: w1 ? `Mở bài 1. ${w1}` : "Chưa xác định",
      blackDefense: b1 ? `Đáp trả 1... ${b1}` : "Chưa xác định",
      style: "Linh hoạt", bookPlies: 0
    };
  }

  /*************************************************************************
   * 3. SEE (STATIC EXCHANGE EVALUATION) FOR REAL SACRIFICE VERIFICATION
   *************************************************************************/
  function seeGain(state, sqR, sqC) {
    const st = cloneState(state);
    const target = st.board[sqR][sqC];
    if (!target) return 0;
    const vals = [];
    let side = st.turn;
    let curVal = PIECE_VAL[target.toLowerCase()] || 0;
    for (let step = 0; step < 12; step++) {
      const caps = legalMoves(st, side)
        .filter(m => m.to[0] === sqR && m.to[1] === sqC)
        .sort((a, b) => (PIECE_VAL[a.piece.toLowerCase()] || 10) - (PIECE_VAL[b.piece.toLowerCase()] || 10));
      if (!caps.length) break;
      const m = caps[0];
      vals.push(curVal);
      curVal = PIECE_VAL[(m.promo || m.piece).toLowerCase()] || 0;
      const next = applyMove(st, m);
      st.board = next.board; st.turn = next.turn; st.castling = next.castling; st.ep = next.ep;
      side = next.turn;
    }
    if (!vals.length) return 0;
    let acc = 0;
    for (let i = vals.length - 1; i >= 0; i--) acc = Math.max(0, vals[i] - acc);
    return acc;
  }

  /*************************************************************************
   * 4. ENGINES: STOCKFISH WEB (CDN BLOB WORKER) + FALLBACK MULTI-WORKER JS
   *************************************************************************/
  async function createStockfishWebWorker() {
    const blob = new Blob([`importScripts("${SF_CDN}");`], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Stockfish timeout")), 5500);
      worker.onerror = err => { clearTimeout(timer); reject(err); };
      worker.onmessage = e => {
        if (String(e.data).includes("uciok")) { clearTimeout(timer); resolve(); }
      };
      worker.postMessage("uci");
    });
    worker.postMessage("setoption name MultiPV value 2");
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Stockfish ready timeout")), 4000);
      worker.onmessage = e => { if (String(e.data).includes("readyok")) { clearTimeout(timer); resolve(); } };
      worker.postMessage("isready");
    });
    return { worker, url };
  }

  function sfSearchFen(worker, fen, turn, depth) {
    return new Promise(resolve => {
      let bestCpSide = 0, secondCpSide = null, bestUCI = null, bestPV = [];
      const sign = turn === "w" ? 1 : -1;
      worker.onmessage = e => {
        const line = String(e.data);
        if (line.startsWith("info ") && line.includes(" pv ")) {
          const mpvM = line.match(/\bmultipv (\d+)/);
          const mpv = mpvM ? parseInt(mpvM[1], 10) : 1;
          let cp = null;
          const cpM = line.match(/\bscore cp (-?\d+)/);
          const mateM = line.match(/\bscore mate (-?\d+)/);
          if (cpM) cp = parseInt(cpM[1], 10);
          else if (mateM) {
            const mv = parseInt(mateM[1], 10);
            cp = mv > 0 ? (99000 - mv * 2) : (-99000 - mv * 2);
          }
          if (cp !== null) {
            if (mpv === 1) {
              bestCpSide = cp;
              const pvPart = line.split(" pv ")[1].trim().split(/\s+/);
              bestUCI = pvPart[0] || bestUCI;
              bestPV = pvPart.slice(0, 6);
            } else if (mpv === 2) {
              secondCpSide = cp;
            }
          }
        } else if (line.startsWith("bestmove ")) {
          const bm = line.split(/\s+/)[1];
          if (bm && bm !== "(none)" && !bestUCI) bestUCI = bm;
          resolve({
            cpW: bestCpSide * sign,
            secondCpW: secondCpSide !== null ? secondCpSide * sign : null,
            bestUCI,
            bestPV
          });
        }
      };
      worker.postMessage("position fen " + fen);
      worker.postMessage("go depth " + depth);
    });
  }

  const JS_WORKER_CODE = `
    const FILES='abcdefgh';
    const isUp=c=>c&&c===c.toUpperCase();
    const pCol=c=>!c?null:(isUp(c)?'w':'b');
    const rcToSq=(r,c)=>FILES[c]+(8-r);
    function parseFEN(fen){
      const [bStr,turn,cas,ep,hm,fm]=fen.split(' ');
      const board=bStr.split('/').map(row=>{const a=[];for(const ch of row){if(/[1-8]/.test(ch))for(let i=0;i<+ch;i++)a.push(null);else a.push(ch);}return a;});
      return{board,turn,castling:{K:cas.includes('K'),Q:cas.includes('Q'),k:cas.includes('k'),q:cas.includes('q')},ep:ep==='-'?null:ep,halfmove:+hm||0,fullmove:+fm||1};
    }
    function cloneSt(s){return{board:s.board.map(r=>r.slice()),turn:s.turn,castling:{...s.castling},ep:s.ep,halfmove:s.halfmove,fullmove:s.fullmove};}
    function findK(b,col){const t=col==='w'?'K':'k';for(let r=0;r<8;r++)for(let c=0;c<8;c++)if(b[r][c]===t)return[r,c];return null;}
    function atk(b,r,c,by){
      const pd=by==='w'?1:-1,pc=by==='w'?'P':'p';
      if(r+pd>=0&&r+pd<8){if(c-1>=0&&b[r+pd][c-1]===pc)return true;if(c+1<8&&b[r+pd][c+1]===pc)return true;}
      const nc=by==='w'?'N':'n';
      for(const[dr,dc]of[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]){const nr=r+dr,cc=c+dc;if(nr>=0&&nr<8&&cc>=0&&cc<8&&b[nr][cc]===nc)return true;}
      const kc=by==='w'?'K':'k';
      for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){if(!dr&&!dc)continue;const nr=r+dr,cc=c+dc;if(nr>=0&&nr<8&&cc>=0&&cc<8&&b[nr][cc]===kc)return true;}
      const rc=by==='w'?'R':'r',qc=by==='w'?'Q':'q',bc=by==='w'?'B':'b';
      for(const[dr,dc]of[[-1,0],[1,0],[0,-1],[0,1]]){let nr=r+dr,cc=c+dc;while(nr>=0&&nr<8&&cc>=0&&cc<8){const p=b[nr][cc];if(p){if(p===rc||p===qc)return true;break;}nr+=dr;cc+=dc;}}
      for(const[dr,dc]of[[-1,-1],[-1,1],[1,-1],[1,1]]){let nr=r+dr,cc=c+dc;while(nr>=0&&nr<8&&cc>=0&&cc<8){const p=b[nr][cc];if(p){if(p===bc||p===qc)return true;break;}nr+=dr;cc+=dc;}}
      return false;
    }
    function inChk(b,col){const k=findK(b,col);return k?atk(b,k[0],k[1],col==='w'?'b':'w'):false;}
    function gen(st,col){
      const mv=[],b=st.board,en=col==='w'?'b':'w';
      for(let r=0;r<8;r++)for(let c=0;c<8;c++){
        const p=b[r][c];if(!p||pCol(p)!==col)continue;const pt=p.toLowerCase();
        if(pt==='p'){
          const d=col==='w'?-1:1,sr=col==='w'?6:1,pr=col==='w'?0:7,nr=r+d;
          if(nr>=0&&nr<8&&!b[nr][c]){if(nr===pr)for(const q of['q','r','b','n'])mv.push({from:[r,c],to:[nr,c],piece:p,promo:col==='w'?q.toUpperCase():q});else{mv.push({from:[r,c],to:[nr,c],piece:p});if(r===sr&&!b[r+2*d][c])mv.push({from:[r,c],to:[r+2*d,c],piece:p,doublePush:true});}}
          for(const dc of[-1,1]){const nc=c+dc;if(nr>=0&&nr<8&&nc>=0&&nc<8){const t=b[nr][nc];if(t&&pCol(t)===en){if(nr===pr)for(const q of['q','r','b','n'])mv.push({from:[r,c],to:[nr,nc],piece:p,capture:t,promo:col==='w'?q.toUpperCase():q});else mv.push({from:[r,c],to:[nr,nc],piece:p,capture:t});}else if(st.ep&&rcToSq(nr,nc)===st.ep)mv.push({from:[r,c],to:[nr,nc],piece:p,capture:b[r][nc],isEP:true});}}
        }else if(pt==='n'){for(const[dr,dc]of[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]){const nr=r+dr,nc=c+dc;if(nr>=0&&nr<8&&nc>=0&&nc<8){const t=b[nr][nc];if(!t||pCol(t)===en)mv.push({from:[r,c],to:[nr,nc],piece:p,capture:t||null});}}}
        else if(pt==='b'||pt==='r'||pt==='q'){const ds=[];if(pt!=='r')ds.push([-1,-1],[-1,1],[1,-1],[1,1]);if(pt!=='b')ds.push([-1,0],[1,0],[0,-1],[0,1]);for(const[dr,dc]of ds){let nr=r+dr,nc=c+dc;while(nr>=0&&nr<8&&nc>=0&&nc<8){const t=b[nr][nc];if(!t)mv.push({from:[r,c],to:[nr,nc],piece:p,capture:null});else{if(pCol(t)===en)mv.push({from:[r,c],to:[nr,nc],piece:p,capture:t});break;}nr+=dr;nc+=dc;}}}
        else if(pt==='k'){for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){if(!dr&&!dc)continue;const nr=r+dr,nc=c+dc;if(nr>=0&&nr<8&&nc>=0&&nc<8){const t=b[nr][nc];if(!t||pCol(t)===en)mv.push({from:[r,c],to:[nr,nc],piece:p,capture:t||null});}}
          if(col==='w'&&r===7&&c===4&&!inChk(b,'w')){if(st.castling.K&&!b[7][5]&&!b[7][6]&&!atk(b,7,5,'b')&&!atk(b,7,6,'b'))mv.push({from:[7,4],to:[7,6],piece:p,castle:'K'});if(st.castling.Q&&!b[7][3]&&!b[7][2]&&!b[7][1]&&!atk(b,7,3,'b')&&!atk(b,7,2,'b'))mv.push({from:[7,4],to:[7,2],piece:p,castle:'Q'});}
          if(col==='b'&&r===0&&c===4&&!inChk(b,'b')){if(st.castling.k&&!b[0][5]&&!b[0][6]&&!atk(b,0,5,'w')&&!atk(b,0,6,'w'))mv.push({from:[0,4],to:[0,6],piece:p,castle:'k'});if(st.castling.q&&!b[0][3]&&!b[0][2]&&!b[0][1]&&!atk(b,0,3,'w')&&!atk(b,0,2,'w'))mv.push({from:[0,4],to:[0,2],piece:p,castle:'q'});}}
      }
      return mv;
    }
    function app(st,mv){
      const n=cloneSt(st),b=n.board,[fr,fc]=mv.from,[tr,tc]=mv.to,p=b[fr][fc];
      b[fr][fc]=null;if(mv.isEP)b[fr][tc]=null;b[tr][tc]=mv.promo?mv.promo:p;
      if(mv.castle==='K'){b[7][5]=b[7][7];b[7][7]=null;}if(mv.castle==='Q'){b[7][3]=b[7][0];b[7][0]=null;}
      if(mv.castle==='k'){b[0][5]=b[0][7];b[0][7]=null;}if(mv.castle==='q'){b[0][3]=b[0][0];b[0][0]=null;}
      if(p==='K'){n.castling.K=false;n.castling.Q=false;}if(p==='k'){n.castling.k=false;n.castling.q=false;}
      if((fr===7&&fc===0)||(tr===7&&tc===0))n.castling.Q=false;if((fr===7&&fc===7)||(tr===7&&tc===7))n.castling.K=false;
      if((fr===0&&fc===0)||(tr===0&&tc===0))n.castling.q=false;if((fr===0&&fc===7)||(tr===0&&tc===7))n.castling.k=false;
      n.ep=mv.doublePush?rcToSq((fr+tr)/2,fc):null;n.turn=st.turn==='w'?'b':'w';return n;
    }
    function leg(st){return gen(st,st.turn).filter(m=>!inChk(app(st,m).board,st.turn));}
    function uci(m){return rcToSq(m.from[0],m.from[1])+rcToSq(m.to[0],m.to[1])+(m.promo?m.promo.toLowerCase():'');}
    const PV={p:100,n:320,b:335,r:500,q:920,k:0};
    const PST={
      p:[0,0,0,0,0,0,0,0,50,50,50,50,50,50,50,50,10,10,20,30,30,20,10,10,5,5,10,27,27,10,5,5,0,0,0,22,22,0,0,0,5,-5,-10,0,0,-10,-5,5,5,10,10,-20,-20,10,10,5,0,0,0,0,0,0,0,0],
      n:[-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,0,0,0,0,-20,-40,-30,0,10,15,15,10,0,-30,-30,5,15,20,20,15,5,-30,-30,0,15,20,20,15,0,-30,-30,5,10,15,15,10,5,-30,-40,-20,0,5,5,0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50],
      b:[-20,-10,-10,-10,-10,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,10,10,5,0,-10,-10,5,5,10,10,5,5,-10,-10,0,10,10,10,10,0,-10,-10,10,10,10,10,10,10,-10,-10,5,0,0,0,0,5,-10,-20,-10,-10,-10,-10,-10,-10,-20],
      r:[0,0,0,0,0,0,0,0,5,10,10,10,10,10,10,5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,0,0,0,5,5,0,0,0],
      q:[-20,-10,-10,-5,-5,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,5,5,5,0,-10,-5,0,5,5,5,5,0,-5,0,0,5,5,5,5,0,-5,-10,5,5,5,5,5,0,-10,-10,0,5,0,0,0,0,-10,-20,-10,-10,-5,-5,-10,-10,-20],
      k:[-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-20,-30,-30,-40,-40,-30,-30,-20,-10,-20,-20,-20,-20,-20,-20,-10,20,20,0,0,0,0,20,20,20,30,10,0,0,10,30,20]
    };
    function ev(st){
      let sc=0,wb=0,bb=0;const b=st.board;
      for(let r=0;r<8;r++)for(let c=0;c<8;c++){
        const p=b[r][c];if(!p)continue;const pt=p.toLowerCase(),w=isUp(p);
        const idx=(w?r:7-r)*8+c,v=PV[pt]+PST[pt][idx];
        if(w){sc+=v;if(pt==='b')wb++;}else{sc-=v;if(pt==='b')bb++;}
      }
      if(wb>=2)sc+=30;if(bb>=2)sc-=30;
      return st.turn==='w'?sc:-sc;
    }
    function ord(ms){return ms.sort((a,b)=>((b.capture?PV[b.capture.toLowerCase()]*10-PV[b.piece.toLowerCase()]:0)+(b.promo?850:0))-((a.capture?PV[a.capture.toLowerCase()]*10-PV[a.piece.toLowerCase()]:0)+(a.promo?850:0)));}
    function q(st,a,b,qd){
      const sp=ev(st);if(sp>=b)return b;if(a<sp)a=sp;if(qd<=0)return sp;
      const caps=ord(leg(st).filter(m=>m.capture||m.promo));
      for(const m of caps){const sc=-q(app(st,m),-b,-a,qd-1);if(sc>=b)return b;if(sc>a)a=sc;}
      return a;
    }
    function ab(st,d,a,b,ply,qd,pv){
      const ms=leg(st);if(!ms.length)return inChk(st.board,st.turn)?-99000+ply:0;
      if(d===0)return q(st,a,b,qd);
      ord(ms);let best=-Infinity;
      for(const m of ms){
        const childPv=[];
        const sc=-ab(app(st,m),d-1,-b,-a,ply+1,qd,childPv);
        if(sc>best){best=sc;if(pv){pv.length=0;pv.push(uci(m),...childPv);}}
        if(sc>a)a=sc;if(a>=b)break;
      }
      return best;
    }
    self.onmessage=e=>{
      const {id,fen,depth,qDepth}=e.data;
      const st=parseFEN(fen),ms=leg(st);
      if(!ms.length){self.postMessage({id,cpW:inChk(st.board,st.turn)?(st.turn==='w'?-99000:99000):0,bestUCI:null,secondCpW:null,bestPV:[]});return;}
      ord(ms);
      const scored=[];
      for(const m of ms){
        const childPv=[];
        const sc=-ab(app(st,m),depth-1,-Infinity,Infinity,1,qDepth,childPv);
        scored.push({uci:uci(m),sc,pv:[uci(m),...childPv]});
      }
      scored.sort((a,b)=>b.sc-a.sc);
      const sign=st.turn==='w'?1:-1;
      self.postMessage({
        id, cpW:scored[0].sc*sign,
        secondCpW:scored[1]?scored[1].sc*sign:null,
        bestUCI:scored[0].uci, bestPV:scored[0].pv.slice(0,6)
      });
    };
  `;

  /*************************************************************************
   * 5. STRICT CHESS.COM GRADING (12 CLASSES + TRICKY !? + FORCED + TURNING POINTS)
   *************************************************************************/
  const cpToWinPct = cp => {
    if (cp >= 90000) return 100;
    if (cp <= -90000) return 0;
    const c = Math.max(-2000, Math.min(2000, cp));
    return 100 / (1 + Math.exp(-0.00385 * c));
  };
  const moveAccFromDrop = (drop, strict) => {
    const d = Math.max(0, drop);
    if (d <= 0.25) return 100;
    const k = strict ? 0.052 : 0.04354;
    return Math.max(0, Math.min(100, 103.1668 * Math.exp(-k * d) - 3.1669));
  };
  const estEloFromAcc = acc => Math.round(Math.max(300, Math.min(3100, 300 + Math.pow(Math.max(0, Math.min(100, acc)) / 100, 3.0) * 2650)));
  const fmtEval = cp => Math.abs(cp) > 90000
    ? ((cp > 0 ? "+M" : "-M") + Math.max(1, Math.round((99000 - Math.abs(cp)) / 2)))
    : ((cp > 0 ? "+" : "") + (cp / 100).toFixed(2));

  function computeCaps2Acc(accs, weights) {
    if (!accs.length) return 0;
    let wSum = 0, wTot = 0, hSum = 0;
    for (let i = 0; i < accs.length; i++) {
      const a = Math.max(1, accs[i]);
      wSum += a * weights[i]; wTot += weights[i];
      hSum += 1 / a;
    }
    const wAvg = wSum / Math.max(1e-6, wTot);
    const hAvg = accs.length / Math.max(1e-6, hSum);
    return Math.max(0, Math.min(100, 0.55 * wAvg + 0.45 * hAvg));
  }

  function detectMotifs(preNode, postNode, cls, bestSide, playedSide, isSac, enPrise, oppTrapGap, trapHit, isUnderpromo) {
    const motifs = [], st = postNode.state, mv = postNode.move, side = pCol(mv.piece);
    if (bestSide > 90000 && playedSide < 90000) motifs.push(`Bỏ lỡ chiếu hết M${Math.max(1, Math.round((99000 - bestSide)/2))}`);
    if (playedSide < -90000 && bestSide > -90000) motifs.push(`Cho phép chiếu hết M${Math.max(1, Math.round((99000 - Math.abs(playedSide))/2))}`);
    if (isSac) motifs.push(`Thí quân (${PIECE_NAME_VI[mv.piece.toLowerCase()]} tại ${rcToSq(mv.to[0], mv.to[1])})`);
    else if (enPrise && ["blunder","mistake"].includes(cls)) motifs.push(`Treo quân (${enPrise})`);
    if (cls === "tricky") {
      if (isUnderpromo) motifs.push(`Phong cấp bất ngờ (=${mv.promo.toUpperCase()})`);
      if (trapHit) motifs.push("Đối thủ đã sập bẫy!");
      else if (oppTrapGap >= 12) motifs.push(`Gài bẫy khó (Δ ${oppTrapGap.toFixed(0)}% nếu đi sai)`);
    }
    if (cls === "forced") motifs.push("Chỉ có 1 nước hợp lệ duy nhất");
    if (inCheck(st.board, st.turn)) motifs.push("Nước chiếu gây sức ép");
    const p = st.board[mv.to[0]][mv.to[1]];
    if (p) {
      const atkTargets = genPseudo(st, side).filter(m => m.from[0] === mv.to[0] && m.from[1] === mv.to[1] && m.capture && PIECE_VAL[m.capture.toLowerCase()] >= 3);
      if (atkTargets.length >= 2) {
        motifs.push(`Bắt đôi (Fork): ${atkTargets.slice(0,2).map(m => `${PIECE_NAME_VI[m.capture.toLowerCase()]} ${rcToSq(m.to[0],m.to[1])}`).join(" & ")}`);
      }
    }
    if (cls === "great") motifs.push("Nước duy nhất / Độc chiêu");
    if (mv.castle) motifs.push("Nhập thành an toàn");
    return motifs;
  }

  function buildExplanation(m, eco) {
    const sv = m.side === "w" ? "Trắng" : "Đen";
    if (m.cls === "book") {
      return `Nước lý thuyết trong ${eco.eco} — ${eco.name} (${eco.variation}). Trắng: ${eco.whiteOpening}. Đen: ${eco.blackDefense}.`;
    }
    if (m.cls === "forced") return `${m.label} là nước đi bắt buộc duy nhất của ${sv} trong thế cờ này.`;
    if (m.cls === "brilliant") return `${sv} tung đòn thí quân thiên tài ${m.label}! Dù đặt quân vào thế nguy hiểm, đánh giá vẫn giữ ở mức ${fmtEval(m.cpW)}.`;
    if (m.cls === "tricky") {
      const extra = m.trapSucceeded
        ? " Thực tế đối thủ đã sập bẫy ngay ở nước đáp trả!"
        : ` Đối thủ chỉ có rất ít phương án gỡ đúng (đi sai sẽ mất ~${m.oppTrapGapEP.toFixed(0)}% Win%).`;
      return `${sv} đi nước lắt léo (Tricky) ${m.label}!${extra}`;
    }
    if (m.cls === "great") return `${sv} tìm ra nước cực kỳ chuẩn xác ${m.label}, vượt trội rõ rệt so với mọi lựa chọn khác (${fmtEval(m.cpW)}).`;
    if (m.cls === "miss") return `Đáng tiếc! ${sv} có đòn mạnh ${m.bestSAN || m.bestUCI} nhưng chọn ${m.san}, đánh rơi ${m.winDrop.toFixed(1)}% Win%.`;
    if (m.cls === "blunder") return `Sai lầm nghiêm trọng! ${m.label} khiến ${sv} mất ${m.winDrop.toFixed(1)}% Win% (Eval ${fmtEval(m.preCpW)} → ${fmtEval(m.cpW)}). Tốt hơn nên đi ${m.bestSAN || m.bestUCI}.`;
    if (m.cls === "mistake") return `${m.label} là sai lầm làm sụt ${m.winDrop.toFixed(1)}% Win%. ${sv} nên ưu tiên ${m.bestSAN || m.bestUCI}.`;
    if (m.cls === "inaccuracy") return `${m.label} hơi thiếu chính xác (mất ${m.winDrop.toFixed(1)}% Win%). Gợi ý tối ưu: ${m.bestSAN || m.bestUCI}.`;
    return `${m.label} là nước đi chắc chắn của ${sv} (Eval ${fmtEval(m.cpW)}).`;
  }

  function computeTurningPoints(moves) {
    const scored = [];
    for (const m of moves) {
      const epBeforeW = cpToWinPct(m.preCpW);
      const epAfterW = cpToWinPct(m.cpW);
      const swing = Math.abs(epAfterW - epBeforeW);
      const crossed = (epBeforeW >= 58 && epAfterW <= 45) || (epBeforeW <= 42 && epAfterW >= 55);
      let impact = swing;
      if (crossed) impact += 18;
      if (m.cls === "brilliant") impact += 22;
      if (m.cls === "tricky" && m.trapSucceeded) impact += 14;
      if (m.cls === "miss" || m.cls === "blunder") impact += 10;
      if (impact < 11 && m.cls !== "brilliant") continue;
      let tag = "BƯỚC NGOẶT LỚN";
      if (m.cls === "brilliant") tag = "ĐÒN THIÊN TÀI !!";
      else if (m.cls === "tricky") tag = "NƯỚC BẪY TRICKY !?";
      else if (crossed) tag = "ĐẢO CHIỀU CỤC DIỆN";
      else if (m.cls === "miss") tag = "BỎ LỠ CƠ HỘI THẮNG";
      else if (m.cls === "blunder") tag = "SAI LẦM ĐỊNH ĐOẠT";
      scored.push({ move: m, swing, impact, tag });
    }
    scored.sort((a, b) => b.impact - a.impact);
    const chosen = [];
    for (const cand of scored) {
      if (chosen.some(x => Math.abs(x.move.ply - cand.move.ply) <= 2)) continue;
      chosen.push({ ...cand, rank: chosen.length + 1 });
      if (chosen.length >= 3) break;
    }
    return chosen;
  }

  /*************************************************************************
   * 6. APP STATE, 60FPS CANVAS FX & RENDERING
   *************************************************************************/
  let playerSide = "w";
  let strictChessCom = true;
  let curReport = null;
  let curPly = 0;
  let flipped = false;
  let showBestArrow = true;
  let fxEnabled = true;
  let playTimer = null;
  let cancelFlag = false;
  let critFilter = "all";
  let libCat = "all";
  let pvMode = "actual", pvLine = [], pvIdx = 0;
  let particles = [], fxRaf = null, activeGhost = null;

  function toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(t._tm);
    t._tm = setTimeout(() => t.classList.remove("show"), 2600);
  }

  function switchTab(id) {
    document.getElementById("welcomeState").classList.add("hidden");
    ["report","critical","board","library","lichess"].forEach(k => {
      document.getElementById("tab-" + k).classList.toggle("hidden", k !== id);
    });
    document.querySelectorAll("#mainTabs .tab-btn").forEach(b => {
      b.classList.remove("active","active-purple","active-teal");
      if (b.dataset.tab === id) {
        if (id === "library") b.classList.add("active-purple");
        else if (id === "lichess") b.classList.add("active-teal");
        else b.classList.add("active");
      }
    });
    if (id === "board" && curReport) renderBoardView(false);
  }

  function setSide(s) {
    playerSide = s;
    document.getElementById("hdrSideW").className = s === "w" ? "px-2.5 py-1 bg-[#2b4c6f] text-white" : "px-2.5 py-1 text-[#96a7ba] hover:text-white";
    document.getElementById("hdrSideB").className = s === "b" ? "px-2.5 py-1 bg-[#2b4c6f] text-white" : "px-2.5 py-1 text-[#96a7ba] hover:text-white";
  }

  function updateDepthSelect() {
    const eng = document.getElementById("engineSelect").value;
    const ds = document.getElementById("depthSelect");
    if (eng === "stockfish") {
      ds.innerHTML = `<option value="10">D10 (Nhanh)</option><option value="12" selected>D12 (Chuẩn)</option><option value="14">D14 (Sâu)</option>`;
    } else {
      ds.innerHTML = `<option value="2">D2 (Nhanh)</option><option value="3" selected>D3 (Cân bằng)</option><option value="4">D4 (Sâu)</option><option value="4q">D4+Q (Rất sâu)</option>`;
    }
  }

  /*************************************************************************
   * 7. ANALYSIS PIPELINE
   *************************************************************************/
  async function startAnalysis() {
    const raw = document.getElementById("pgnInput").value.trim();
    const errEl = document.getElementById("inputErr");
    errEl.classList.add("hidden");
    const parsed = parsePgnGame(raw);
    if (parsed.error) { errEl.textContent = parsed.error; errEl.classList.remove("hidden"); return; }

    const nodes = parsed.nodes;
    const eco = detectECO(nodes);
    const wantSf = document.getElementById("engineSelect").value === "stockfish";
    const dVal = document.getElementById("depthSelect").value;
    const depth = parseInt(dVal, 10) || 12;
    const qDepth = dVal === "4q" ? 4 : 2;
    const nWorkers = parseInt(document.getElementById("workerSlider").value, 10) || 4;

    cancelFlag = false;
    document.getElementById("btnCancelAnalyze").classList.remove("hidden");
    document.getElementById("progWrap").classList.remove("hidden");
    document.getElementById("progFill").style.width = "0%";

    const results = new Array(nodes.length);
    let sourceLabel = "";
    let usedSf = false;

    if (wantSf) {
      document.getElementById("progText").textContent = "Đang khởi động Stockfish Web (MultiPV 2)...";
      let sfObj = null;
      try {
        sfObj = await createStockfishWebWorker();
        usedSf = true;
        sourceLabel = `Stockfish Web · D${depth} · ${strictChessCom ? "Gắt Chess.com" : "Tiêu chuẩn"}`;
        for (let i = 0; i < nodes.length; i++) {
          if (cancelFlag) break;
          const r = await sfSearchFen(sfObj.worker, nodes[i].fen, nodes[i].state.turn, depth);
          results[i] = r;
          document.getElementById("progFill").style.width = Math.round(((i + 1) / nodes.length) * 100) + "%";
          document.getElementById("progText").textContent = `Stockfish đang chấm nước ${i + 1} / ${nodes.length} (${fmtEval(r.cpW)})`;
        }
      } catch {
        usedSf = false;
        toast("Stockfish CDN tạm bận — chuyển sang Engine CPU Đa luồng!");
      } finally {
        if (sfObj) { sfObj.worker.terminate(); URL.revokeObjectURL(sfObj.url); }
      }
    }

    if (!usedSf && !cancelFlag) {
      const jsDepth = wantSf ? 3 : depth;
      sourceLabel = `CPU Đa luồng · D${jsDepth} · ${strictChessCom ? "Gắt Chess.com" : "Tiêu chuẩn"}`;
      document.getElementById("progText").textContent = `Đang chạy ${nWorkers} luồng Web Worker...`;
      let doneCount = 0, nextIdx = 0;
      const blobUrl = URL.createObjectURL(new Blob([JS_WORKER_CODE], { type: "application/javascript" }));
      const workers = Array.from({ length: Math.min(nWorkers, nodes.length) }, () => new Worker(blobUrl));
      await new Promise(resolve => {
        const dispatch = w => {
          if (cancelFlag || nextIdx >= nodes.length) { if (doneCount >= nodes.length || cancelFlag) resolve(); return; }
          const id = nextIdx++;
          w.postMessage({ id, fen: nodes[id].fen, depth: jsDepth, qDepth });
        };
        workers.forEach(w => {
          w.onmessage = ev => {
            const { id, cpW, secondCpW, bestUCI, bestPV } = ev.data;
            results[id] = { cpW, secondCpW, bestUCI, bestPV: bestPV || [] };
            doneCount++;
            document.getElementById("progFill").style.width = Math.round((doneCount / nodes.length) * 100) + "%";
            document.getElementById("progText").textContent = `Đang phân tích nước ${doneCount} / ${nodes.length} (${fmtEval(cpW)})`;
            if (doneCount >= nodes.length || cancelFlag) resolve(); else dispatch(w);
          };
          dispatch(w);
        });
      });
      workers.forEach(w => w.terminate());
      URL.revokeObjectURL(blobUrl);
    }

    document.getElementById("btnCancelAnalyze").classList.add("hidden");
    document.getElementById("progWrap").classList.add("hidden");
    if (cancelFlag) return;

    const moves = [];
    const stats = { w: { acc: 0, n: 0, elo: 0, counts: {} }, b: { acc: 0, n: 0, elo: 0, counts: {} } };
    CLS_ORDER.forEach(k => { stats.w.counts[k] = 0; stats.b.counts[k] = 0; });
    const accLists = { w: [], b: [] }, wLists = { w: [], b: [] };
    const phAcc = { w: { opening:[], tactics:[], strategy:[], endgame:[] }, b: { opening:[], tactics:[], strategy:[], endgame:[] } };
    let prevCls = null;

    for (let i = 1; i < nodes.length; i++) {
      const pre = results[i - 1], post = results[i];
      const side = i % 2 === 1 ? "w" : "b";
      const sign = side === "w" ? 1 : -1;
      const preLegal = legalMoves(nodes[i - 1].state);
      const playedBest = pre.bestUCI && pre.bestUCI === nodes[i].uci;

      const bestSide = pre.cpW * sign;
      const secondSide = pre.secondCpW !== null ? pre.secondCpW * sign : bestSide - 220;
      const playedSide = playedBest ? bestSide : post.cpW * sign;
      const lossCP = playedBest ? 0 : Math.max(0, bestSide - playedSide);

      const preEP = side === "w" ? cpToWinPct(pre.cpW) : 100 - cpToWinPct(pre.cpW);
      const postEP = playedBest ? preEP : (side === "w" ? cpToWinPct(post.cpW) : 100 - cpToWinPct(post.cpW));
      const secEP = pre.secondCpW !== null ? (side === "w" ? cpToWinPct(pre.secondCpW) : 100 - cpToWinPct(pre.secondCpW)) : preEP - 25;
      const winDrop = Math.max(0, preEP - postEP);

      // Opponent trap gap for TRICKY (!?)
      const oppSign = -sign;
      const oppBestEP = side === "w" ? (100 - cpToWinPct(post.cpW)) : cpToWinPct(post.cpW);
      const oppSecEP = post.secondCpW !== null ? (side === "w" ? (100 - cpToWinPct(post.secondCpW)) : cpToWinPct(post.secondCpW)) : oppBestEP;
      const oppTrapGapEP = Math.max(0, oppBestEP - oppSecEP);
      let oppNextDrop = 0;
      if (i + 1 < nodes.length && results[i + 1]) {
        const oppAfterEP = side === "w" ? (100 - cpToWinPct(results[i + 1].cpW)) : cpToWinPct(results[i + 1].cpW);
        oppNextDrop = Math.max(0, oppBestEP - oppAfterEP);
      }
      const trapSucceeded = oppNextDrop >= 12.0;

      const inBook = i <= eco.bookPlies && winDrop <= 6.5;
      const isForced = preLegal.length <= 1;
      const mv = nodes[i].move;
      const mVal = PIECE_VAL[mv.piece.toLowerCase()] || 0;
      const cVal = mv.capture ? (PIECE_VAL[mv.capture.toLowerCase()] || 0) : 0;
      const destOppGain = seeGain(nodes[i].state, mv.to[0], mv.to[1]);
      const netSac = destOppGain - cVal;
      const isUnderpromo = !!(mv.promo && mv.promo.toLowerCase() !== "q");
      const isDirectRecapture = !!(i >= 2 && nodes[i - 1].move && nodes[i - 1].move.capture
        && mv.capture && mv.to[0] === nodes[i - 1].move.to[0] && mv.to[1] === nodes[i - 1].move.to[1]);
      const isSac = !inBook && !isForced && mVal >= 3 && netSac >= 2 && preLegal.length >= 2
        && playedSide >= -60 && lossCP <= 35 && winDrop <= 2.2 && bestSide < 90000;

      const enPrise = (mVal >= 3 && destOppGain >= 3 && netSac >= 2)
        ? `${PIECE_NAME_VI[mv.piece.toLowerCase()]} ${rcToSq(mv.to[0], mv.to[1])}` : null;

      let cls = "good";
      if (inBook) cls = "book";
      else if (isForced) cls = "forced";
      else if (isSac && (playedSide >= 120 || preEP - secEP >= 8 || winDrop <= 1.0)) cls = "brilliant";
      else if (!isDirectRecapture && preLegal.length >= 2 && winDrop <= 1.5 && lossCP <= 22 && (preEP - secEP >= 12.5) && secEP < 84) cls = "great";
      else if (winDrop <= 6.5 && playedSide >= -160 && (isUnderpromo || oppTrapGapEP >= 12.0 || (trapSucceeded && oppTrapGapEP >= 5.5))) cls = "tricky";
      else if (playedSide < -90000 && bestSide > -90000) cls = "blunder";
      else if (bestSide > 90000 && playedSide < 90000) cls = "miss";
      else if (strictChessCom) {
        if (winDrop >= 18.5 || lossCP >= 220 || (preEP >= 65 && postEP <= 42)) cls = "blunder";
        else if ((["mistake","blunder"].includes(prevCls) || bestSide >= 250) && (winDrop >= 9.5 || lossCP >= 120) && postEP >= 40) cls = "miss";
        else if (winDrop >= 9.5 || lossCP >= 110) cls = "mistake";
        else if (winDrop >= 4.5 || lossCP >= 50) cls = "inaccuracy";
        else if (playedBest || (winDrop <= 0.3 && lossCP <= 8)) cls = "best";
        else if (winDrop <= 2.0 && lossCP <= 25) cls = "excellent";
        else cls = "good";
      } else {
        if ((winDrop >= 22 && lossCP >= 260) || lossCP >= 300) cls = "blunder";
        else if ((["mistake","blunder"].includes(prevCls) || bestSide >= 280) && lossCP >= 150 && playedSide >= -100) cls = "miss";
        else if (lossCP >= 140 || winDrop >= 12) cls = "mistake";
        else if (lossCP >= 70 || winDrop >= 6) cls = "inaccuracy";
        else if (playedBest || lossCP <= 12) cls = "best";
        else if (lossCP <= 35) cls = "excellent";
        else cls = "good";
      }

      const acc = (cls === "book" || cls === "forced") ? 100 : moveAccFromDrop(winDrop, strictChessCom);
      const volWeight = 0.5 + Math.min(3.5, Math.abs(preEP - 50) < 35 ? 1.4 : 0.7) + (CRIT_SET.has(cls) ? 0.6 : 0);
      prevCls = cls;
      stats[side].counts[cls]++;
      stats[side].n++;
      accLists[side].push(acc);
      wLists[side].push(volWeight);

      let mat = 0;
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const p = nodes[i].state.board[r][c];
        if (p && p.toLowerCase() !== "k") mat += PIECE_VAL[p.toLowerCase()] || 0;
      }
      const phase = i <= 14 ? "Khai cuộc" : (mat <= 26 ? "Tàn cuộc" : "Trung cuộc");
      if (i <= 14) phAcc[side].opening.push(acc);
      else if (mat <= 26) phAcc[side].endgame.push(acc);
      else { phAcc[side].strategy.push(acc); if (CRIT_SET.has(cls)) phAcc[side].tactics.push(acc); }

      const bestMvObj = pre.bestUCI ? preLegal.find(m => toUCI(m) === pre.bestUCI) : null;
      const bestSAN = bestMvObj ? toSAN(nodes[i - 1].state, bestMvObj) : pre.bestUCI;
      const pvSANs = pvUCIsToSANs(nodes[i - 1].state, pre.bestPV);
      const motifs = detectMotifs(nodes[i - 1], nodes[i], cls, bestSide, playedSide, isSac, enPrise, oppTrapGapEP, trapSucceeded, isUnderpromo);

      const mObj = {
        ply: i, side, san: nodes[i].san, uci: nodes[i].uci,
        label: `${Math.ceil(i / 2)}.${side === "w" ? "" : ".."} ${nodes[i].san}`,
        preCpW: pre.cpW, cpW: post.cpW, lossCP, winDrop, oppTrapGapEP, trapSucceeded,
        acc, cls, phase, bestUCI: pre.bestUCI, bestSAN, bestPV: pre.bestPV, pvSANs, motifs, explanation: ""
      };
      mObj.explanation = buildExplanation(mObj, eco);
      moves.push(mObj);
    }

    stats.w.acc = computeCaps2Acc(accLists.w, wLists.w);
    stats.b.acc = computeCaps2Acc(accLists.b, wLists.b);
    stats.w.elo = estEloFromAcc(stats.w.acc);
    stats.b.elo = estEloFromAcc(stats.b.acc);
    const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 85;
    const phases = {
      w: { opening: avg(phAcc.w.opening), tactics: avg(phAcc.w.tactics), strategy: avg(phAcc.w.strategy), endgame: avg(phAcc.w.endgame) },
      b: { opening: avg(phAcc.b.opening), tactics: avg(phAcc.b.tactics), strategy: avg(phAcc.b.strategy), endgame: avg(phAcc.b.endgame) }
    };

    const rep = {
      id: Date.now(), date: new Date().toLocaleString("vi-VN"),
      playerSide, eco, nodes, moves, stats, phases,
      evals: results.map(r => r ? r.cpW : 0),
      source: sourceLabel,
      turningPoints: computeTurningPoints(moves)
    };
    rep.narrative = buildNarrative(rep);

    document.getElementById("inputPanel").classList.add("hidden");
    curReport = rep; curPly = 0; flipped = playerSide === "b"; pvMode = "actual"; critFilter = "all";
    saveToHistory(rep);
    renderReport();
    renderCriticalTab();
    renderBoardView(false);
    switchTab("report");
  }

  function buildNarrative(rep) {
    const y = rep.playerSide, o = y === "w" ? "b" : "w";
    const ys = rep.stats[y], os = rep.stats[o], yp = rep.phases[y], op = rep.phases[o];
    const youStrengths = [];
    if (yp.opening >= 80) youStrengths.push(`Khai cuộc chắc chắn (${yp.opening.toFixed(1)}% trong ${rep.eco.eco}).`);
    if (ys.counts.brilliant > 0) youStrengths.push(`Tìm ra ${ys.counts.brilliant} đòn Thiên tài (!!) sắc bén.`);
    if (ys.counts.tricky > 0) youStrengths.push(`Tạo được ${ys.counts.tricky} nước lắt léo (!?) gây khó cho đối thủ.`);
    if (yp.endgame >= 80) youStrengths.push(`Chuyển hóa tàn cuộc gọn gàng (${yp.endgame.toFixed(1)}%).`);
    if (!youStrengths.length) youStrengths.push(`Hoàn thành ván đấu với độ chính xác ${ys.acc.toFixed(1)}%.`);

    const youWeaknesses = [];
    if (ys.counts.blunder > 0) youWeaknesses.push(`Mắc ${ys.counts.blunder} nước ngớ ngẩn (??).`);
    if (ys.counts.miss > 0) youWeaknesses.push(`Bỏ lỡ ${ys.counts.miss} cơ hội chiến thắng (×).`);
    if (ys.counts.mistake > 0) youWeaknesses.push(`Mắc ${ys.counts.mistake} sai lầm (?).`);
    if (ys.counts.inaccuracy > 0) youWeaknesses.push(`Để lọt ${ys.counts.inaccuracy} nước thiếu chính xác (?!).`);
    if (!youWeaknesses.length) youWeaknesses.push("Không mắc sai lầm nghiêm trọng nào.");

    const youHabits = [
      ys.counts.brilliant + ys.counts.tricky > 0 ? "Sẵn sàng tung đòn chiến thuật táo bạo & gài bẫy." : "Thiên về lối chơi an toàn, chắc chắn.",
      ys.acc >= 85 ? "Nhịp chơi ổn định giữa công và thủ." : "Cần kiểm tra kỹ các nước chiếu & đe dọa bắt quân trước khi đi."
    ];
    const osArr = [["Khai cuộc", op.opening], ["Chiến thuật", op.tactics], ["Chiến lược", op.strategy], ["Tàn cuộc", op.endgame]].sort((a, b) => b[1] - a[1]);
    const oppBestStage = `${osArr[0][0]} (${osArr[0][1].toFixed(1)}%)`;
    const oppTactics = [...new Set(rep.moves.filter(m => m.side === o).flatMap(m => m.motifs || []))].slice(0, 3);
    if (!oppTactics.length) oppTactics.push("Duy trì áp lực vị trí đều đặn.");
    const oErrs = os.counts.blunder + os.counts.mistake + os.counts.inaccuracy;
    const oppWeakList = [oErrs > 0 ? `Mắc ${oErrs} nước sai sót / thiếu chính xác.` : "Chơi kín kẽ, ít sơ hở."];
    const roadmap = rep.moves.filter(m => m.side === y && ["blunder","mistake","miss"].includes(m.cls))
      .sort((a, b) => b.winDrop - a.winDrop).slice(0, 3)
      .map(m => ({ text: `Ôn lại ${m.label} (nên đi ${m.bestSAN || m.bestUCI}).`, ply: m.ply }));
    if (!roadmap.length) roadmap.push({ text: `Củng cố khai cuộc ${rep.eco.eco} — ${rep.eco.name}.`, ply: Math.min(rep.moves.length, 6) });
    return { youStrengths, youWeaknesses, youHabits, oppBestStage, oppTactics, oppWeakList, roadmap };
  }

  /*************************************************************************
   * 8. RENDER TAB 1: REPORT CARD
   *************************************************************************/
  function renderReport() {
    if (!curReport) return;
    const r = curReport, y = r.playerSide, o = y === "w" ? "b" : "w";
    document.getElementById("rcEco").textContent = r.eco.eco;
    document.getElementById("rcOpening").textContent = `${r.eco.name} — ${r.eco.variation}`;
    document.getElementById("rcStyle").textContent = r.eco.style;
    document.getElementById("rcBookPlies").textContent = `${r.eco.bookPlies} nửa nước lý thuyết`;
    document.getElementById("rcWhiteOpening").textContent = r.eco.whiteOpening;
    document.getElementById("rcBlackDefense").textContent = r.eco.blackDefense;
    document.getElementById("rcEngineBadge").textContent = r.source;

    document.getElementById("cardWhite").className = `rounded-xl p-4 border ${y==="w"?"bg-[#15201b] border-[#335931]":"bg-[#161f29] border-[#283f59]"}`;
    document.getElementById("cardBlack").className = `rounded-xl p-4 border ${y==="b"?"bg-[#15201b] border-[#335931]":"bg-[#161f29] border-[#283f59]"}`;
    document.getElementById("lblWhite").textContent = `♔ Trắng (${y==="w"?"Bạn":"Đối thủ"})`;
    document.getElementById("lblBlack").textContent = `♚ Đen (${y==="b"?"Bạn":"Đối thủ"})`;
    document.getElementById("accWhite").textContent = r.stats.w.acc.toFixed(1) + "%";
    document.getElementById("accBlack").textContent = r.stats.b.acc.toFixed(1) + "%";
    document.getElementById("eloWhite").textContent = `Elo ước tính: ~${r.stats.w.elo}`;
    document.getElementById("eloBlack").textContent = `Elo ước tính: ~${r.stats.b.elo}`;
    document.getElementById("totWhite").textContent = `${r.stats.w.n} nước`;
    document.getElementById("totBlack").textContent = `${r.stats.b.n} nước`;

    const mkBar = side => CLS_ORDER.map(k => {
      const c = r.stats[side].counts[k]; if (!c) return "";
      return `<div class="dist-seg" data-jumpcat="${k}" style="width:${(c/Math.max(1,r.stats[side].n))*100}%;background:${CLS_META[k].color}" title="${CLS_META[k].label}: ${c}"></div>`;
    }).join("");
    document.getElementById("barWhite").innerHTML = mkBar("w");
    document.getElementById("barBlack").innerHTML = mkBar("b");

    document.getElementById("clsChips").innerHTML = CLS_ORDER.map(k => {
      const m = CLS_META[k];
      return `<button class="flex items-center justify-between gap-1.5 bg-[#0e141b] hover:bg-[#1e2a36] border border-[#2a394b] rounded-lg px-2.5 py-1.5 text-[11.5px] text-[#d5dfec]" data-jumpcat="${k}">
        <span class="flex items-center gap-1.5 truncate"><span class="mini-bd" style="background:${m.color}">${m.symbol}</span><span class="truncate">${m.label}</span></span>
        <strong class="mono text-white shrink-0">${r.stats.w.counts[k]}/${r.stats.b.counts[k]}</strong>
      </button>`;
    }).join("");
    document.querySelectorAll("[data-jumpcat]").forEach(el => el.onclick = () => {
      const k = el.dataset.jumpcat;
      if (CRIT_SET.has(k)) { critFilter = k; renderCriticalTab(); switchTab("critical"); }
    });

    const yp = r.phases[y];
    [["phOpen",yp.opening],["phTac",yp.tactics],["phStr",yp.strategy],["phEnd",yp.endgame]].forEach(([id, v]) => {
      document.getElementById(id + "Val").textContent = Math.round(v);
      document.getElementById(id + "Bar").style.width = Math.max(0, Math.min(100, v)) + "%";
    });

    const tps = r.turningPoints || [];
    document.getElementById("turningPointsPreview").innerHTML = tps.length ? tps.map(tp => {
      const m = tp.move, cm = CLS_META[m.cls];
      return `<div class="bg-[#0e141b] border border-[#2a394b] border-l-4 rounded-xl p-3 cursor-pointer hover:border-[#4b6a8a] transition" style="border-left-color:${cm.color}" data-jumpply="${m.ply}">
        <div class="flex items-center justify-between gap-1 mb-1">
          <span class="text-[10.5px] font-black text-[#f0c15c]">#${tp.rank} • ${tp.tag}</span>
          <span class="crit-badge" style="background:${cm.color};font-size:10px;padding:1px 7px;">${cm.symbol}</span>
        </div>
        <div class="text-sm font-black text-white mono">${m.label}</div>
        <div class="text-[11px] text-[#96a7ba] mt-0.5">Eval: ${fmtEval(m.preCpW)} → <strong style="color:${cm.color}">${fmtEval(m.cpW)}</strong> • Δ ${tp.swing.toFixed(1)}%</div>
      </div>`;
    }).join("") : `<div class="text-xs text-[#96a7ba]">Ván đấu rất cân bằng, không có bước ngoặt đột biến.</div>`;

    document.getElementById("profYouHead").textContent = `🎯 Hồ sơ BẠN (${y==="w"?"Trắng":"Đen"})`;
    document.getElementById("profOppHead").textContent = `✨ Hồ sơ ĐỐI THỦ (${o==="w"?"Trắng":"Đen"})`;
    const n = r.narrative;
    document.getElementById("youStrengths").innerHTML = n.youStrengths.map(t => `<div class="flex gap-2"><span class="text-[#81b64c]">✔</span><span>${t}</span></div>`).join("");
    document.getElementById("youWeaknesses").innerHTML = n.youWeaknesses.map(t => `<div class="flex gap-2"><span class="text-[#f0c15c]">⚠</span><span>${t}</span></div>`).join("");
    document.getElementById("youHabits").innerHTML = n.youHabits.map(t => `<div class="flex gap-2"><span>•</span><span>${t}</span></div>`).join("");
    document.getElementById("oppBestStage").innerHTML = `Giai đoạn chơi tốt nhất: <strong class="text-[#3888d4]">${n.oppBestStage}</strong>`;
    document.getElementById("oppTactics").innerHTML = n.oppTactics.map(t => `<div class="flex gap-2"><span class="text-[#3888d4]">⚡</span><span>${t}</span></div>`).join("");
    document.getElementById("oppWeakness").innerHTML = n.oppWeakList.map(t => `<div class="flex gap-2"><span class="text-[#e56b6f]">•</span><span>${t}</span></div>`).join("");
    document.getElementById("nextRoadmap").innerHTML = n.roadmap.map((it, i) => `<div class="flex gap-2"><span>${i+1}.</span><span>${it.text} <button class="text-[#1baca6] underline font-bold ml-1" data-jumpply="${it.ply}">Xem</button></span></div>`).join("");

    document.querySelectorAll("#tab-report [data-jumpply]").forEach(el => el.onclick = () => {
      curPly = +el.dataset.jumpply; pvMode = "actual"; renderBoardView(true); switchTab("board");
    });
  }

  /*************************************************************************
   * 9. RENDER TAB 2: CRITICAL MOVES (INCLUDING !? TRICKY)
   *************************************************************************/
  function renderCriticalTab() {
    if (!curReport) return;
    const r = curReport;
    const keys = ["brilliant","great","tricky","miss","blunder","mistake","inaccuracy"];
    const counts = Object.fromEntries(keys.map(k => [k, 0]));
    r.moves.forEach(m => { if (counts[m.cls] !== undefined) counts[m.cls]++; });

    document.getElementById("critKpiStrip").innerHTML = keys.map(k => {
      const cm = CLS_META[k];
      return `<div class="card p-2.5 text-center cursor-pointer hover:border-[#4b6582]" data-kpicat="${k}">
        <div class="text-[11px] font-black" style="color:${cm.color}">${cm.symbol} ${cm.label}</div>
        <div class="text-2xl font-black text-white mono mt-0.5">${counts[k]}</div>
      </div>`;
    }).join("");
    document.querySelectorAll("[data-kpicat]").forEach(el => el.onclick = () => { critFilter = el.dataset.kpicat; renderCriticalTab(); });
    document.querySelectorAll("#critCatFilters .f-pill").forEach(p => p.classList.toggle("active", p.dataset.fcat === critFilter));

    const sideF = document.getElementById("critSideFilter").value;
    const sortF = document.getElementById("critSort").value;
    let list = r.moves.filter(m => CRIT_SET.has(m.cls));
    if (critFilter === "errors") list = list.filter(m => ["inaccuracy","mistake","blunder","miss"].includes(m.cls));
    else if (critFilter !== "all") list = list.filter(m => m.cls === critFilter);
    if (sideF !== "all") list = list.filter(m => m.side === sideF);
    if (sortF === "swing") list.sort((a, b) => b.winDrop - a.winDrop || Math.abs(b.cpW - b.preCpW) - Math.abs(a.cpW - a.preCpW));
    else list.sort((a, b) => a.ply - b.ply);

    const box = document.getElementById("critCardsList");
    if (!list.length) {
      box.innerHTML = `<div class="card p-8 text-center text-sm text-[#96a7ba]">Không có nước đi nào khớp bộ lọc hiện tại.</div>`;
      return;
    }
    box.innerHTML = list.map(m => {
      const cm = CLS_META[m.cls];
      const who = m.side === r.playerSide ? "Bạn" : "Đối thủ";
      const swingPct = Math.min(100, Math.round(Math.max(m.winDrop, m.oppTrapGapEP || 0) * 2));
      return `<article class="crit-card" style="border-left-color:${cm.color}">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="crit-badge" style="background:${cm.color}">${cm.symbol} ${cm.label}</span>
            <strong class="text-base text-white mono">${m.label}</strong>
            <span class="px-2 py-0.5 rounded bg-[#1d2936] text-[11px] font-bold text-[#c7d8ea]">${m.side==="w"?"Trắng":"Đen"} (${who})</span>
            <span class="px-2 py-0.5 rounded bg-[#1d2936] text-[11px] font-bold text-[#96a7ba]">${m.phase}</span>
          </div>
          <div class="text-xs mono text-[#d2dfed]">
            Eval: <strong>${fmtEval(m.preCpW)}</strong> → <strong style="color:${cm.color}">${fmtEval(m.cpW)}</strong>
            <span class="ml-2 text-[#96a7ba]">Δ Win%: <strong>-${m.winDrop.toFixed(1)}%</strong></span>
          </div>
        </div>
        <div class="w-full h-1.5 bg-[#0e141b] rounded-full overflow-hidden mb-2.5">
          <div class="h-full" style="width:${swingPct}%;background:${cm.color}"></div>
        </div>
        ${m.motifs.length ? `<div class="flex flex-wrap gap-1.5 mb-2.5">${m.motifs.map(mt => `<span class="motif-pill">⚡ ${mt}</span>`).join("")}</div>` : ""}
        <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5 mb-2.5 text-xs">
          <div class="bg-[#0e141b] border border-[#2a394b] rounded-lg p-2.5">
            <div class="text-[#96a7ba] font-bold mb-0.5">Thực chiến đã đi:</div>
            <div class="mono font-extrabold text-white">${m.label}</div>
          </div>
          <div class="bg-[#0f1916] border border-[#24524a] rounded-lg p-2.5">
            <div class="text-[#1baca6] font-bold mb-0.5">Gợi ý tối ưu (Engine Best &amp; PV):</div>
            <div class="mono font-extrabold text-[#9cf8f3]">${m.bestSAN || m.san} <span class="font-normal text-[#80b5b0]">${m.pvSANs.slice(1,5).join(" ")}</span></div>
          </div>
        </div>
        <div class="text-xs text-[#d6e2ee] leading-relaxed mb-3">${m.explanation}</div>
        <div class="flex flex-wrap gap-2">
          <button class="btn btn-sm btn-blue" data-cboard="${m.ply}">♟ Xem trên bàn cờ</button>
          <button class="btn btn-sm btn-teal" data-cpv="${m.ply}">🔍 Xem nhánh tối ưu (PV)</button>
        </div>
      </article>`;
    }).join("");

    box.querySelectorAll("[data-cboard]").forEach(b => b.onclick = () => {
      curPly = +b.dataset.cboard; pvMode = "actual"; renderBoardView(true); switchTab("board");
    });
    box.querySelectorAll("[data-cpv]").forEach(b => b.onclick = () => openPVOnBoard(+b.dataset.cpv));
  }

  function openPVOnBoard(ply) {
    const m = curReport.moves[ply - 1];
    if (!m || !m.bestPV || !m.bestPV.length) { toast("Không có nhánh PV khả dụng."); return; }
    let st = cloneState(curReport.nodes[ply - 1].state);
    pvLine = [{ state: st, move: null, san: "Trước nước " + m.label, uci: "" }];
    for (const u of m.bestPV) {
      const mv = legalMoves(st).find(x => toUCI(x) === u);
      if (!mv) break;
      const san = toSAN(st, mv);
      st = applyMove(st, mv);
      pvLine.push({ state: st, move: mv, san, uci: u });
    }
    curPly = ply; pvMode = "best"; pvIdx = 1;
    renderBoardView(true); switchTab("board");
  }

  /*************************************************************************
   * 10. RENDER TAB 3: BOARD + 60FPS PIECE ANIMATION + TURNING POINT GRAPH
   *************************************************************************/
  function triggerMoveFX(mv, mvInfo) {
    if (!fxEnabled || !mv) return;
    const wrap = document.getElementById("boardWrap");
    const cv = document.getElementById("boardFxCanvas");
    const W = wrap.clientWidth, H = wrap.clientHeight;
    if (W < 40) return;
    cv.width = W; cv.height = H;
    const sqSz = W / 8;

    const toXY = ([r, c]) => [((flipped ? 7 - c : c) + 0.5) * sqSz, ((flipped ? 7 - r : r) + 0.5) * sqSz];
    const [x1, y1] = toXY(mv.from);
    const [x2, y2] = toXY(mv.to);
    const cls = mvInfo ? mvInfo.cls : "good";
    const col = cls === "brilliant" ? "#1baca6" : cls === "tricky" ? "#a855f7" : cls === "great" ? "#3888d4"
      : cls === "blunder" ? "#ca3431" : (mv.capture ? "#f0c15c" : "#5eead4");

    // Floating animated piece ghost with arc
    if (activeGhost) { activeGhost.remove(); activeGhost = null; }
    const destSqEl = wrap.querySelector(`[data-sq="${rcToSq(mv.to[0], mv.to[1])}"] .piece-svg`);
    if (destSqEl) destSqEl.style.opacity = "0";

    const ghost = document.createElement("div");
    ghost.className = "anim-ghost";
    ghost.style.width = sqSz + "px";
    ghost.style.height = sqSz + "px";
    ghost.innerHTML = PIECE_SVG[mv.promo || mv.piece] || "";
    wrap.appendChild(ghost);
    activeGhost = ghost;

    const startT = performance.now(), dur = 240;
    const trail = [];
    const spawnBurst = () => {
      const count = (cls === "brilliant" || cls === "tricky") ? 18 : (mv.capture ? 12 : 7);
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = 1.6 + Math.random() * 3.4;
        particles.push({ x: x2, y: y2, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: 1, r: 2.2 + Math.random() * 2.5, col });
      }
      particles.push({ ring: true, x: x2, y: y2, r: sqSz * 0.12, maxR: sqSz * 0.65, life: 1, col });
    };

    const ctx = cv.getContext("2d");
    let bursted = false;
    function frame(now) {
      const t = Math.min(1, (now - startT) / dur);
      const ease = 1 - Math.pow(1 - t, 3);
      const cx = x1 + (x2 - x1) * ease;
      const lift = Math.sin(t * Math.PI) * sqSz * 0.28;
      const cy = y1 + (y2 - y1) * ease - lift;
      const scale = 1 + Math.sin(t * Math.PI) * 0.14;

      if (ghost.parentNode) {
        ghost.style.transform = `translate(${cx - sqSz/2}px, ${cy - sqSz/2}px) scale(${scale})`;
      }
      if (t < 1) trail.push({ x: cx, y: cy, a: 0.7 });
      else if (!bursted) {
        bursted = true;
        if (ghost.parentNode) ghost.remove();
        if (activeGhost === ghost) activeGhost = null;
        if (destSqEl) destSqEl.style.opacity = "1";
        spawnBurst();
      }

      ctx.clearRect(0, 0, W, H);
      // Draw soft glow trail
      for (let i = trail.length - 1; i >= 0; i--) {
        const tr = trail[i];
        tr.a -= 0.06;
        if (tr.a <= 0) { trail.splice(i, 1); continue; }
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, sqSz * 0.11 * tr.a, 0, Math.PI * 2);
        ctx.fillStyle = col;
        ctx.globalAlpha = tr.a * 0.45;
        ctx.fill();
      }
      // Draw particles & shockwave
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= 0.045;
        if (p.life <= 0) { particles.splice(i, 1); continue; }
        ctx.globalAlpha = p.life;
        if (p.ring) {
          const rad = p.r + (p.maxR - p.r) * (1 - p.life);
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          ctx.strokeStyle = p.col;
          ctx.lineWidth = 2.5 * p.life;
          ctx.stroke();
        } else {
          p.x += p.vx; p.y += p.vy; p.vx *= 0.94; p.vy *= 0.94;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
          ctx.fillStyle = p.col;
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      if (t < 1 || particles.length || trail.length) fxRaf = requestAnimationFrame(frame);
      else fxRaf = null;
    }
    if (fxRaf) cancelAnimationFrame(fxRaf);
    fxRaf = requestAnimationFrame(frame);
  }

  function renderBoardView(animate = false) {
    if (!curReport) return;
    const r = curReport;
    const mvInfo = curPly > 0 ? r.moves[curPly - 1] : null;
    const inPV = pvMode === "best" && pvLine.length > 1;
    const node = inPV ? pvLine[pvIdx] : r.nodes[curPly];
    const st = node.state;
    const cpW = r.evals[curPly] || 0;
    const winPct = cpToWinPct(cpW);

    document.getElementById("evalBar").classList.toggle("flipped", flipped);
    document.getElementById("evalFill").style.height = Math.max(4, Math.min(96, winPct)) + "%";
    const lbl = Math.abs(cpW) > 90000 ? (cpW > 0 ? "M" : "-M") : ((cpW > 0 ? "+" : "") + (cpW / 100).toFixed(1));
    document.getElementById("evalTop").textContent = cpW < 0 ? lbl : "";
    document.getElementById("evalBot").textContent = cpW >= 0 ? lbl : "";

    const grid = document.getElementById("boardGrid"), ov = document.getElementById("boardOverlay");
    grid.innerHTML = ""; ov.innerHTML = "";
    const chkK = inCheck(st.board, st.turn) ? findKing(st.board, st.turn) : null;
    for (let vr = 0; vr < 8; vr++) for (let vc = 0; vc < 8; vc++) {
      const rr = flipped ? 7 - vr : vr, cc = flipped ? 7 - vc : vc, sq = rcToSq(rr, cc), light = (rr + cc) % 2 === 0;
      const d = document.createElement("div");
      d.className = "sq " + (light ? "light" : "dark");
      d.dataset.sq = sq;
      if (node.move && (rcToSq(node.move.from[0], node.move.from[1]) === sq || rcToSq(node.move.to[0], node.move.to[1]) === sq)) {
        d.classList.add(light ? "last-light" : "last-dark");
      }
      if (chkK && chkK[0] === rr && chkK[1] === cc) d.classList.add("in-check");
      if (vc === 0) { const s = document.createElement("span"); s.className = "coord-r"; s.textContent = 8 - rr; d.appendChild(s); }
      if (vr === 7) { const s = document.createElement("span"); s.className = "coord-f"; s.textContent = FILES[cc]; d.appendChild(s); }
      const p = st.board[rr][cc];
      if (p) d.insertAdjacentHTML("beforeend", PIECE_SVG[p]);
      if (!inPV && node.move && node.move.to[0] === rr && node.move.to[1] === cc && mvInfo) {
        const m = CLS_META[mvInfo.cls], bd = document.createElement("div");
        bd.className = "sq-badge"; bd.style.background = m.color; bd.textContent = m.symbol; d.appendChild(bd);
      }
      grid.appendChild(d);
    }

    if (animate && node.move) triggerMoveFX(node.move, inPV ? null : mvInfo);

    // Dual SVG arrows
    const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    ov.appendChild(defs);
    const drawArr = (u, color, opacity = 0.88) => {
      if (!u || u.length < 4) return;
      const id = "a_" + color.replace("#", "");
      if (!ov.querySelector("#" + id)) {
        const mk = document.createElementNS("http://www.w3.org/2000/svg", "marker");
        mk.setAttribute("id", id); mk.setAttribute("markerWidth", "3.5"); mk.setAttribute("markerHeight", "3.5");
        mk.setAttribute("refX", "2.1"); mk.setAttribute("refY", "1.75"); mk.setAttribute("orient", "auto");
        const pg = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
        pg.setAttribute("points", "0 0, 3.5 1.75, 0 3.5"); pg.setAttribute("fill", color);
        mk.appendChild(pg); defs.appendChild(mk);
      }
      const ctr = s => { const [rr, cc] = sqToRC(s); return [(flipped ? 7 - cc : cc) * 100 + 50, (flipped ? 7 - rr : rr) * 100 + 50]; };
      const [x1, y1] = ctr(u.slice(0, 2)), [x2, y2] = ctr(u.slice(2, 4));
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      const ln = document.createElementNS("http://www.w3.org/2000/svg", "line");
      ln.setAttribute("x1", x1 + dx / len * 16); ln.setAttribute("y1", y1 + dy / len * 16);
      ln.setAttribute("x2", x2 - dx / len * 24); ln.setAttribute("y2", y2 - dy / len * 24);
      ln.setAttribute("stroke", color); ln.setAttribute("stroke-width", "16");
      ln.setAttribute("stroke-linecap", "round"); ln.setAttribute("stroke-opacity", String(opacity));
      ln.setAttribute("marker-end", `url(#${id})`);
      ov.appendChild(ln);
    };
    if (!inPV && mvInfo) {
      drawArr(mvInfo.uci, CLS_META[mvInfo.cls].color, 0.72);
      if (showBestArrow && mvInfo.bestUCI && ["inaccuracy","mistake","blunder","miss"].includes(mvInfo.cls)) {
        drawArr(mvInfo.bestUCI, "#1baca6", 0.92);
      }
    }

    const pvs = document.getElementById("pvStrip");
    if (mvInfo && mvInfo.pvSANs && mvInfo.pvSANs.length && CRIT_SET.has(mvInfo.cls)) {
      pvs.classList.remove("hidden");
      document.getElementById("pvModeActual").className = `btn btn-sm ${pvMode==="actual"?"btn-blue":""}`;
      document.getElementById("pvModeBest").className = `btn btn-sm ${pvMode==="best"?"btn-teal":""}`;
      document.getElementById("pvStepLbl").textContent = pvMode === "best" ? `${pvIdx}/${pvLine.length-1}` : "0/0";
      document.getElementById("pvLineText").textContent = "PV: " + mvInfo.pvSANs.join(" ");
    } else pvs.classList.add("hidden");

    const box = document.getElementById("moveCoachBox");
    if (mvInfo) {
      const cm = CLS_META[mvInfo.cls];
      box.style.borderLeftColor = cm.color;
      document.getElementById("moveCoachTitle").innerHTML = `${mvInfo.label} <span class="crit-badge ml-1" style="background:${cm.color};font-size:10.5px;padding:1px 7px;">${cm.symbol} ${cm.label}</span>`;
      document.getElementById("moveCoachPhase").textContent = `${mvInfo.phase} • Eval ${fmtEval(mvInfo.cpW)}`;
      document.getElementById("moveCoachText").textContent = mvInfo.explanation;
    } else {
      box.style.borderLeftColor = "#3888d4";
      document.getElementById("moveCoachTitle").textContent = `Vị trí xuất phát — [${r.eco.eco}] ${r.eco.name}`;
      document.getElementById("moveCoachPhase").textContent = r.eco.variation;
      document.getElementById("moveCoachText").textContent = `Trắng: ${r.eco.whiteOpening}  |  Đen: ${r.eco.blackDefense}. Dùng phím mũi tên Trái / Phải để duyệt từng nước đi.`;
    }

    const onlyCrit = document.getElementById("chkOnlyCritMoves").checked;
    let ml = "";
    for (let i = 0; i < r.moves.length; i += 2) {
      const w = r.moves[i], b = r.moves[i + 1];
      if (onlyCrit && !CRIT_SET.has(w.cls) && (!b || !CRIT_SET.has(b.cls))) continue;
      const wc = CLS_META[w.cls];
      ml += `<div class="mv-row"><div class="text-center text-[11px] font-bold text-[#66788c]">${Math.ceil((i+1)/2)}.</div>
        <div class="mv-cell ${curPly===w.ply?"active":""}" data-ply="${w.ply}"><span class="mini-bd" style="background:${wc.color}">${wc.symbol}</span>${w.san}</div>`;
      if (b) {
        const bc = CLS_META[b.cls];
        ml += `<div class="mv-cell ${curPly===b.ply?"active":""}" data-ply="${b.ply}"><span class="mini-bd" style="background:${bc.color}">${bc.symbol}</span>${b.san}</div>`;
      } else ml += "<div></div>";
      ml += "</div>";
    }
    const mlEl = document.getElementById("movesList");
    mlEl.innerHTML = ml || `<div class="text-xs text-[#96a7ba] p-2">Không có nước nổi bật.</div>`;
    mlEl.querySelectorAll(".mv-cell").forEach(el => el.onclick = () => { curPly = +el.dataset.ply; pvMode = "actual"; renderBoardView(true); });

    // Eval graph + Turning Point pins
    const gw = document.getElementById("evalGraph"), W = 500, H = 98, tot = Math.max(1, r.evals.length - 1);
    const pts = r.evals.map((cp, i) => [(i / tot) * W, H - (cpToWinPct(cp) / 100) * H]);
    const lp = pts.map((p, i) => `${i===0?"M":"L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
    const [cx, cy] = pts[curPly] || [0, H / 2];
    const dots = r.moves.filter(m => ["brilliant","great","tricky","miss","blunder","mistake"].includes(m.cls)).map(m => {
      const [x, y] = pts[m.ply] || [0, H / 2];
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2" fill="${CLS_META[m.cls].color}" stroke="#0e141b" stroke-width="1.4"><title>${m.label} (${CLS_META[m.cls].label})</title></circle>`;
    }).join("");
    const tpPins = (r.turningPoints || []).map(tp => {
      const [x, y] = pts[tp.move.ply] || [0, H / 2];
      const py = y > 24 ? y - 14 : y + 18;
      return `<g><rect x="${Math.max(2, Math.min(W - 22, x - 10)).toFixed(1)}" y="${(py - 9).toFixed(1)}" width="20" height="13" rx="4" fill="#f0c15c"/><text x="${Math.max(12, Math.min(W - 12, x)).toFixed(1)}" y="${(py + 1).toFixed(1)}" fill="#0e141b" font-size="9" font-weight="900" text-anchor="middle">#${tp.rank}</text></g>`;
    }).join("");
    gw.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:100%;display:block;">
      <rect width="${W}" height="${H}" fill="#18212e"/>
      <path d="${lp} L${W},${H} L0,${H} Z" fill="#eef3f8" fill-opacity="0.88"/>
      <line x1="0" y1="${H/2}" x2="${W}" y2="${H/2}" stroke="#4e637d" stroke-width="1" stroke-dasharray="4,3"/>
      <path d="${lp}" fill="none" stroke="#1baca6" stroke-width="2"/>
      ${dots}
      ${tpPins}
      <line x1="${cx}" y1="0" x2="${cx}" y2="${H}" stroke="#f0c15c" stroke-width="2"/>
      <circle cx="${cx}" cy="${cy}" r="3.5" fill="#f0c15c"/>
    </svg>`;
    gw.onclick = e => {
      const rect = gw.getBoundingClientRect();
      curPly = Math.round(Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * (r.evals.length - 1));
      pvMode = "actual";
      renderBoardView(true);
    };
  }

  /*************************************************************************
   * 11. RENDER TAB 4: CLASSIC GAMES LIBRARY (15 GAMES, 4 CATEGORIES)
   *************************************************************************/
  function renderLibraryTab() {
    const flt = document.getElementById("libFilters");
    flt.innerHTML = CLASSIC_CATS.map(c => `<button class="f-pill ${libCat===c.key?"active":""}" data-lcat="${c.key}">${c.label}</button>`).join("");
    flt.querySelectorAll("[data-lcat]").forEach(b => b.onclick = () => { libCat = b.dataset.lcat; renderLibraryTab(); });

    const list = CLASSIC_GAMES.filter(g => libCat === "all" || g.cat === libCat);
    const catCol = { classic:"#f0c15c", champion:"#3888d4", traps:"#a855f7", drills:"#1baca6" };
    const catLbl = { classic:"Kinh điển Lịch sử", champion:"Vô địch Thế giới", traps:"Bẫy & Tricky (!?)", drills:"Luyện tập HLV" };

    document.getElementById("libGrid").innerHTML = list.map(g => {
      const parsed = parsePgnGame(g.pgn);
      const eco = parsed.nodes ? detectECO(parsed.nodes) : null;
      const col = catCol[g.cat] || "#1baca6";
      return `<article class="card p-4 border-l-4 flex flex-col justify-between gap-3" style="border-left-color:${col}">
        <div class="space-y-1.5">
          <div class="flex flex-wrap items-center justify-between gap-1 text-[11px]">
            <span class="px-2 py-0.5 rounded-full font-extrabold" style="background:${col}22;color:${col};border:1px solid ${col}66">${catLbl[g.cat]}</span>
            <span class="text-[#96a7ba] font-bold">${g.year}</span>
          </div>
          <h3 class="text-sm font-black text-white">${g.title}</h3>
          <div class="text-xs font-bold text-[#c7dcf2]">${g.players}</div>
          ${eco ? `<div class="text-[11px] font-bold text-[#5eead4]">📖 [${eco.eco}] ${eco.name} — ${eco.variation}</div>` : ""}
          <p class="text-xs text-[#96a7ba] leading-relaxed">${g.highlight}</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button class="btn btn-sm btn-primary" data-librun="${g.id}">🚀 Phân tích ngay</button>
          <button class="btn btn-sm" data-libload="${g.id}">📥 Nạp vào ô PGN</button>
        </div>
      </article>`;
    }).join("");

    document.querySelectorAll("[data-librun]").forEach(b => b.onclick = () => {
      const g = CLASSIC_GAMES.find(x => x.id === b.dataset.librun);
      if (!g) return;
      document.getElementById("pgnInput").value = g.pgn;
      setSide(g.side);
      document.getElementById("inputPanel").classList.remove("hidden");
      startAnalysis();
    });
    document.querySelectorAll("[data-libload]").forEach(b => b.onclick = () => {
      const g = CLASSIC_GAMES.find(x => x.id === b.dataset.libload);
      if (!g) return;
      document.getElementById("pgnInput").value = g.pgn;
      setSide(g.side);
      document.getElementById("inputPanel").classList.remove("hidden");
      toast(`Đã nạp ván: ${g.title}`);
    });
  }

  /*************************************************************************
   * 12. HISTORY & MARKDOWN EXPORT
   *************************************************************************/
  function saveToHistory(rep) {
    try {
      const raw = JSON.parse(localStorage.getItem(HIST_KEY) || "[]");
      raw.unshift({
        id: rep.id, date: rep.date, eco: rep.eco, playerSide: rep.playerSide,
        wAcc: rep.stats.w.acc, bAcc: rep.stats.b.acc,
        pgn: rep.moves.map((m, i) => (i % 2 === 0 ? Math.ceil((i + 1) / 2) + ". " : "") + m.san).join(" ")
      });
      localStorage.setItem(HIST_KEY, JSON.stringify(raw.slice(0, 30)));
      renderHistory();
    } catch {}
  }

  function renderHistory() {
    try {
      const list = JSON.parse(localStorage.getItem(HIST_KEY) || "[]");
      const el = document.getElementById("historyList");
      if (!list.length) { el.innerHTML = `<div class="text-xs text-[#96a7ba] p-2">Chưa có ván nào được lưu.</div>`; return; }
      el.innerHTML = list.map(it => `<div class="bg-[#161f29] border border-[#2a394b] rounded-lg p-2.5 flex items-center justify-between gap-2">
        <div>
          <div class="text-xs font-bold text-white"><span class="px-1.5 py-0.5 rounded bg-[#203622] text-[#81b64c] mono mr-1">${it.eco.eco}</span>${it.eco.name}</div>
          <div class="text-[11px] text-[#96a7ba] mt-0.5">${it.date} • T: ${it.wAcc.toFixed(1)}% · Đ: ${it.bAcc.toFixed(1)}%</div>
        </div>
        <button class="btn btn-sm btn-primary" data-loadhist="${it.id}">Nạp</button>
      </div>`).join("");
      el.querySelectorAll("[data-loadhist]").forEach(b => b.onclick = () => {
        const it = list.find(x => String(x.id) === b.dataset.loadhist);
        if (it) {
          document.getElementById("pgnInput").value = it.pgn;
          setSide(it.playerSide || "w");
          document.getElementById("historyModal").classList.add("hidden");
          document.getElementById("inputPanel").classList.remove("hidden");
          toast("Đã nạp lại PGN từ lịch sử!");
        }
      });
    } catch {}
  }

  function buildMarkdownReport() {
    if (!curReport) return "";
    const r = curReport;
    const lines = [
      `# Báo cáo Chess Coach Lab — [${r.eco.eco}] ${r.eco.name} (${r.eco.variation})`,
      `- **Trắng triển khai**: ${r.eco.whiteOpening}`,
      `- **Đen đáp trả**: ${r.eco.blackDefense}`,
      `- **Trắng**: ${r.stats.w.acc.toFixed(1)}% (Elo ~${r.stats.w.elo})`,
      `- **Đen**: ${r.stats.b.acc.toFixed(1)}% (Elo ~${r.stats.b.elo})`,
      "", "## Bước ngoặt trận đấu"
    ];
    (r.turningPoints || []).forEach(tp => {
      lines.push(`- **#${tp.rank} [${tp.tag}] ${tp.move.label}** (${fmtEval(tp.move.preCpW)} → ${fmtEval(tp.move.cpW)}, Δ ${tp.swing.toFixed(1)}%)`);
    });
    lines.push("", "## Các nước đi nổi bật");
    r.moves.filter(m => CRIT_SET.has(m.cls)).forEach(m => {
      lines.push(`- **${m.label}** [${CLS_META[m.cls].symbol} ${CLS_META[m.cls].label}] — Eval: ${fmtEval(m.preCpW)} → ${fmtEval(m.cpW)} | Tốt nhất: ${m.bestSAN || m.san}`);
    });
    return lines.join("\n");
  }

  /*************************************************************************
   * 13. INIT & EVENTS
   *************************************************************************/
  function init() {
    const hw = navigator.hardwareConcurrency || 4;
    const sl = document.getElementById("workerSlider");
    sl.max = Math.max(1, hw);
    sl.value = Math.max(1, Math.min(4, hw - 1 || 1));
    document.getElementById("workerVal").textContent = sl.value;
    sl.oninput = () => { document.getElementById("workerVal").textContent = sl.value; };

    updateDepthSelect();
    document.getElementById("engineSelect").onchange = updateDepthSelect;

    document.getElementById("btnStrictMode").onclick = () => {
      strictChessCom = !strictChessCom;
      const b = document.getElementById("btnStrictMode");
      b.textContent = strictChessCom ? "🎯 Gắt" : "🎯 Thường";
      b.className = strictChessCom ? "btn btn-sm btn-amber" : "btn btn-sm";
      toast(strictChessCom ? "Đã bật chế độ chấm Gắt chuẩn Chess.com" : "Đã chuyển chế độ chấm Tiêu chuẩn");
    };

    document.getElementById("btnToggleInput").onclick = () => document.getElementById("inputPanel").classList.toggle("hidden");
    document.getElementById("hdrSideW").onclick = () => setSide("w");
    document.getElementById("hdrSideB").onclick = () => setSide("b");

    document.querySelectorAll("#mainTabs .tab-btn").forEach(b => b.onclick = () => {
      const t = b.dataset.tab;
      if ((t === "report" || t === "critical" || t === "board") && !curReport) {
        toast("Hãy nạp ván cờ (hoặc chọn ván từ Thư viện / Hồ sơ Lichess) và bấm Phân tích trước!");
        return;
      }
      if (t === "library" || t === "lichess") document.getElementById("inputPanel").classList.add("hidden");
      switchTab(t);
    });

    document.getElementById("btnJumpCritical").onclick = () => switchTab("critical");
    document.getElementById("btnSeeAllCrit").onclick = () => switchTab("critical");
    document.getElementById("btnQuickLib").onclick = () => { document.getElementById("inputPanel").classList.add("hidden"); switchTab("library"); };
    document.getElementById("btnWelcomeLib").onclick = () => { document.getElementById("inputPanel").classList.add("hidden"); switchTab("library"); };
    document.getElementById("btnWelcomeLichess").onclick = () => { document.getElementById("inputPanel").classList.add("hidden"); switchTab("lichess"); };

    document.querySelectorAll("[data-sample]").forEach(b => b.onclick = () => {
      const g = CLASSIC_GAMES.find(x => x.id === b.dataset.sample);
      if (!g) return;
      document.getElementById("pgnInput").value = g.pgn;
      setSide(g.side);
      toast(`Đã nạp ván: ${g.title}`);
    });
    document.querySelectorAll("[data-quick]").forEach(b => b.onclick = () => {
      const g = CLASSIC_GAMES.find(x => x.id === b.dataset.quick);
      if (!g) return;
      document.getElementById("pgnInput").value = g.pgn;
      setSide(g.side);
      startAnalysis();
    });

    document.getElementById("filePgn").onchange = e => {
      const f = e.target.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = () => { document.getElementById("pgnInput").value = rd.result; toast("Đã tải file PGN!"); };
      rd.readAsText(f);
    };

    document.getElementById("btnStartAnalyze").onclick = startAnalysis;
    document.getElementById("btnCancelAnalyze").onclick = () => { cancelFlag = true; toast("Đã hủy phân tích."); };

    document.querySelectorAll("#critCatFilters .f-pill").forEach(p => p.onclick = () => { critFilter = p.dataset.fcat; renderCriticalTab(); });
    document.getElementById("critSideFilter").onchange = renderCriticalTab;
    document.getElementById("critSort").onchange = renderCriticalTab;

    // Board controls
    const stopPlay = () => { if (playTimer) { clearInterval(playTimer); playTimer = null; document.getElementById("bPlay").textContent = "▶"; } };
    document.getElementById("bFirst").onclick = () => { stopPlay(); curPly = 0; pvMode = "actual"; renderBoardView(false); };
    document.getElementById("bPrev").onclick = () => { stopPlay(); curPly = Math.max(0, curPly - 1); pvMode = "actual"; renderBoardView(false); };
    document.getElementById("bNext").onclick = () => { stopPlay(); if (curReport) { curPly = Math.min(curReport.nodes.length - 1, curPly + 1); pvMode = "actual"; renderBoardView(true); } };
    document.getElementById("bLast").onclick = () => { stopPlay(); if (curReport) { curPly = curReport.nodes.length - 1; pvMode = "actual"; renderBoardView(true); } };
    document.getElementById("bFlip").onclick = () => { flipped = !flipped; renderBoardView(false); };
    document.getElementById("bTheme").onclick = () => document.body.classList.toggle("board-emerald");
    document.getElementById("bToggleBest").onclick = () => { showBestArrow = !showBestArrow; renderBoardView(false); };
    document.getElementById("bToggleFx").onclick = () => {
      fxEnabled = !fxEnabled;
      document.getElementById("bToggleFx").textContent = fxEnabled ? "✨ FX: Bật" : "✨ FX: Tắt";
    };
    document.getElementById("bNextTp").onclick = () => {
      if (!curReport || !curReport.turningPoints.length) return;
      const nx = curReport.turningPoints.find(tp => tp.move.ply > curPly) || curReport.turningPoints[0];
      curPly = nx.move.ply; pvMode = "actual"; renderBoardView(true);
    };
    document.getElementById("bNextBright").onclick = () => {
      if (!curReport) return;
      const nx = curReport.moves.find(m => m.ply > curPly && ["brilliant","great","tricky"].includes(m.cls));
      if (nx) { curPly = nx.ply; pvMode = "actual"; renderBoardView(true); } else toast("Không còn nước !! / ! / !? phía trước.");
    };
    document.getElementById("bNextErr").onclick = () => {
      if (!curReport) return;
      const nx = curReport.moves.find(m => m.ply > curPly && ["blunder","mistake","miss"].includes(m.cls));
      if (nx) { curPly = nx.ply; pvMode = "actual"; renderBoardView(true); } else toast("Không còn nước ?? / ? / × phía trước.");
    };
    document.getElementById("bPlay").onclick = () => {
      if (playTimer) { stopPlay(); return; }
      if (!curReport) return;
      if (curPly >= curReport.nodes.length - 1) curPly = 0;
      document.getElementById("bPlay").textContent = "❚❚";
      playTimer = setInterval(() => {
        if (!curReport || curPly >= curReport.nodes.length - 1) stopPlay();
        else { curPly++; pvMode = "actual"; renderBoardView(true); }
      }, 900);
    };
    document.getElementById("chkOnlyCritMoves").onchange = () => renderBoardView(false);

    document.getElementById("pvModeActual").onclick = () => { pvMode = "actual"; renderBoardView(false); };
    document.getElementById("pvModeBest").onclick = () => { if (curReport && curPly > 0) openPVOnBoard(curPly); };
    document.getElementById("pvPrev").onclick = () => { if (pvMode === "best") { pvIdx = Math.max(0, pvIdx - 1); renderBoardView(false); } };
    document.getElementById("pvNext").onclick = () => { if (pvMode === "best") { pvIdx = Math.min(pvLine.length - 1, pvIdx + 1); renderBoardView(true); } };

    document.getElementById("btnCopyMd").onclick = () => {
      navigator.clipboard?.writeText(buildMarkdownReport()).then(() => toast("Đã copy báo cáo Markdown!")).catch(() => toast("Không copy được."));
    };
    document.getElementById("btnExportMd").onclick = () => {
      const blob = new Blob([buildMarkdownReport()], { type: "text/markdown;charset=utf-8" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "chess_coach_report.md"; a.click();
    };

    document.getElementById("btnOpenHistory").onclick = () => { renderHistory(); document.getElementById("historyModal").classList.remove("hidden"); };
    document.getElementById("btnCloseHistory").onclick = () => document.getElementById("historyModal").classList.add("hidden");
    document.getElementById("btnClearHistory").onclick = () => { localStorage.removeItem(HIST_KEY); renderHistory(); toast("Đã xóa lịch sử."); };

    window.addEventListener("keydown", e => {
      const tag = e.target && e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (curReport && e.key === "ArrowLeft") { stopPlay(); curPly = Math.max(0, curPly - 1); pvMode = "actual"; renderBoardView(false); }
      if (curReport && e.key === "ArrowRight") { stopPlay(); curPly = Math.min(curReport.nodes.length - 1, curPly + 1); pvMode = "actual"; renderBoardView(true); }
    });

    // Mount Library & Lichess Profile tabs
    renderLibraryTab();
    window.CCL_LICHESS.mount(document.getElementById("tab-lichess"), {
      onAnalyzeGame: (pgn, side, label) => {
        document.getElementById("pgnInput").value = pgn;
        setSide(side);
        document.getElementById("inputPanel").classList.remove("hidden");
        toast(`Đang phân tích ván Lichess: ${label}`);
        startAnalysis();
      },
      onLoadPgn: (pgn, side) => {
        document.getElementById("pgnInput").value = pgn;
        setSide(side);
        document.getElementById("inputPanel").classList.remove("hidden");
        toast("Đã nạp PGN ván Lichess vào ô nhập liệu!");
      }
    });
    renderHistory();
  }

  window.addEventListener("DOMContentLoaded", init);
})();
