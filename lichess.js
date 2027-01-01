/* Chess Coach Lab Web v1.7.0 — Lichess Public API Profile, Playstyle & Accuracy Analyzer, Elo Graph, First Game & Match History */
window.CCL_LICHESS = (() => {
  "use strict";

  const BASE = "https://lichess.org";
  const RECENT_KEY = "ccl_lichess_recent_v16";

  const PERF_LABELS = {
    ultrabullet: "UltraBullet", bullet: "Bullet", blitz: "Blitz",
    rapid: "Rapid", classical: "Classical", correspondence: "Cờ thư tín",
    puzzle: "Giải đố (Puzzle)", puzzles: "Giải đố (Puzzle)", chess960: "Chess960",
    atomic: "Atomic", crazyhouse: "Crazyhouse", antichess: "Antichess",
    kingofthehill: "King of the Hill", threecheck: "Three-Check", horde: "Horde", racingkings: "Racing Kings"
  };

  const PERF_COLORS = {
    ultrabullet: "#f472b6", bullet: "#fbbf24", blitz: "#fb923c",
    rapid: "#5eead4", classical: "#60a5fa", puzzle: "#d8b4fe", puzzles: "#d8b4fe",
    correspondence: "#93c5fd", chess960: "#c084fc"
  };

  const STATUS_VI = {
    mate: "Chiếu hết", resign: "Xin thua", outoftime: "Hết giờ", timeout: "Hết giờ / Bỏ cuộc",
    draw: "Hòa cờ", stalemate: "Hòa Pat", insufficientmaterialclaim: "Thiếu lực lượng",
    aborted: "Đã hủy", nostart: "Không bắt đầu", cheat: "Vi phạm luật"
  };

  const perfLabel = k => PERF_LABELS[(k || "").toLowerCase()] || k || "Standard";
  const perfColor = k => PERF_COLORS[(k || "").toLowerCase()] || "#5eead4";
  const statusVi = s => STATUS_VI[(s || "").toLowerCase()] || s || "";
  const esc = s => String(s || "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  const clamp = v => Math.max(12, Math.min(99, Math.round(v)));

  function fmtDate(ms) {
    if (!ms) return "—";
    const d = new Date(ms);
    return `${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")}/${d.getFullYear()}`;
  }
  function fmtDateTime(ms) {
    if (!ms) return "—";
    const d = new Date(ms);
    return `${fmtDate(ms)} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
  }
  function fmtPlayTime(sec) {
    if (!sec) return "0 giờ";
    const h = Math.floor(sec / 3600), d = Math.floor(h / 24), rh = h % 24;
    if (d > 0) return `${d} ngày ${rh} giờ`;
    const m = Math.floor((sec % 3600) / 60);
    return h > 0 ? `${h} giờ ${m} phút` : `${m} phút`;
  }
  function fmtSeen(ms, online) {
    if (online) return "Đang trực tuyến";
    if (!ms) return "Không rõ";
    const mins = Math.max(0, Math.floor((Date.now() - ms) / 60000));
    if (mins < 2) return "Vừa hoạt động";
    if (mins < 60) return `${mins} phút trước`;
    const h = Math.floor(mins / 60);
    if (h < 24) return `${h} giờ trước`;
    const d = Math.floor(h / 24);
    if (d < 30) return `${d} ngày trước`;
    return fmtDate(ms);
  }
  function cleanUsername(raw) {
    let u = (raw || "").trim();
    if (u.startsWith("@")) u = u.slice(1).trim();
    const idx = u.indexOf("lichess.org/@/");
    if (idx >= 0) {
      u = u.slice(idx + "lichess.org/@/".length);
      const sl = u.indexOf("/");
      if (sl > 0) u = u.slice(0, sl);
    }
    return u.trim();
  }
  function loadRecent() {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch { return []; }
  }
  function saveRecent(u) {
    if (!u) return;
    const list = loadRecent().filter(x => x.toLowerCase() !== u.toLowerCase());
    list.unshift(u);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 6))); } catch {}
  }

  function fmtTimeControl(g) {
    if (g.clock && g.clock.initial) {
      const s = g.clock.initial, inc = g.clock.increment || 0;
      const m = s % 60 === 0 ? String(s / 60) : (s === 30 ? "½" : (s === 15 ? "¼" : `${s}s`));
      return `${m}+${inc}`;
    }
    const m = (g.pgn || "").match(/\[TimeControl "([^"]+)"\]/);
    if (m && m[1] !== "-") {
      const p = m[1].split("+");
      if (p.length === 2 && !isNaN(+p[0])) {
        const s = +p[0];
        return `${s >= 60 && s % 60 === 0 ? s/60 : s+"s"}+${p[1]}`;
      }
    }
    return "";
  }

  function normalizeGame(raw) {
    const pw = raw.players?.white || {}, pb = raw.players?.black || {};
    const wa = pw.analysis || null, ba = pb.analysis || null;
    const wName = pw.user?.name || (pw.aiLevel ? `Stockfish L${pw.aiLevel}` : "Ẩn danh");
    const bName = pb.user?.name || (pb.aiLevel ? `Stockfish L${pb.aiLevel}` : "Ẩn danh");
    const moves = raw.moves || "";
    return {
      id: raw.id || "",
      url: raw.id ? `${BASE}/${raw.id}` : BASE,
      rated: !!raw.rated,
      variant: raw.variant || "standard",
      isStandard: !raw.variant || raw.variant === "standard",
      speed: raw.speed || "",
      perf: raw.perf || raw.speed || "",
      createdAt: raw.createdAt || 0,
      status: raw.status || "",
      winner: raw.winner || "",
      whiteName: wName, whiteTitle: pw.user?.title || "", whiteRating: pw.rating || 0, whiteDiff: pw.ratingDiff ?? null,
      whiteAcc: wa?.accuracy ?? null, whiteAcpl: wa?.acpl ?? null,
      whiteInacc: wa?.inaccuracy ?? null, whiteMistake: wa?.mistake ?? null, whiteBlunder: wa?.blunder ?? null,
      blackName: bName, blackTitle: pb.user?.title || "", blackRating: pb.rating || 0, blackDiff: pb.ratingDiff ?? null,
      blackAcc: ba?.accuracy ?? null, blackAcpl: ba?.acpl ?? null,
      blackInacc: ba?.inaccuracy ?? null, blackMistake: ba?.mistake ?? null, blackBlunder: ba?.blunder ?? null,
      eco: raw.opening?.eco || "",
      openingName: raw.opening?.name || "",
      moves,
      pgn: raw.pgn || moves,
      plyCount: moves ? moves.trim().split(/\s+/).length : 0,
      timeControl: fmtTimeControl(raw)
    };
  }

  async function fetchGames(username, { perf="standard", color="all", rated="all", oldest=false, max=15, includePgn=true } = {}) {
    const enc = encodeURIComponent(username);
    let url = `${BASE}/api/games/user/${enc}?max=${max}&pgnInJson=${includePgn ? "true" : "false"}&moves=true&opening=true&accuracy=true&clocks=false&evals=false&sort=${oldest ? "dateAsc" : "dateDesc"}`;
    if (perf === "standard") url += "&perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence";
    else if (perf && perf !== "all") url += `&perfType=${encodeURIComponent(perf)}`;
    if (color === "white" || color === "black") url += `&color=${color}`;
    if (rated === "true" || rated === "false") url += `&rated=${rated}`;

    const resp = await fetch(url, { headers: { Accept: "application/x-ndjson" } });
    if (resp.status === 404) throw new Error("Không tìm thấy tài khoản trên Lichess (404).");
    if (resp.status === 429) throw new Error("Lichess đang giới hạn tốc độ (429). Vui lòng đợi vài giây.");
    if (!resp.ok) throw new Error(`Lỗi tải ván đấu (HTTP ${resp.status}).`);
    const txt = await resp.text();
    const out = [];
    for (const line of txt.split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      try { out.push(normalizeGame(JSON.parse(t))); } catch {}
    }
    return out;
  }

  async function fetchBundle(rawUsername) {
    const username = cleanUsername(rawUsername);
    if (!username) throw new Error("Vui lòng nhập tên tài khoản Lichess.");
    const enc = encodeURIComponent(username);

    const uResp = await fetch(`${BASE}/api/user/${enc}`);
    if (uResp.status === 404) throw new Error(`Không tìm thấy người chơi "${username}" trên Lichess (404).`);
    if (uResp.status === 429) throw new Error("Lichess đang giới hạn tốc độ truy vấn (429). Hãy đợi vài giây rồi thử lại.");
    if (!uResp.ok) throw new Error(`Lỗi kết nối Lichess (HTTP ${uResp.status}).`);
    const user = await uResp.json();

    const [stRes, rhRes, firstRes, sampleRes] = await Promise.allSettled([
      fetch(`${BASE}/api/users/status?ids=${enc}&withGameIds=true`).then(r => r.ok ? r.json() : []),
      fetch(`${BASE}/api/user/${enc}/rating-history`).then(r => r.ok ? r.json() : []),
      user.count?.all > 0 ? fetchGames(user.username, { perf: "standard", oldest: true, max: 1, includePgn: true }) : Promise.resolve([]),
      user.count?.all > 0 ? fetchGames(user.username, { perf: "standard", oldest: false, max: 60, includePgn: false }) : Promise.resolve([])
    ]);

    const status = stRes.status === "fulfilled" && Array.isArray(stRes.value) ? stRes.value[0] : null;
    const rawRh = rhRes.status === "fulfilled" && Array.isArray(rhRes.value) ? rhRes.value : [];
    const history = rawRh
      .filter(s => Array.isArray(s.points) && s.points.length)
      .map(s => {
        const pts = s.points.map(([y, m0, d, r]) => ({
          date: `${String(d).padStart(2,"0")}/${String(m0+1).padStart(2,"0")}/${y}`,
          ts: Date.UTC(y, m0, d),
          rating: r
        }));
        let peak = pts[0], minR = pts[0].rating;
        for (const p of pts) {
          if (p.rating >= peak.rating) peak = p;
          if (p.rating < minR) minR = p.rating;
        }
        return { name: s.name, label: perfLabel(s.name), points: pts, peak, minRating: minR, current: pts[pts.length - 1].rating };
      });

    let firstGame = firstRes.status === "fulfilled" && firstRes.value.length ? firstRes.value[0] : null;
    if (!firstGame && user.count?.all > 0) {
      try {
        const anyOldest = await fetchGames(user.username, { perf: "all", oldest: true, max: 1, includePgn: true });
        if (anyOldest.length) firstGame = anyOldest[0];
      } catch {}
    }

    const playstyleSample = sampleRes.status === "fulfilled" && Array.isArray(sampleRes.value) ? sampleRes.value : [];
    return { user, status, history, firstGame, playstyleSample };
  }

  /* ===================== PLAYSTYLE & ACCURACY ANALYZER ===================== */
  function isSharpOp(name) {
    const lo = (name || "").toLowerCase();
    return /gambit|sicilian|king's indian|grünfeld|grunfeld|benoni|dutch|pirc|alekhine|attack|dragon|najdorf|traxler|fried liver|winawer|vienna|scotch|danish|trompowsky|stafford|bird/.test(lo);
  }
  function isSolidOp(name) {
    const lo = (name || "").toLowerCase();
    return /caro-kann|slav|queen's gambit declined|london|french|berlin|petrov|russian|catalan|nimzo-indian|queen's indian|english|réti|reti|colle|torre|giuoco pianissimo|philidor|exchange|closed/.test(lo);
  }
  function normalizeOpGroup(name) {
    if (!name || !name.trim()) return "Khai cuộc khác";
    const s = name.trim();
    const ci = s.indexOf(":");
    if (ci > 0) {
      const base = s.slice(0, ci).trim();
      const rest = s.slice(ci + 1).trim();
      const cm = rest.indexOf(",");
      const sub = cm > 0 ? rest.slice(0, cm).trim() : rest;
      return sub && sub.length <= 26 ? `${base}: ${sub}` : base;
    }
    return s;
  }

  function analyzePlaystyle(username, games) {
    const r = {
      total: 0, wins: 0, draws: 0, losses: 0,
      wGames: 0, wWins: 0, wDraws: 0, bGames: 0, bWins: 0, bDraws: 0,
      shortN: 0, midN: 0, longN: 0, shortPts: 0, midPts: 0, longPts: 0,
      winMate: 0, winResign: 0, winTime: 0, lossMate: 0, lossResign: 0, lossTime: 0,
      avgMoves: 0, whiteOps: [], blackOps: [], insights: []
    };
    const wMap = new Map(), bMap = new Map();
    let mvSum = 0, mvN = 0, sharpN = 0, solidN = 0, gambitN = 0, qWins = 0, qLosses = 0;
    let accSum = 0, accN = 0, wAccSum = 0, wAccN = 0, bAccSum = 0, bAccN = 0;
    let minAcc = 101, maxAcc = -1, acplSum = 0, acplN = 0;
    let inSum = 0, mSum = 0, blSum = 0, errN = 0;

    for (const g of (games || [])) {
      if (!g.isStandard) continue;
      r.total++;
      const isW = g.whiteName.toLowerCase() === username.toLowerCase();
      const res = !g.winner ? "DRAW" : ((g.winner === "white") === isW ? "WIN" : "LOSS");
      const pt = res === "WIN" ? 1 : (res === "DRAW" ? 0.5 : 0);

      if (res === "WIN") r.wins++; else if (res === "LOSS") r.losses++; else r.draws++;
      if (isW) { r.wGames++; if (res === "WIN") r.wWins++; else if (res === "DRAW") r.wDraws++; }
      else { r.bGames++; if (res === "WIN") r.bWins++; else if (res === "DRAW") r.bDraws++; }

      const fullMoves = Math.ceil((g.plyCount || 0) / 2);
      if (fullMoves > 0) {
        mvSum += fullMoves; mvN++;
        if (fullMoves < 25) { r.shortN++; r.shortPts += pt; if (res === "WIN") qWins++; else if (res === "LOSS") qLosses++; }
        else if (fullMoves < 45) { r.midN++; r.midPts += pt; }
        else { r.longN++; r.longPts += pt; }
      }

      const st = (g.status || "").toLowerCase();
      if (res === "WIN") {
        if (st === "mate") r.winMate++; else if (st === "outoftime" || st === "timeout") r.winTime++; else if (st === "resign") r.winResign++;
      } else if (res === "LOSS") {
        if (st === "mate") r.lossMate++; else if (st === "outoftime" || st === "timeout") r.lossTime++; else if (st === "resign") r.lossResign++;
      }

      const gAcc = isW ? g.whiteAcc : g.blackAcc;
      const gAcpl = isW ? g.whiteAcpl : g.blackAcpl;
      const gi = isW ? g.whiteInacc : g.blackInacc;
      const gm = isW ? g.whiteMistake : g.blackMistake;
      const gb = isW ? g.whiteBlunder : g.blackBlunder;
      if (gAcc != null && gAcc > 0) {
        accSum += gAcc; accN++;
        if (gAcc > maxAcc) maxAcc = gAcc;
        if (gAcc < minAcc) minAcc = gAcc;
        if (isW) { wAccSum += gAcc; wAccN++; } else { bAccSum += gAcc; bAccN++; }
      }
      if (gAcpl != null && gAcpl >= 0) { acplSum += gAcpl; acplN++; }
      if (gi != null || gm != null || gb != null) { inSum += gi || 0; mSum += gm || 0; blSum += gb || 0; errN++; }

      const op = normalizeOpGroup(g.openingName);
      if (isSharpOp(g.openingName)) sharpN++;
      if (isSolidOp(g.openingName)) solidN++;
      if ((g.openingName || "").toLowerCase().includes("gambit")) gambitN++;
      const map = isW ? wMap : bMap;
      if (!map.has(op)) map.set(op, { eco: g.eco || "", name: op, side: isW ? "cầm Trắng" : "cầm Đen", games: 0, wins: 0, draws: 0, losses: 0, accSum: 0, accN: 0 });
      const o = map.get(op);
      o.games++;
      if (res === "WIN") o.wins++; else if (res === "DRAW") o.draws++; else o.losses++;
      if (gAcc != null && gAcc > 0) { o.accSum += gAcc; o.accN++; }
    }

    if (!r.total) return r;
    const scoreOf = o => o.games ? ((o.wins + 0.5 * o.draws) * 100) / o.games : 0;
    const sortOps = m => [...m.values()].sort((a, b) => b.games - a.games || scoreOf(b) - scoreOf(a));

    r.avgMoves = mvN ? mvSum / mvN : 0;
    r.wScorePct = r.wGames ? ((r.wWins + 0.5 * r.wDraws) * 100) / r.wGames : 0;
    r.bScorePct = r.bGames ? ((r.bWins + 0.5 * r.bDraws) * 100) / r.bGames : 0;
    r.shortScore = r.shortN ? (r.shortPts * 100) / r.shortN : 0;
    r.midScore = r.midN ? (r.midPts * 100) / r.midN : 0;
    r.longScore = r.longN ? (r.longPts * 100) / r.longN : 0;

    r.analyzedN = accN;
    r.avgAcc = accN ? accSum / accN : null;
    r.wAvgAcc = wAccN ? wAccSum / wAccN : null;
    r.bAvgAcc = bAccN ? bAccSum / bAccN : null;
    r.bestAcc = maxAcc >= 0 ? maxAcc : null;
    r.worstAcc = minAcc <= 100 ? minAcc : null;
    r.avgAcpl = acplN ? acplSum / acplN : null;
    r.avgInacc = errN ? inSum / errN : null;
    r.avgMistake = errN ? mSum / errN : null;
    r.avgBlunder = errN ? blSum / errN : null;

    const wAll = sortOps(wMap), bAll = sortOps(bMap);
    r.whiteOps = wAll.slice(0, 5);
    r.blackOps = bAll.slice(0, 5);

    let bestW = null, weakOp = null;
    for (const o of [...wAll, ...bAll]) {
      if (o.games < 2 || o.name === "Khai cuộc khác") continue;
      if (!bestW || scoreOf(o) > scoreOf(bestW) || (scoreOf(o) === scoreOf(bestW) && o.games > bestW.games)) bestW = o;
      if (!weakOp || scoreOf(o) < scoreOf(weakOp) || (scoreOf(o) === scoreOf(weakOp) && o.games > weakOp.games)) weakOp = o;
    }
    if (bestW === weakOp) weakOp = null;

    const n = r.total;
    const sharpRate = sharpN / n, solidRate = solidN / n, gambitRate = gambitN / n;
    const mateWinRate = r.wins ? r.winMate / r.wins : 0;
    const quickWinRate = qWins / n, quickLossRate = qLosses / n, drawRate = r.draws / n;
    const longShare = r.longN / n;
    const flagLossRate = r.losses ? r.lossTime / r.losses : 0;
    const flagWinRate = r.wins ? r.winTime / r.wins : 0;

    r.attackScore = clamp(36 + sharpRate * 32 + gambitRate * 25 + mateWinRate * 26 + quickWinRate * 28 + (1 - drawRate) * 10);
    r.defenseScore = clamp(40 + solidRate * 32 + (1 - quickLossRate) * 24 + drawRate * 22 + (r.avgBlunder != null ? Math.max(-14, (2.2 - r.avgBlunder) * 6) : 0));
    r.tacticsScore = clamp(38 + mateWinRate * 30 + sharpRate * 22 + (r.shortN >= 3 ? (r.shortScore / 100) * 18 : 10) + (r.avgAcc != null ? (r.avgAcc - 65) * 0.45 : 8));
    r.endgameScore = clamp(35 + longShare * 25 + (r.longN >= 2 ? (r.longScore / 100) * 38 : (r.avgMoves / 60) * 25) + (r.avgAcc != null ? (r.avgAcc - 65) * 0.30 : 6));
    r.timeScore = clamp(68 - flagLossRate * 48 + flagWinRate * 22);
    r.accScore = r.avgAcc != null ? clamp(r.avgAcc) : null;
    r.attackBalance = Math.max(15, Math.min(85, Math.round(50 + (r.attackScore - r.defenseScore) * 0.9)));

    if (gambitRate >= 0.22 && r.attackScore >= 68) { r.archetype = "Chuyên gia Gambit & Săn Vua"; r.tag = "TẤN CÔNG MẠO HIỂM"; }
    else if (r.attackBalance >= 58 && r.attackScore >= 65) { r.archetype = "Chiến binh Tấn công Sắc bén"; r.tag = "THIÊN VỀ TẤN CÔNG"; }
    else if (r.attackBalance <= 43 && r.defenseScore >= 65) { r.archetype = "Pháo đài Phòng thủ Kiên cố"; r.tag = "THIÊN VỀ PHÒNG THỦ"; }
    else if (r.endgameScore >= 72 && r.avgMoves >= 38) { r.archetype = "Cao thủ Tàn cuộc Bền bỉ"; r.tag = "MẠNH TÀN CUỘC"; }
    else if (r.avgAcc != null && r.avgAcc >= 85) { r.archetype = "Kỳ thủ Chuẩn xác & Toàn diện"; r.tag = "TOÀN DIỆN — ĐỘ CHÍNH XÁC CAO"; }
    else if (quickWinRate >= 0.25) { r.archetype = "Sát thủ Tốc chiến Trung cuộc"; r.tag = "CHỦ ĐỘNG — QUYẾT ĐOÁN"; }
    else { r.archetype = "Kỳ thủ Toàn diện Cân bằng"; r.tag = "CÂN BẰNG CÔNG — THỦ"; }

    if (r.attackBalance >= 58) r.insights.push(`Lối đánh thiên về Tấn công (${r.attackBalance}%): hay chọn thế cờ sắc bén/bất đối xứng và dứt điểm bằng chiếu hết (${r.winMate}/${Math.max(1, r.wins)} trận thắng).`);
    else if (r.attackBalance <= 43) r.insights.push(`Lối đánh thiên về Phòng thủ — Vị trí (${100 - r.attackBalance}% chắc chắn): hạn chế thua sớm dưới 25 nước và ưu tiên cấu trúc vững vàng.`);
    else r.insights.push(`Lối đánh cân bằng giữa Tấn công (${r.attackScore}) và Phòng thủ (${r.defenseScore}), linh hoạt theo thế trận.`);

    if (r.avgAcc != null) {
      const acplTxt = r.avgAcpl != null ? ` · ACPL ${r.avgAcpl.toFixed(0)}` : "";
      const errTxt = r.avgBlunder != null ? ` (TB ${r.avgBlunder.toFixed(1)} nước ?? và ${r.avgMistake.toFixed(1)} nước ? mỗi ván)` : "";
      r.insights.push(`Độ chính xác nước đi trung bình đạt ${r.avgAcc.toFixed(1)}%${acplTxt}${errTxt} qua ${r.analyzedN} ván được Lichess chấm máy.`);
    } else {
      r.insights.push(`Các ván gần nhất chưa có dữ liệu chấm máy trên Lichess — bấm "Phân tích" ở bất kỳ ván nào bên dưới để chấm trực tiếp bằng Stockfish!`);
    }
    if (bestW) r.insights.push(`Vũ khí hiệu quả nhất (${bestW.side}): ${bestW.eco ? "[" + bestW.eco + "] " : ""}${bestW.name} (đạt ${scoreOf(bestW).toFixed(0)}% điểm trong ${bestW.games} ván).`);
    if (weakOp && scoreOf(weakOp) < 48) r.insights.push(`Khai cuộc hay mất điểm (${weakOp.side}): ${weakOp.eco ? "[" + weakOp.eco + "] " : ""}${weakOp.name} (chỉ đạt ${scoreOf(weakOp).toFixed(0)}% điểm trong ${weakOp.games} ván — nên ôn thêm).`);
    if (flagLossRate >= 0.35 && r.lossTime >= 3) r.insights.push(`Lưu ý quản lý thời gian: ${(flagLossRate * 100).toFixed(0)}% trận thua (${r.lossTime}/${r.losses}) do hết giờ — cần đẩy nhịp ở trung cuộc.`);
    else if (r.longN >= 4) r.insights.push(`Độ dài trung bình ${r.avgMoves.toFixed(0)} nước/ván; trong ${r.longN} ván tàn cuộc (>=45 nước) đạt ${r.longScore.toFixed(0)}% điểm.`);

    return r;
  }

  function renderPlaystyleCardHtml(username, sample) {
    const ps = analyzePlaystyle(username, sample);
    if (!ps.total) return "";

    const metricBox = (label, score, col, valStr) => `
      <div class="rounded-xl p-2.5 bg-[#1c2630] border border-[#283542] space-y-1.5">
        <div class="flex justify-between items-center text-[11px] font-bold">
          <span class="text-[#dce8f5]">${label}</span>
          <span class="mono font-black" style="color:${col}">${valStr || (score + "/100")}</span>
        </div>
        <div class="h-1.5 bg-[#0c1218] rounded-full overflow-hidden">
          <div class="h-full rounded-full" style="width:${Math.max(0, Math.min(100, score))}%;background:${col}"></div>
        </div>
      </div>`;

    const repListHtml = (title, list, sub, col) => `
      <div class="rounded-xl p-3 bg-[#1c2630] border border-[#283542] space-y-2">
        <div class="flex justify-between items-center gap-2 text-xs">
          <strong style="color:${col}">${title}</strong>
          <span class="text-[11px] text-[#96a7ba] font-bold">${sub}</span>
        </div>
        ${list.length ? list.map(o => {
          const sc = ((o.wins + 0.5 * o.draws) * 100) / Math.max(1, o.games);
          const scCol = sc >= 58 ? "#86efac" : (sc <= 42 ? "#fca5a5" : "#cbd5e1");
          const accTxt = o.accN ? ` · CX ${(o.accSum / o.accN).toFixed(0)}%` : "";
          const wp = (o.wins * 100 / o.games).toFixed(1), dp = (o.draws * 100 / o.games).toFixed(1), lp = (o.losses * 100 / o.games).toFixed(1);
          return `<div class="space-y-1">
            <div class="flex justify-between items-center gap-2 text-[11.5px]">
              <span class="text-white font-bold truncate">${o.eco ? `<span class="text-[#5eead4] mono">[${esc(o.eco)}]</span> ` : ""}${esc(o.name)}</span>
              <span class="mono font-bold shrink-0" style="color:${scCol}">${o.games} ván · ${sc.toFixed(0)}%${accTxt}</span>
            </div>
            <div class="h-1.5 rounded-full overflow-hidden flex bg-[#0c1218]">
              <div style="width:${wp}%;background:#22c55e"></div>
              <div style="width:${dp}%;background:#64748b"></div>
              <div style="width:${lp}%;background:#ef4444"></div>
            </div>
          </div>`;
        }).join("") : `<div class="text-xs text-[#96a7ba]">Chưa đủ dữ liệu khai cuộc.</div>`}
      </div>`;

    return `<div class="card p-4 border-l-4 border-l-[#a855f7] space-y-3.5">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-xs font-extrabold uppercase tracking-wider text-[#d8b4fe]">🎯 Phân tích Lối chơi &amp; Độ chính xác</span>
          <span class="px-2.5 py-0.5 rounded-full text-[10.5px] font-black bg-[#241538] border border-[#a855f7] text-[#e9d5ff]">${esc(ps.tag)}</span>
        </div>
        <span class="text-[11px] text-[#96a7ba]">Tổng hợp từ ${ps.total} ván tiêu chuẩn gần nhất</span>
      </div>

      <div class="text-lg font-black text-white">${esc(ps.archetype)}</div>

      <!-- Attack vs Defense Balance Bar -->
      <div class="space-y-1">
        <div class="flex justify-between text-[11.5px] font-bold">
          <span class="text-[#a5d8f3]">🛡 Phòng thủ / Chắc chắn: ${100 - ps.attackBalance}%</span>
          <span class="text-[#fb923c]">⚔ Tấn công / Sắc bén: ${ps.attackBalance}%</span>
        </div>
        <div class="relative h-3 rounded-full overflow-hidden flex bg-[#0c1218]">
          <div style="width:${100 - ps.attackBalance}%;background:#3888d4"></div>
          <div style="width:${ps.attackBalance}%;background:#f97316"></div>
          <div class="absolute top-0 bottom-0 left-1/2 w-[2px] bg-white/90"></div>
        </div>
      </div>

      <!-- 6 Playstyle Metric Bars -->
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        ${metricBox("Tấn công / Chủ động", ps.attackScore, "#fb923c")}
        ${metricBox("Phòng thủ / Vững chắc", ps.defenseScore, "#a5d8f3")}
        ${metricBox("Chiến thuật / Đột biến", ps.tacticsScore, "#d8b4fe")}
        ${metricBox("Tàn cuộc / Bền bỉ", ps.endgameScore, "#f0c15c")}
        ${metricBox("Độ chính xác nước đi", ps.accScore || 0, "#5eead4", ps.avgAcc != null ? ps.avgAcc.toFixed(1) + "%" : "Chưa chấm")}
        ${metricBox("Quản lý thời gian", ps.timeScore, "#86efac")}
      </div>

      <!-- Accuracy & Error Breakdown -->
      <div class="rounded-xl p-3 bg-[#1c2630] border border-[#283542] text-xs space-y-1">
        ${ps.avgAcc != null ? `
          <div class="flex flex-wrap items-center gap-3 font-bold">
            <span class="text-[#5eead4] text-sm font-black">Độ chính xác TB: ${ps.avgAcc.toFixed(1)}%</span>
            ${ps.wAvgAcc != null ? `<span class="text-white">Trắng: ${ps.wAvgAcc.toFixed(1)}%</span>` : ""}
            ${ps.bAvgAcc != null ? `<span class="text-[#a5d8f3]">Đen: ${ps.bAvgAcc.toFixed(1)}%</span>` : ""}
            ${ps.avgAcpl != null ? `<span class="text-[#f0c15c]">ACPL TB: ${ps.avgAcpl.toFixed(0)}</span>` : ""}
          </div>
          <div class="flex flex-wrap items-center gap-3 text-[11px] text-[#96a7ba]">
            <span>Nguồn: Lichess Stockfish (${ps.analyzedN} ván)</span>
            ${ps.avgBlunder != null ? `<span class="text-[#fca5a5] font-bold">• TB lỗi/ván: ${ps.avgInacc.toFixed(1)} ?! · ${ps.avgMistake.toFixed(1)} ? · ${ps.avgBlunder.toFixed(1)} ??</span>` : ""}
            ${ps.bestAcc != null && ps.worstAcc != null ? `<span>• Cao nhất ${ps.bestAcc.toFixed(0)}% / Thấp nhất ${ps.worstAcc.toFixed(0)}%</span>` : ""}
          </div>`
        : `<div class="text-[#f0c15c] font-bold">Chưa có ván nào được chấm máy sẵn trên Lichess trong ${ps.total} ván gần nhất — hãy bấm "Phân tích" trên bất kỳ ván nào bên dưới để chấm độ chính xác bằng Stockfish!</div>`}
      </div>

      <!-- White vs Black Opening Repertoire -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        ${repListHtml("♔ Khai cuộc hay dùng — Cầm TRẮNG", ps.whiteOps, `${ps.wGames} ván · Điểm ${ps.wScorePct.toFixed(0)}%`, "#ffffff")}
        ${repListHtml("♚ Phòng thủ hay dùng — Cầm ĐEN", ps.blackOps, `${ps.bGames} ván · Điểm ${ps.bScorePct.toFixed(0)}%`, "#a5d8f3")}
      </div>

      <!-- Phase Performance + Coach Insights -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div class="rounded-xl p-3 bg-[#1c2630] border border-[#283542] space-y-1.5">
          <div class="text-[11px] font-extrabold uppercase text-[#96a7ba]">Hiệu suất theo Độ dài &amp; Cách kết thúc</div>
          <div class="text-[#d6e2ee]">• Ván ngắn (&lt;25 nước — Khai cuộc/Bẫy): <strong>${ps.shortN} ván</strong> · ${ps.shortScore.toFixed(0)}% điểm</div>
          <div class="text-[#d6e2ee]">• Trung cuộc (25–44 nước): <strong>${ps.midN} ván</strong> · ${ps.midScore.toFixed(0)}% điểm</div>
          <div class="text-[#d6e2ee]">• Tàn cuộc (&ge;45 nước): <strong>${ps.longN} ván</strong> · ${ps.longScore.toFixed(0)}% điểm (TB ${ps.avgMoves.toFixed(1)} nước)</div>
          <div class="text-[#86efac]">• Cách thắng: Chiếu hết ${ps.winMate} · Đối thủ xin thua ${ps.winResign} · Hết giờ ${ps.winTime}</div>
          <div class="text-[#fca5a5]">• Cách thua: Bị chiếu hết ${ps.lossMate} · Xin thua ${ps.lossResign} · Hết giờ ${ps.lossTime}</div>
        </div>
        <div class="rounded-xl p-3 bg-[#1c2630] border border-[#283542] space-y-1.5">
          <div class="text-[11px] font-extrabold uppercase text-[#5eead4]">Nhận xét HLV về lối đánh</div>
          ${ps.insights.map(s => `<div class="text-[#dce8f5] leading-relaxed">• ${esc(s)}</div>`).join("")}
        </div>
      </div>
    </div>`;
  }

  function renderRatingChartSvg(series) {
    if (!series || !series.points.length) {
      return `<div class="text-xs text-[#96a7ba] p-6 text-center">Chưa có dữ liệu lịch sử Elo.</div>`;
    }
    const pts = series.points;
    const col = perfColor(series.name);
    const W = 720, H = 185, pL = 46, pR = 16, pT = 18, pB = 26;
    const pw = W - pL - pR, ph = H - pT - pB;
    const padR = Math.max(30, Math.round((series.peak.rating - series.minRating) / 8));
    const lo = Math.max(400, Math.floor((series.minRating - padR) / 50) * 50);
    const hi = Math.max(lo + 100, Math.ceil((series.peak.rating + padR) / 50) * 50);
    const minT = pts[0].ts, spanT = Math.max(1, pts[pts.length - 1].ts - minT);

    const coords = pts.map(p => [
      pts.length === 1 ? pL + pw / 2 : pL + ((p.ts - minT) / spanT) * pw,
      pT + (1 - (p.rating - lo) / (hi - lo)) * ph,
      p
    ]);
    const pathD = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(" ");
    const areaD = `${pathD} L${coords[coords.length-1][0].toFixed(1)},${pT+ph} L${coords[0][0].toFixed(1)},${pT+ph} Z`;

    let grid = "";
    for (let i = 0; i <= 4; i++) {
      const f = i / 4, y = pT + (1 - f) * ph, val = Math.round(lo + f * (hi - lo));
      grid += `<line x1="${pL}" y1="${y.toFixed(1)}" x2="${W-pR}" y2="${y.toFixed(1)}" stroke="#1e2c3c" stroke-width="1"/>
               <text x="${pL-6}" y="${(y+3.5).toFixed(1)}" fill="#8ea2b8" font-size="10" text-anchor="end">${val}</text>`;
    }
    const ticks = pts.length >= 3 ? [0, Math.floor(pts.length/2), pts.length-1] : (pts.length === 2 ? [0,1] : [0]);
    const xLbls = ticks.map(i => `<text x="${Math.max(pL+24, Math.min(W-pR-24, coords[i][0])).toFixed(1)}" y="${H-7}" fill="#8ea2b8" font-size="10" text-anchor="middle">${pts[i].date}</text>`).join("");

    const peakCoord = coords.reduce((a, b) => b[2].rating >= a[2].rating ? b : a, coords[0]);
    const lastCoord = coords[coords.length - 1];
    const gid = "lg_" + Math.random().toString(36).slice(2, 8);

    return `<svg viewBox="0 0 ${W} ${H}" class="w-full h-[185px] block rounded-lg bg-[#0d141c] border border-[#233245]">
      <defs>
        <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${col}" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="${col}" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      ${grid}
      ${xLbls}
      ${pts.length >= 2 ? `<path d="${areaD}" fill="url(#${gid})"/><path d="${pathD}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>` : ""}
      <circle cx="${peakCoord[0].toFixed(1)}" cy="${peakCoord[1].toFixed(1)}" r="4" fill="#f0c15c"><title>Cao nhất: ${peakCoord[2].rating} (${peakCoord[2].date})</title></circle>
      <circle cx="${lastCoord[0].toFixed(1)}" cy="${lastCoord[1].toFixed(1)}" r="4.2" fill="#ffffff" stroke="${col}" stroke-width="1.8"><title>Hiện tại: ${lastCoord[2].rating} (${lastCoord[2].date})</title></circle>
    </svg>`;
  }

  function formatPlayerHtml(title, name, rating, diff, highlight) {
    const t = title ? `<span class="text-[#f0c15c] font-black mr-1">${esc(title)}</span>` : "";
    const dStr = diff ? `<span class="${diff > 0 ? 'text-[#86efac]' : 'text-[#fca5a5]'} ml-1">${diff > 0 ? '+' : ''}${diff}</span>` : "";
    const rStr = rating ? ` <span class="text-[#96a7ba]">(${rating}${dStr})</span>` : "";
    return `<span class="${highlight ? 'text-white font-extrabold' : 'text-[#cbd5e1]'}">${t}${esc(name)}${rStr}</span>`;
  }

  function mount(containerEl, { onAnalyzeGame, onLoadPgn }) {
    let curBundle = null;
    let curGames = [];
    let selectedPerf = null;
    let filterState = { sort: "desc", perf: "standard", color: "all", rated: "all", max: 15 };

    containerEl.innerHTML = `
      <div class="card p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="font-extrabold text-[15px] text-white flex items-center gap-2">🌐 Tra cứu Hồ sơ, Phân tích Lối chơi &amp; Lịch sử Đấu Lichess</div>
          <span class="text-[11px] text-[#96a7ba]">Lichess Public API · Tự động phân tích 60 ván gần nhất</span>
        </div>
        <div class="flex flex-wrap gap-2">
          <input id="lcUserInput" type="text" placeholder="Nhập tên tài khoản Lichess (vd: DrNykterstein) hoặc dán link lichess.org/@/..."
            class="flex-1 min-w-[230px] bg-[#0f1419] border border-[#283542] focus:border-[#1baca6] rounded-lg px-3 py-2 text-sm text-white font-bold outline-none" />
          <button id="lcBtnSearch" class="btn btn-teal px-4">🔍 Tìm hồ sơ</button>
          <button id="lcBtnRefresh" class="btn hidden">↻ Làm mới</button>
        </div>
        <div id="lcChips" class="flex flex-wrap items-center gap-1.5 text-[11.5px]"></div>
        <div id="lcStatus" class="hidden text-xs font-bold px-3 py-2 rounded-lg"></div>
      </div>
      <div id="lcBody" class="space-y-4 mt-4"></div>
    `;

    const inp = containerEl.querySelector("#lcUserInput");
    const btnSearch = containerEl.querySelector("#lcBtnSearch");
    const btnRefresh = containerEl.querySelector("#lcBtnRefresh");
    const chipsEl = containerEl.querySelector("#lcChips");
    const statusEl = containerEl.querySelector("#lcStatus");
    const bodyEl = containerEl.querySelector("#lcBody");

    function setStatus(type, msg) {
      if (!msg) { statusEl.classList.add("hidden"); return; }
      statusEl.classList.remove("hidden");
      statusEl.className = type === "err"
        ? "text-xs font-bold px-3 py-2 rounded-lg bg-[#2e1719] border border-[#ca3431]/60 text-[#fca5a5]"
        : "text-xs font-bold px-3 py-2 rounded-lg bg-[#102b2e] border border-[#1baca6]/60 text-[#5eead4]";
      statusEl.textContent = msg;
    }

    function renderChips() {
      const rec = loadRecent();
      const suggested = [
        ["DrNykterstein", "DrNykterstein (Carlsen)"],
        ["Alireza2003", "Alireza2003 (Firouzja)"],
        ["nihalsarin", "nihalsarin"],
        ["DanielNaroditsky", "DanielNaroditsky"]
      ];
      let html = "";
      if (rec.length) {
        html += `<span class="text-[#96a7ba] font-bold">Gần đây:</span>`;
        html += rec.slice(0, 4).map(u => `<button class="f-pill !py-1 !text-[11px] !border-[#1baca6]/50 !text-[#5eead4]" data-lc-u="${esc(u)}">🕘 ${esc(u)}</button>`).join("");
      }
      html += `<span class="text-[#96a7ba] font-bold ml-1">Gợi ý GM:</span>`;
      html += suggested.map(([u, l]) => `<button class="f-pill !py-1 !text-[11px]" data-lc-u="${esc(u)}">👤 ${esc(l)}</button>`).join("");
      chipsEl.innerHTML = html;
      chipsEl.querySelectorAll("[data-lc-u]").forEach(b => b.onclick = () => {
        inp.value = b.dataset.lcU;
        runSearch(b.dataset.lcU);
      });
    }

    function renderGuide() {
      bodyEl.innerHTML = `<div class="card p-5 space-y-2 text-xs text-[#cfd9e6]">
        <div class="text-sm font-extrabold text-white">Xem trọn bộ Hồ sơ &amp; Phân tích Lối chơi Lichess</div>
        <div>• Nhập tên tài khoản Lichess của bạn hoặc bất kỳ kỳ thủ nào ở ô trên rồi bấm <strong>Tìm hồ sơ</strong>.</div>
        <div>• Tự động phân tích <strong>60 ván gần nhất</strong>: <strong>Xu hướng Phòng thủ ↔ Tấn công</strong>, <strong>6 chỉ số lối chơi</strong>, <strong>Độ chính xác % &amp; ACPL</strong>, và <strong>Kho khai cuộc hay dùng (tách Trắng / Đen)</strong>.</div>
        <div>• Xem ngay <strong>Ván đấu đầu tiên trên Lichess</strong>, duyệt lịch sử đấu theo <em>Mới nhất</em> / <em>Từ ván đầu tiên</em> và bấm <strong>Phân tích</strong> 1 chạm!</div>
      </div>`;
    }

    function gameCardHtml(g, username, isFirstCard) {
      const isW = g.whiteName.toLowerCase() === username.toLowerCase();
      const res = !g.winner ? "DRAW" : ((g.winner === "white") === isW ? "WIN" : "LOSS");
      const score = g.winner === "white" ? "1-0" : (g.winner === "black" ? "0-1" : "½-½");
      const col = res === "WIN" ? "#4caf50" : (res === "LOSS" ? "#ca3431" : "#64748b");
      const badgeBg = res === "WIN" ? "#15301c" : (res === "LOSS" ? "#2e1719" : "#1e293b");
      const badgeFg = res === "WIN" ? "#86efac" : (res === "LOSS" ? "#fca5a5" : "#cbd5e1");
      const resVi = res === "WIN" ? "THẮNG" : (res === "LOSS" ? "THUA" : "HÒA");
      const modeTxt = `${perfLabel(g.perf || g.speed)}${g.timeControl ? " " + g.timeControl : ""}${!g.isStandard ? " (" + perfLabel(g.variant) + ")" : ""}`;
      const canAnalyze = g.isStandard && g.pgn && g.pgn.trim().length > 0;
      const gKey = isFirstCard ? "FIRST" : g.id;
      const gAcc = isW ? g.whiteAcc : g.blackAcc;
      const gAcpl = isW ? g.whiteAcpl : g.blackAcpl;
      const accCol = gAcc >= 85 ? "#5eead4" : (gAcc >= 70 ? "#86efac" : (gAcc >= 55 ? "#f0c15c" : "#fca5a5"));

      return `<div class="rounded-xl p-3 bg-[#1c2630] border border-[#283542] border-l-4 flex flex-wrap items-center justify-between gap-3" style="border-left-color:${col}">
        <div class="space-y-1 min-w-[260px] flex-1">
          <div class="flex flex-wrap items-center gap-2 text-[11px]">
            <span class="px-2 py-0.5 rounded-full font-black" style="background:${badgeBg};color:${badgeFg};border:1px solid ${col}66">${resVi} ${score}</span>
            <span class="font-bold text-[#5eead4]">${esc(modeTxt)}</span>
            <span class="text-[#96a7ba]">• ${g.rated ? "Tính Elo" : "Giao hữu"}</span>
            ${g.plyCount ? `<span class="text-[#96a7ba]">• ${Math.ceil(g.plyCount/2)} nước</span>` : ""}
            ${gAcc ? `<span class="px-1.5 py-0.5 rounded font-black bg-[#0d141c]" style="color:${accCol};border:1px solid ${accCol}66">CX ${gAcc}%${gAcpl != null ? " · ACPL " + gAcpl : ""}</span>` : ""}
            ${g.status ? `<span class="text-[#c8d6e5]">• ${esc(statusVi(g.status))}</span>` : ""}
            <span class="text-[#7e92a8]">• ${fmtDateTime(g.createdAt)}</span>
          </div>
          <div class="text-xs flex flex-wrap items-center gap-1.5">
            <span class="text-[#96a7ba]">Trắng:</span> ${formatPlayerHtml(g.whiteTitle, g.whiteName, g.whiteRating, g.whiteDiff, isW)}
            <span class="text-[#66788c] font-bold">vs</span>
            <span class="text-[#96a7ba]">Đen:</span> ${formatPlayerHtml(g.blackTitle, g.blackName, g.blackRating, g.blackDiff, !isW)}
          </div>
          ${g.openingName ? `<div class="text-[11px] text-[#a5c4e0]">📖 ${g.eco ? `<strong class="mono text-[#81b64c]">[${esc(g.eco)}]</strong> ` : ""}${esc(g.openingName)}</div>` : ""}
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          ${canAnalyze
            ? `<button class="btn btn-sm btn-primary" data-lc-analyze="${esc(gKey)}">🚀 Phân tích</button>
               <button class="btn btn-sm" data-lc-pgn="${esc(gKey)}">📥 PGN</button>`
            : `<span class="text-[11px] text-[#96a7ba] px-2 py-1 rounded bg-[#161d24] border border-[#283542]">${g.isStandard ? "Không có PGN" : "Biến thể " + esc(perfLabel(g.variant))}</span>`}
          <a href="${esc(g.url)}" target="_blank" rel="noopener" class="btn btn-sm btn-blue no-underline">↗ Web</a>
        </div>
      </div>`;
    }

    function renderAll() {
      if (!curBundle) { renderGuide(); return; }
      const { user, status, history, firstGame, playstyleSample } = curBundle;
      const online = !!status?.online;
      const cnt = user.count || {};
      const w = cnt.win || 0, d = cnt.draw || 0, l = cnt.loss || 0, tot = Math.max(1, w + d + l);
      const prof = user.profile || {};
      const realName = prof.realName || `${prof.firstName || ""} ${prof.lastName || ""}`.trim();
      const metaParts = [];
      if (realName) metaParts.push(realName);
      if (prof.location) metaParts.push(prof.location);
      if (prof.flag || prof.country) metaParts.push(`Quốc gia: ${prof.flag || prof.country}`);
      metaParts.push(`Tham gia: ${fmtDate(user.createdAt)}`);
      metaParts.push(`Thời gian chơi: ${fmtPlayTime(user.playTime?.total)}`);
      if (prof.fideRating) metaParts.push(`FIDE: ${prof.fideRating}`);
      if (prof.uscfRating) metaParts.push(`USCF: ${prof.uscfRating}`);

      const prefOrder = ["bullet","blitz","rapid","classical","puzzle","ultraBullet","correspondence","chess960"];
      const perfsObj = user.perfs || {};
      const perfList = [];
      for (const k of prefOrder) {
        if (perfsObj[k] && (perfsObj[k].games > 0 || ["bullet","blitz","rapid","classical"].includes(k))) {
          perfList.push([k, perfsObj[k]]);
        }
      }
      for (const [k, v] of Object.entries(perfsObj)) {
        if (perfList.length >= 9) break;
        if (!prefOrder.includes(k) && v && v.games > 0 && v.rating) perfList.push([k, v]);
      }

      if (!selectedPerf && history.length) {
        const pick = ["blitz","rapid","bullet","classical","puzzle"].find(k => history.some(h => h.name.toLowerCase() === k && h.points.length >= 3));
        selectedPerf = pick || history[0].name;
      }
      const activeSeries = history.find(h => h.name.toLowerCase() === (selectedPerf || "").toLowerCase()) || history[0] || null;

      let bw = 0, bd = 0, bl = 0, netDiff = 0;
      const opMap = {};
      for (const g of curGames) {
        const isW = g.whiteName.toLowerCase() === user.username.toLowerCase();
        if (!g.winner) bd++;
        else if ((g.winner === "white") === isW) bw++;
        else bl++;
        const df = isW ? g.whiteDiff : g.blackDiff;
        if (df) netDiff += df;
        if (g.openingName) {
          const shortOp = g.openingName.split(":")[0].trim();
          opMap[shortOp] = (opMap[shortOp] || 0) + 1;
        }
      }
      const topOps = Object.entries(opMap).sort((a,b) => b[1] - a[1]).slice(0, 3).map(([k,v]) => `${k} (${v})`).join(" • ");
      const sampleForStyle = playstyleSample && playstyleSample.length ? playstyleSample : curGames;

      bodyEl.innerHTML = `
        <!-- 1. PLAYER HEADER -->
        <div class="card p-4 border-l-4 space-y-3" style="border-left-color:${online ? '#4caf50' : '#1baca6'}">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              ${user.title ? `<span class="px-2 py-0.5 rounded bg-[#3b280e] border border-[#f0c15c] text-[#f0c15c] text-xs font-black">${esc(user.title)}</span>` : ""}
              <h2 class="text-xl font-black text-white">${esc(user.username)}</h2>
              ${user.patron ? `<span class="px-2 py-0.5 rounded bg-[#241538] border border-[#a855f7] text-[#d8b4fe] text-[11px] font-bold">Patron</span>` : ""}
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${online ? 'bg-[#15301c] border-[#4caf50] text-[#86efac]' : 'bg-[#1c2630] border-[#283542] text-[#96a7ba]'}">
                ${online ? (status?.playingId ? "● Đang thi đấu trực tiếp" : "● Đang trực tuyến") : "Hoạt động: " + fmtSeen(user.seenAt, false)}
              </span>
            </div>
            <a href="${esc(user.url || BASE + '/@/' + user.username)}" target="_blank" rel="noopener" class="btn btn-sm btn-blue no-underline">↗ Mở trang Lichess</a>
          </div>
          <div class="text-xs text-[#c6d6e8]">${esc(metaParts.join("  •  "))}</div>
          ${prof.bio ? `<div class="text-xs italic text-[#96a7ba] leading-relaxed">${esc(prof.bio.slice(0, 260))}</div>` : ""}
          <div class="space-y-1.5 pt-1">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <strong class="text-white">Tổng sự nghiệp: ${(cnt.all || 0).toLocaleString()} ván (${(cnt.rated || 0).toLocaleString()} tính Elo)</strong>
              <div class="flex flex-wrap gap-3 font-bold">
                <span class="text-[#86efac]">Thắng: ${w.toLocaleString()} (${(w*100/tot).toFixed(1)}%)</span>
                <span class="text-[#cbd5e1]">Hòa: ${d.toLocaleString()} (${(d*100/tot).toFixed(1)}%)</span>
                <span class="text-[#fca5a5]">Thua: ${l.toLocaleString()} (${(l*100/tot).toFixed(1)}%)</span>
              </div>
            </div>
            <div class="h-3 rounded-full overflow-hidden flex bg-[#0c1218]">
              <div style="width:${(w*100/tot).toFixed(2)}%;background:#22c55e"></div>
              <div style="width:${(d*100/tot).toFixed(2)}%;background:#64748b"></div>
              <div style="width:${(l*100/tot).toFixed(2)}%;background:#ef4444"></div>
            </div>
          </div>
        </div>

        <!-- 2. RATINGS GRID -->
        <div class="card p-4 space-y-2.5">
          <div class="flex flex-wrap justify-between items-center gap-2">
            <span class="text-xs font-extrabold uppercase tracking-wider text-[#96a7ba]">Thông số Elo theo Thể loại</span>
            <span class="text-[11px] text-[#7d91a8]">Bấm từng thể loại để chuyển biểu đồ Elo</span>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            ${perfList.map(([k, ps]) => {
              const col = perfColor(k);
              const isAct = activeSeries && activeSeries.name.toLowerCase() === k.toLowerCase();
              const prog = ps.prog ? `<span class="text-xs font-extrabold ${ps.prog > 0 ? 'text-[#86efac]' : 'text-[#fca5a5]'}">${ps.prog > 0 ? '+' : ''}${ps.prog}</span>` : "";
              return `<div class="rounded-xl p-3 bg-[#1c2630] border cursor-pointer hover:brightness-110 transition" data-lc-perf="${esc(k)}" style="border-color:${isAct ? col : '#283542'}">
                <div class="flex justify-between items-center text-[11.5px]">
                  <strong style="color:${col}">${esc(perfLabel(k))}</strong>
                  <span class="text-[#96a7ba]">${(ps.games || 0).toLocaleString()} ván</span>
                </div>
                <div class="flex items-baseline gap-2 mt-1">
                  <span class="text-2xl font-black mono ${ps.games ? 'text-white' : 'text-[#66788c]'}">${ps.games ? ps.rating + (ps.prov ? "?" : "") : "—"}</span>
                  ${prog}
                </div>
              </div>`;
            }).join("")}
          </div>
        </div>

        <!-- 3. RATING HISTORY CHART -->
        ${history.length ? `<div class="card p-4 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-extrabold uppercase tracking-wider text-[#96a7ba]">📈 Biểu đồ Lịch sử Elo</span>
            ${activeSeries ? `<span class="text-xs font-bold text-[#f0c15c]">${esc(activeSeries.label)}: Hiện tại ${activeSeries.current} • Cao nhất ${activeSeries.peak.rating} (${activeSeries.peak.date}) • Thấp nhất ${activeSeries.minRating}</span>` : ""}
          </div>
          <div class="flex flex-wrap gap-1.5">
            ${history.map(s => `<button class="f-pill ${activeSeries && s.name === activeSeries.name ? 'active' : ''}" data-lc-hist="${esc(s.name)}">${esc(s.label)} (${s.current})</button>`).join("")}
          </div>
          ${renderRatingChartSvg(activeSeries)}
        </div>` : ""}

        <!-- 4. PLAYSTYLE & ACCURACY ANALYTICS -->
        ${renderPlaystyleCardHtml(user.username, sampleForStyle)}

        <!-- 5. FIRST GAME HIGHLIGHT -->
        ${firstGame ? `<div class="card p-4 border-l-4 border-l-[#f0c15c] space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-extrabold uppercase tracking-wider text-[#f0c15c]">👑 Ván đấu đầu tiên trên Lichess (${fmtDateTime(firstGame.createdAt)})</span>
            <button id="lcBtnOldestAll" class="btn btn-sm" style="background:#332812;border-color:#f0c15c;color:#f0c15c">🕘 Xem loạt ván đầu tiên</button>
          </div>
          ${gameCardHtml(firstGame, user.username, true)}
        </div>` : ""}

        <!-- 6. MATCH HISTORY + FILTERS -->
        <div class="card p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-extrabold uppercase tracking-wider text-white">🕘 Lịch sử Đấu của ${esc(user.username)} (${curGames.length} ván)</span>
            <span class="text-[11px] font-bold text-[#5eead4]">${filterState.sort === "asc" ? "Đang xếp: Từ ván đầu tiên (Cũ nhất)" : "Đang xếp: Mới nhất trước"}</span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <select id="lcFSort" class="bg-[#1c2630] border border-[#283542] rounded-lg px-2.5 py-1.5 text-xs font-bold text-white outline-none">
              <option value="desc" ${filterState.sort==="desc"?"selected":""}>Mới nhất trước</option>
              <option value="asc" ${filterState.sort==="asc"?"selected":""}>Từ ván đầu tiên (Cũ nhất)</option>
            </select>
            <select id="lcFPerf" class="bg-[#1c2630] border border-[#283542] rounded-lg px-2.5 py-1.5 text-xs font-bold text-white outline-none">
              <option value="standard" ${filterState.perf==="standard"?"selected":""}>Cờ tiêu chuẩn</option>
              <option value="bullet" ${filterState.perf==="bullet"?"selected":""}>Bullet</option>
              <option value="blitz" ${filterState.perf==="blitz"?"selected":""}>Blitz</option>
              <option value="rapid" ${filterState.perf==="rapid"?"selected":""}>Rapid</option>
              <option value="classical" ${filterState.perf==="classical"?"selected":""}>Classical</option>
              <option value="correspondence" ${filterState.perf==="correspondence"?"selected":""}>Cờ thư tín</option>
              <option value="all" ${filterState.perf==="all"?"selected":""}>Tất cả (gồm biến thể)</option>
            </select>
            <select id="lcFColor" class="bg-[#1c2630] border border-[#283542] rounded-lg px-2.5 py-1.5 text-xs font-bold text-white outline-none">
              <option value="all" ${filterState.color==="all"?"selected":""}>Cả 2 màu</option>
              <option value="white" ${filterState.color==="white"?"selected":""}>Cầm Trắng</option>
              <option value="black" ${filterState.color==="black"?"selected":""}>Cầm Đen</option>
            </select>
            <select id="lcFRated" class="bg-[#1c2630] border border-[#283542] rounded-lg px-2.5 py-1.5 text-xs font-bold text-white outline-none">
              <option value="all" ${filterState.rated==="all"?"selected":""}>Tất cả chế độ</option>
              <option value="true" ${filterState.rated==="true"?"selected":""}>Tính Elo (Rated)</option>
              <option value="false" ${filterState.rated==="false"?"selected":""}>Giao hữu (Casual)</option>
            </select>
            <select id="lcFMax" class="bg-[#1c2630] border border-[#283542] rounded-lg px-2.5 py-1.5 text-xs font-bold text-white outline-none">
              <option value="15" ${filterState.max===15?"selected":""}>15 ván</option>
              <option value="30" ${filterState.max===30?"selected":""}>30 ván</option>
              <option value="50" ${filterState.max===50?"selected":""}>50 ván</option>
            </select>
            <button id="lcBtnApply" class="btn btn-sm btn-teal px-3">🔍 Lọc &amp; Tải</button>
          </div>

          ${curGames.length ? `<div class="rounded-lg bg-[#1c2630] border border-[#283542] px-3 py-2 text-xs space-y-1">
            <div class="flex flex-wrap gap-3 font-bold">
              <span class="text-white">Trong ${curGames.length} ván đang xem:</span>
              <span class="text-[#86efac]">Thắng ${bw}</span>
              <span class="text-[#cbd5e1]">Hòa ${bd}</span>
              <span class="text-[#fca5a5]">Thua ${bl}</span>
              <span class="${netDiff >= 0 ? 'text-[#5eead4]' : 'text-[#fca5a5]'}">Biến động Elo: ${netDiff > 0 ? '+' : ''}${netDiff}</span>
            </div>
            ${topOps ? `<div class="text-[11px] text-[#96a7ba]">Khai cuộc phổ biến: ${esc(topOps)}</div>` : ""}
          </div>` : ""}

          <div class="space-y-2">
            ${curGames.length
              ? curGames.map(g => gameCardHtml(g, user.username, false)).join("")
              : `<div class="text-xs text-[#96a7ba] p-4 text-center">Không có ván đấu nào khớp bộ lọc hiện tại.</div>`}
          </div>
        </div>
      `;

      bodyEl.querySelectorAll("[data-lc-perf]").forEach(el => el.onclick = () => {
        const k = el.dataset.lcPerf;
        if (history.some(h => h.name.toLowerCase() === k.toLowerCase())) {
          selectedPerf = k;
          renderAll();
        }
      });
      bodyEl.querySelectorAll("[data-lc-hist]").forEach(el => el.onclick = () => {
        selectedPerf = el.dataset.lcHist;
        renderAll();
      });
      const bOld = bodyEl.querySelector("#lcBtnOldestAll");
      if (bOld) bOld.onclick = () => { filterState.sort = "asc"; reloadGames(); };
      const bApp = bodyEl.querySelector("#lcBtnApply");
      if (bApp) bApp.onclick = () => {
        filterState = {
          sort: bodyEl.querySelector("#lcFSort").value,
          perf: bodyEl.querySelector("#lcFPerf").value,
          color: bodyEl.querySelector("#lcFColor").value,
          rated: bodyEl.querySelector("#lcFRated").value,
          max: parseInt(bodyEl.querySelector("#lcFMax").value, 10) || 15
        };
        reloadGames();
      };

      const findGame = key => key === "FIRST" ? firstGame : curGames.find(x => x.id === key);
      bodyEl.querySelectorAll("[data-lc-analyze]").forEach(b => b.onclick = () => {
        const g = findGame(b.dataset.lcAnalyze);
        if (!g) return;
        const side = g.whiteName.toLowerCase() === user.username.toLowerCase() ? "w" : "b";
        onAnalyzeGame(g.pgn, side, `${g.whiteName} vs ${g.blackName}`);
      });
      bodyEl.querySelectorAll("[data-lc-pgn]").forEach(b => b.onclick = () => {
        const g = findGame(b.dataset.lcPgn);
        if (!g) return;
        const side = g.whiteName.toLowerCase() === user.username.toLowerCase() ? "w" : "b";
        onLoadPgn(g.pgn, side);
      });
    }

    async function runSearch(raw) {
      const q = cleanUsername(raw);
      if (!q) { setStatus("err", "Vui lòng nhập tên tài khoản Lichess trước khi tìm."); return; }
      btnSearch.disabled = true;
      setStatus("ok", `Đang tải hồ sơ, biểu đồ Elo & phân tích lối chơi 60 ván gần nhất của "${q}"...`);
      try {
        const bundle = await fetchBundle(q);
        const games = await fetchGames(bundle.user.username, {
          perf: filterState.perf, color: filterState.color, rated: filterState.rated,
          oldest: filterState.sort === "asc", max: filterState.max, includePgn: true
        });
        curBundle = bundle;
        curGames = games;
        selectedPerf = null;
        inp.value = bundle.user.username;
        saveRecent(bundle.user.username);
        btnRefresh.classList.remove("hidden");
        renderChips();
        setStatus("", "");
        renderAll();
      } catch (e) {
        setStatus("err", e.message || "Không tải được dữ liệu Lichess.");
      } finally {
        btnSearch.disabled = false;
      }
    }

    async function reloadGames() {
      if (!curBundle) return;
      setStatus("ok", `Đang tải ${filterState.max} ván đấu của ${curBundle.user.username}...`);
      try {
        curGames = await fetchGames(curBundle.user.username, {
          perf: filterState.perf, color: filterState.color, rated: filterState.rated,
          oldest: filterState.sort === "asc", max: filterState.max, includePgn: true
        });
        setStatus("", "");
        renderAll();
      } catch (e) {
        setStatus("err", e.message || "Lỗi tải danh sách ván đấu.");
      }
    }

    btnSearch.onclick = () => runSearch(inp.value);
    btnRefresh.onclick = () => curBundle && runSearch(curBundle.user.username);
    inp.addEventListener("keydown", e => { if (e.key === "Enter") runSearch(inp.value); });

    renderChips();
    renderGuide();
  }

  return { mount };
})();
