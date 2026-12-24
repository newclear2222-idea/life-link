// 무전 약속: 모든 내용은 이 기기(localStorage)에만 저장합니다.
(() => {
  const KEY = "lifelink-plan-v1";
  const $ = (s) => document.querySelector(s);
  const form = $("#plan-form");
  const EXAMPLE = { group: "", channel: 5, backup: 8, first: 9, last: 21, every: 3, minutes: 5, place: "", people: "" };
  const pad = (n) => String(n).padStart(2, "0");
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* 저장소를 못 쓰는 브라우저 */ }
  let plan = { ...EXAMPLE, ...(saved || {}) };

  for (const name of ["first", "last"])
    for (let h = 0; h < 24; h++) form.elements[name].add(new Option(`${pad(h)}:00`, h));

  const fill = () => { for (const k in EXAMPLE) form.elements[k].value = plan[k] ?? ""; };
  const read = () => {
    const p = {};
    for (const k in EXAMPLE) p[k] = typeof EXAMPLE[k] === "number"
      ? (form.elements[k].value === "" ? "" : Number(form.elements[k].value))
      : form.elements[k].value.trim();
    return p;
  };
  const hours = (p) => { const out = []; for (let h = p.first; h <= p.last; h += p.every) out.push(h); return out; };

  // 다음 약속(또는 지금 진행 중인 약속)까지 남은 시간
  const next = (p, now) => {
    const sec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    const list = hours(p);
    for (const h of list) {
      const start = h * 3600;
      if (sec >= start && sec < start + p.minutes * 60) return { open: true, hour: h, left: start + p.minutes * 60 - sec };
      if (sec < start) return { open: false, hour: h, left: start - sec };
    }
    return { open: false, hour: list[0], left: 86400 - sec + list[0] * 3600 };
  };
  const span = (s) => {
    if (s < 60) return "1분 안";
    const m = Math.ceil(s / 60), h = Math.floor(m / 60);
    return [h && `${h}시간`, m % 60 && `${m % 60}분`].filter(Boolean).join(" ");
  };

  const NS = "http://www.w3.org/2000/svg";
  const add = (svg, tag, attrs, text) => {
    const el = document.createElementNS(NS, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    if (text != null) el.textContent = text;
    svg.append(el);
  };
  const point = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [200 + r * Math.cos(a), 200 + r * Math.sin(a)]; };

  function drawDial() {
    const svg = $("#dial"), now = new Date(), n = next(plan, now), on = new Set(hours(plan));
    svg.replaceChildren();
    add(svg, "circle", { cx: 200, cy: 200, r: 194, fill: "#17332c" });
    add(svg, "circle", { cx: 200, cy: 200, r: 126, fill: n.open ? "#f4c62f" : "#f7faf6" });
    for (let h = 0; h < 24; h++) {
      const deg = h * 15, active = on.has(h), [x1, y1] = point(deg, active ? 132 : 180), [x2, y2] = point(deg, 188);
      if (active) {
        add(svg, "line", { x1, y1, x2, y2, stroke: "#f4c62f", "stroke-width": 25 });
        const [x, y] = point(deg, 160);
        add(svg, "text", { x, y, "font-size": 20, "text-anchor": "middle", "dominant-baseline": "central" }, h);
      } else add(svg, "line", { x1, y1, x2, y2, stroke: "#a3b7ac", "stroke-width": 2 });
    }
    const deg = (now.getHours() * 60 + now.getMinutes()) / 4, [ax, ay] = point(deg, 108), [bx, by] = point(deg, 190);
    add(svg, "line", { x1: ax, y1: ay, x2: bx, y2: by, stroke: "#17332c", "stroke-width": 9, "stroke-linecap": "round" });
    add(svg, "line", { x1: ax, y1: ay, x2: bx, y2: by, stroke: "#ef6a4c", "stroke-width": 5, "stroke-linecap": "round" });
    const mid = { x: 200, "text-anchor": "middle" };
    add(svg, "text", { ...mid, y: 145, "font-size": 21 }, n.open ? "지금 켜세요" : "다음 무전");
    add(svg, "text", { ...mid, y: 207, "font-size": 58 }, `${pad(n.hour)}:00`);
    add(svg, "text", { ...mid, y: 242, "font-size": 21 }, n.open ? `${span(n.left)} 남음` : `${span(n.left)} 뒤`);
    add(svg, "text", { ...mid, y: 277, "font-size": 21 }, `채널 ${plan.channel}`);
    $("#dial-caption").textContent = (saved ? `${plan.group || "우리"}의 하루 무전 시각` : "예시 시간표입니다. 약속을 저장하면 내 시간표로 바뀝니다.")
      + (saved ? `: ${hours(plan).map((h) => `${h}시`).join(", ")}` : "");
  }

  const rows = (p) => [
    ["켜는 시각", hours(p).map((h) => `${pad(h)}:00`).join(", ")],
    ["켜 두기", `${p.minutes}분씩, 듣고 나서 말하기`],
    ["만날 곳", p.place || "아직 정하지 않음"],
    ["부를 이름", p.people || "아직 정하지 않음"],
  ];
  function drawCard(p) {
    const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
    const ch = el("div", null, "channel"), dl = el("dl");
    ch.append(el("span", "채널"), el("b", p.channel || "?"));
    if (p.backup) ch.append(el("span", `예비 채널 ${p.backup}`));
    for (const [k, v] of rows(p)) dl.append(el("dt", k), el("dd", v));
    $("#card").replaceChildren(el("h3", `${p.group || "우리"} 무전 약속`), ch, dl);
  }

  const problem = (p) => {
    if (!Number.isInteger(p.channel) || p.channel < 1 || p.channel > 99) return "채널을 1에서 99 사이 숫자로 적어 주세요.";
    if (p.last < p.first) return "마지막 시각을 첫 시각보다 늦게 골라 주세요.";
    if (p.backup && p.backup === p.channel) return "예비 채널은 채널과 다른 번호로 정해 주세요.";
    return "";
  };
  const status = (t) => { $("#plan-status").textContent = t; };

  form.addEventListener("input", () => {
    const p = read(), bad = problem(p);
    $("#plan-error").textContent = bad;
    status("");
    if (!bad) drawCard(p);
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const p = read(), bad = problem(p);
    $("#plan-error").textContent = bad;
    if (bad) return;
    try { localStorage.setItem(KEY, JSON.stringify(p)); }
    catch { status("이 브라우저에는 저장할 수 없습니다. 카드를 인쇄해 주세요."); return; }
    saved = plan = p;
    drawCard(p); drawDial();
    status("이 기기에 저장했습니다. 이제 카드를 인쇄해 나눠 가지세요.");
  });
  $("#print").addEventListener("click", () => {
    const bad = problem(read());
    if (bad) { $("#plan-error").textContent = bad; return; }
    window.print();
  });
  $("#copy").addEventListener("click", async () => {
    const p = read(), bad = problem(p);
    if (bad) { $("#plan-error").textContent = bad; return; }
    const text = [`${p.group || "우리"} 무전 약속`, `채널: ${p.channel}${p.backup ? ` (예비 ${p.backup})` : ""}`, ...rows(p).map(([k, v]) => `${k}: ${v}`)].join("\n");
    try { await navigator.clipboard.writeText(text); status("복사했습니다. 가족에게 보내 주세요."); }
    catch { status("복사가 막혀 있습니다. 카드를 길게 눌러 직접 복사해 주세요."); }
  });
  $("#clear").addEventListener("click", () => {
    try { localStorage.removeItem(KEY); } catch { /* 없음 */ }
    saved = null; plan = { ...EXAMPLE };
    fill(); drawCard(plan); drawDial(); $("#plan-error").textContent = "";
    status("이 기기에서 지웠습니다.");
  });

  fill(); drawCard(plan); drawDial();
  setInterval(drawDial, 10000);

  // 오프라인 저장 상태
  const off = $("#offline-state");
  let ready = false;
  const show = () => {
    off.textContent = !navigator.onLine
      ? "지금은 인터넷이 끊긴 상태입니다. 저장된 화면을 보고 있습니다."
      : ready ? "이 기기에 저장됐습니다. 인터넷이 끊겨도 열립니다."
      : "이 브라우저에서는 오프라인 저장이 안 됩니다. 카드를 인쇄해 두세요.";
  };
  addEventListener("online", show); addEventListener("offline", show);
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(show);
    navigator.serviceWorker.ready.then(() => { ready = true; show(); });
    navigator.storage?.persist?.();
  } else show();
})();
