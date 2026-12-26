import "@fontsource/outfit/500.css";
import "@fontsource/outfit/700.css";
import "@fontsource/outfit/800.css";
import "./style.css";
import { RULES, EVIDENCE, evaluate, placeRange, ruleById, type Ev, type Place, type Verdict } from "./engine";
import { LANGS, t, type Lang } from "./i18n";
import { fetchAmbient } from "./weather";
import { createScene } from "./scene";

const PLACES: Place[] = ["fridge", "room", "car_sun", "car_shade", "cooler", "claypot", "custom"];
const STATE_LABEL: Record<string, string> = { unopened: "unopened", in_use: "in use", any: "" };

interface Row { id: string; place: Place; hours: number; typedMin?: number; typedMax?: number; frozen: boolean }

const saved = (() => { try { return localStorage.getItem("cc-lang"); } catch { return null; } })();
const nav = (navigator.language || "en").slice(0, 2);
const initial = (LANGS.find((l) => l.code === saved)?.code ?? LANGS.find((l) => l.code === nav)?.code ?? "en") as Lang;

const S = {
  lang: initial,
  ruleId: "mounjaro_single_dose",
  prior: 0,
  ambMin: 28,
  ambMax: 32,
  weatherNote: "",
  city: "",
  rows: [{ id: "r1", place: "room" as Place, hours: 18, frozen: false }] as Row[],
};
let uid = 2;

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const root = $("#app");

const scene = createScene($("#scene") as HTMLCanvasElement);
if (!scene) document.body.classList.add("no-webgl");

function toEvents(): Ev[] {
  return S.rows.map((r) => {
    const typed = r.typedMin !== undefined && r.typedMax !== undefined && !Number.isNaN(r.typedMin);
    const [a, b] = typed ? [r.typedMin!, r.typedMax!] : placeRange(r.place, S.ambMin, S.ambMax);
    return { id: r.id, place: r.place, hours: r.hours, tMin: Math.min(a, b), tMax: Math.max(a, b), frozen: r.frozen, estimated: !typed && r.place !== "fridge" };
  });
}

function ruleLabel(id: string): string {
  const r = ruleById(id);
  const st = STATE_LABEL[r.state] ?? r.state;
  return st ? `${r.drug} · ${st}` : r.drug;
}

function shell() {
  const dir = S.lang === "ar" ? "rtl" : "ltr";
  document.documentElement.lang = S.lang;
  document.documentElement.dir = dir;
  root.innerHTML = `
  <header class="top">
    <div class="brand"><span class="dot"></span>ColdClock</div>
    <select id="lang" aria-label="Language">${LANGS.map((l) => `<option value="${l.code}" ${l.code === S.lang ? "selected" : ""}>${l.label}</option>`).join("")}</select>
  </header>
  <main class="card" aria-live="polite">
    <section id="result" class="result"></section>
    <p class="tag">${t(S.lang, "tagline")}</p>
    <label class="lbl" for="med">${t(S.lang, "medicine")}</label>
    <select id="med">${RULES.map((r) => `<option value="${r.id}" ${r.id === S.ruleId ? "selected" : ""}>${ruleLabel(r.id)}</option>`).join("")}</select>

    <div class="amb">
      <label class="lbl" for="amin">${t(S.lang, "ambient")}</label>
      <div class="row2">
        <input id="amin" type="number" inputmode="decimal" value="${S.ambMin}" aria-label="min °C"><span>–</span>
        <input id="amax" type="number" inputmode="decimal" value="${S.ambMax}" aria-label="max °C"><span>°C</span>
      </div>
      <div class="row2">
        <input id="city" type="text" placeholder="${t(S.lang, "cityPh")}" value="${S.city}">
        <button id="wx" type="button" class="ghost">${t(S.lang, "weatherBtn")}</button>
      </div>
      <p id="wxnote" class="note">${S.weatherNote}</p>
    </div>

    <label class="lbl">${t(S.lang, "where")}</label>
    <div id="rows"></div>
    <button id="add" type="button" class="ghost wide">${t(S.lang, "addEvent")}</button>

    <label class="lbl" for="prior">${t(S.lang, "prior")}</label>
    <input id="prior" type="number" min="0" step="0.5" inputmode="decimal" value="${S.prior}">

    <details id="ev"><summary>${t(S.lang, "evidenceTitle")}</summary><div id="evbody"></div></details>
    <p class="disc">${t(S.lang, "disclaimer")}</p>
  </main>`;

  $("#lang").addEventListener("change", (e) => {
    S.lang = (e.target as HTMLSelectElement).value as Lang;
    try { localStorage.setItem("cc-lang", S.lang); } catch { /* ignore */ }
    shell(); renderRows(); update();
  });
  $("#med").addEventListener("change", (e) => { S.ruleId = (e.target as HTMLSelectElement).value; update(); });
  $("#amin").addEventListener("input", (e) => { S.ambMin = num((e.target as HTMLInputElement).value, S.ambMin); update(); });
  $("#amax").addEventListener("input", (e) => { S.ambMax = num((e.target as HTMLInputElement).value, S.ambMax); update(); });
  $("#city").addEventListener("input", (e) => { S.city = (e.target as HTMLInputElement).value; });
  $("#prior").addEventListener("input", (e) => { S.prior = Math.max(0, num((e.target as HTMLInputElement).value, 0)); update(); });
  $("#add").addEventListener("click", () => {
    S.rows.push({ id: "r" + uid++, place: "room", hours: 6, frozen: false });
    renderRows(); update();
  });
  $("#wx").addEventListener("click", async () => {
    const note = $("#wxnote");
    if (!S.city.trim()) { note.textContent = t(S.lang, "cityPh"); return; }
    const hours = Math.max(1, ...S.rows.map((r) => r.hours));
    note.textContent = "…";
    try {
      const a = await fetchAmbient(S.city.trim(), hours, "past");
      S.ambMin = a.min; S.ambMax = a.max;
      S.weatherNote = t(S.lang, "weatherOk", { city: a.city, min: a.min, max: a.max });
      ($("#amin") as HTMLInputElement).value = String(a.min);
      ($("#amax") as HTMLInputElement).value = String(a.max);
      note.textContent = S.weatherNote;
      update();
    } catch {
      S.weatherNote = t(S.lang, "weatherFail");
      note.textContent = S.weatherNote;
    }
  });
  $("#evbody").innerHTML = EVIDENCE.map((e) => `<p><b>${e.drug}:</b> ${e.note} <a href="${e.source}" target="_blank" rel="noopener">${t(S.lang, "source")}</a></p>`).join("");
}

function num(v: string, fallback: number): number {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

function renderRows() {
  const box = $("#rows");
  box.innerHTML = S.rows.map((r) => `
    <div class="evrow" data-id="${r.id}">
      <div class="chips" role="radiogroup">${PLACES.map((p) => `<button type="button" role="radio" aria-checked="${r.place === p}" class="chip ${r.place === p ? "on" : ""}" data-p="${p}">${t(S.lang, p)}</button>`).join("")}</div>
      <div class="row2">
        <input class="hrs" type="number" min="0" step="0.5" inputmode="decimal" value="${r.hours}" aria-label="${t(S.lang, "hours")}"><span>${t(S.lang, "hours")}</span>
        ${r.place === "custom" ? `<input class="tmin" type="number" inputmode="decimal" placeholder="min °C" value="${r.typedMin ?? ""}"><input class="tmax" type="number" inputmode="decimal" placeholder="max °C" value="${r.typedMax ?? ""}">` : ""}
        ${S.rows.length > 1 ? `<button type="button" class="x" aria-label="${t(S.lang, "remove")}">×</button>` : ""}
      </div>
    </div>`).join("");
  box.querySelectorAll<HTMLElement>(".evrow").forEach((el) => {
    const row = S.rows.find((r) => r.id === el.dataset.id)!;
    el.querySelectorAll<HTMLElement>(".chip").forEach((c) => c.addEventListener("click", () => {
      row.place = c.dataset.p as Place; renderRows(); update();
    }));
    el.querySelector(".hrs")!.addEventListener("input", (e) => { row.hours = Math.max(0, num((e.target as HTMLInputElement).value, 0)); update(); });
    el.querySelector(".tmin")?.addEventListener("input", (e) => { row.typedMin = num((e.target as HTMLInputElement).value, NaN); update(); });
    el.querySelector(".tmax")?.addEventListener("input", (e) => { row.typedMax = num((e.target as HTMLInputElement).value, NaN); update(); });
    el.querySelector(".x")?.addEventListener("click", () => { S.rows = S.rows.filter((r) => r.id !== row.id); renderRows(); update(); });
  });
}

const svg = (d: string) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON: Record<Verdict, string> = {
  idle: svg('<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>'),
  safe: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  caution: svg('<path d="M12 5v9"/><path d="M12 19h.01"/>'),
  ask: svg('<path d="M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4"/><path d="M12 19h.01"/>'),
  discard: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
};

function update() {
  const events = toEvents();
  const res = evaluate(S.ruleId, S.prior, events);
  document.body.dataset.verdict = res.verdict;
  const rule = res.rule;
  const left = res.limitDays !== null ? Math.max(0, res.limitDays - res.roomDaysUsed) : null;
  const sub = res.verdict === "idle"
    ? t(S.lang, "idleSub")
    : left !== null && res.verdict !== "discard" && res.verdict !== "ask"
      ? t(S.lang, "daysLeft", { n: (Math.round(left * 10) / 10).toString() })
      : "";
  const estimated = events.some((e) => e.estimated && e.hours > 0);
  const pct = res.limitDays !== null && res.verdict !== "ask" ? Math.max(0, Math.min(100, (res.roomDaysUsed / res.limitDays) * 100)) : null;
  $("#result").innerHTML = `
    <div class="verdict v-${res.verdict}"><span class="ic" aria-hidden="true">${ICON[res.verdict]}</span><div><div class="vt">${t(S.lang, res.verdict)}</div>${sub ? `<div class="vs">${sub}</div>` : ""}</div></div>
    ${pct !== null ? `<div class="bar" role="img" aria-label="${Math.round(pct)}%"><i style="width:${pct}%"></i></div>` : ""}
    <ul class="why">${res.reasons.map((r) => `<li class="l-${r.level}">${t(S.lang, "r_" + r.code, r.params)}</li>`).join("")}</ul>
    <div class="meta">
      <span class="pill ${res.unverified ? "warn" : "ok"}">${res.unverified ? t(S.lang, "unverified") : t(S.lang, "verified")}</span>
      ${estimated ? `<span class="pill est">${t(S.lang, "estimate")}</span>` : ""}
      <a href="${rule.source}" target="_blank" rel="noopener">${t(S.lang, "source")}${rule.label_rev ? " · " + t(S.lang, "rev", { rev: rule.label_rev }) : ""}</a>
    </div>`;
  const heat = Math.max(0, Math.min(1, (Math.max(...events.filter((e) => e.hours > 0).map((e) => e.tMax), 15) - 20) / 30));
  scene?.set({ verdict: res.verdict, fraction: res.fractionLeft, heat });
}

shell();
renderRows();
update();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js").catch(() => { /* offline cache is optional */ });
}
