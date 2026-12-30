/* Chess Coach Lab Web v1.6.0 — Lichess Public API Profile, Interactive Elo Graph, First Game & Match History */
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

  function fmtDate(ms) {
    if (!ms) return "—";
    const d = new Date(ms);
    return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
  }

  function fmtDateTime(ms) {
    if (!ms) return "—";
    const d = new Date(ms);
    return `${fmtDate(ms)} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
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
      blackName: bName, blackTitle: pb.user?.title || "", blackRating: pb.rating || 0, blackDiff: pb.ratingDiff ?? null,
      eco: raw.opening?.eco || "",
      openingName: raw.opening?.name || "",
      moves,
      pgn: raw.pgn || moves,
      plyCount: moves ? moves.trim().split(/\s+/).length : 0,
      timeControl: fmtTimeControl(raw)
    };
  }

  async function fetchGames(username, { perf="standard", color="all", rated="all", oldest=false, max=15 } = {}) {
    const enc = encodeURIComponent(username);
    let url = `${BASE}/api/games/user/${enc}?max=${max}&pgnInJson=true&opening=true&clocks=false&evals=false&sort=${oldest ? "dateAsc" : "dateDesc"}`;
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

    const [stRes, rhRes, firstRes] = await Promise.allSettled([
      fetch(`${BASE}/api/users/status?ids=${enc}&withGameIds=true`).then(r => r.ok ? r.json() : []),
      fetch(`${BASE}/api/user/${enc}/rating-history`).then(r => r.ok ? r.json() : []),
      user.count?.all > 0 ? fetchGames(user.username, { perf: "standard", oldest: true, max: 1 }) : Promise.resolve([])
    ]);

    const status = stRes.status === "fulfilled" && Array.isArray(stRes.value) ? stRes.value[0] : null;
    const rawRh = rhRes.status === "fulfilled" && Array.isArray(rhRes.value) ? rhRes.value : [];
    const history = rawRh
      .filter(s => Array.isArray(s.points) && s.points.length)
      .map(s => {
        const pts = s.points.map(([y, m0, d, r]) => ({
          date: `${String(d).padStart(2,'0')}/${String(m0+1).padStart(2,'0')}/${y}`,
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
        const anyOldest = await fetchGames(user.username, { perf: "all", oldest: true, max: 1 });
        if (anyOldest.length) firstGame = anyOldest[0];
      } catch {}
    }

    return { user, status, history, firstGame };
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

    const coords = pts.map((p, i) => [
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
          <div class="font-extrabold text-[15px] text-white flex items-center gap-2">🌐 Tra cứu Hồ sơ &amp; Lịch sử Đấu Lichess</div>
          <span class="text-[11px] text-[#96a7ba]">Kết nối trực tiếp Lichess Public API · Không cần đăng nhập</span>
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
        <div class="text-sm font-extrabold text-white">Xem trọn bộ hồ sơ Lichess ngay trên trình duyệt</div>
        <div>• Nhập tên tài khoản Lichess của bạn hoặc bất kỳ kỳ thủ nào ở ô trên rồi bấm <strong>Tìm hồ sơ</strong>.</div>
        <div>• Xem ngay thông số Elo tất cả thể loại (Bullet, Blitz, Rapid, Classical, Puzzle), tỷ lệ Thắng/Hòa/Thua, thời gian chơi &amp; biểu đồ lịch sử Elo.</div>
        <div>• Tự động lấy <strong>Ván đấu đầu tiên trên Lichess</strong>, duyệt lịch sử đấu theo <em>Mới nhất</em> hoặc <em>Từ ván đầu tiên</em> và bấm <strong>Phân tích</strong> 1 chạm!</div>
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

      return `<div class="rounded-xl p-3 bg-[#1c2630] border border-[#283542] border-l-4 flex flex-wrap items-center justify-between gap-3" style="border-left-color:${col}">
        <div class="space-y-1 min-w-[260px] flex-1">
          <div class="flex flex-wrap items-center gap-2 text-[11px]">
            <span class="px-2 py-0.5 rounded-full font-black" style="background:${badgeBg};color:${badgeFg};border:1px solid ${col}66">${resVi} ${score}</span>
            <span class="font-bold text-[#5eead4]">${esc(modeTxt)}</span>
            <span class="text-[#96a7ba]">• ${g.rated ? "Tính Elo" : "Giao hữu"}</span>
            ${g.plyCount ? `<span class="text-[#96a7ba]">• ${Math.ceil(g.plyCount/2)} nước</span>` : ""}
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
      const { user, status, history, firstGame } = curBundle;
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

      // Perfs ordered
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

      // Batch stats for loaded games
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

        <!-- 4. FIRST GAME HIGHLIGHT -->
        ${firstGame ? `<div class="card p-4 border-l-4 border-l-[#f0c15c] space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-extrabold uppercase tracking-wider text-[#f0c15c]">👑 Ván đấu đầu tiên trên Lichess (${fmtDateTime(firstGame.createdAt)})</span>
            <button id="lcBtnOldestAll" class="btn btn-sm" style="background:#332812;border-color:#f0c15c;color:#f0c15c">🕘 Xem loạt ván đầu tiên</button>
          </div>
          ${gameCardHtml(firstGame, user.username, true)}
        </div>` : ""}

        <!-- 5. MATCH HISTORY + FILTERS -->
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

      // Wire events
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
      setStatus("ok", `Đang tải hồ sơ, biểu đồ Elo, ván đầu tiên & lịch sử đấu của "${q}" từ Lichess...`);
      try {
        const bundle = await fetchBundle(q);
        const games = await fetchGames(bundle.user.username, {
          perf: filterState.perf, color: filterState.color, rated: filterState.rated,
          oldest: filterState.sort === "asc", max: filterState.max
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
          oldest: filterState.sort === "asc", max: filterState.max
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
