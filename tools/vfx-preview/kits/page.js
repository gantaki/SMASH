// The page: champion tabs, ability tabs, the card, the overview table. Kits register themselves through K.kit.
(() => {
const $ = (id) => document.getElementById(id);
const HOW = { code: ["code", "код"], hybrid: ["hyb", "гибрид"], spine: ["spine", "Spine"] };
const champs = K.order.filter((id) => K.kits[id] && Object.keys(K.kits[id].takes).length);
let champ = champs[0];
const api = K.run({ canvas: $("c"), stage: $("stage"), onStart, onFrame });
const ui = api.ui;
// What a kit's own section (a ballot) may do with the page: play a take.
K.page = { start: (v) => { api.start(v); document.getElementById("stage").scrollIntoView({ behavior: "smooth", block: "nearest" }); } };

function tagHtml(how) { const h = HOW[how] ?? HOW.code; return `<span class="tag ${h[0]}">${h[1]}</span>`; }

function buildChamps() {
  $("champ").innerHTML = champs.map((id) => `<button data-v="${id}"><i style="background:${K.kits[id].pal.main}"></i>${K.kits[id].name}</button>`).join("");
}
function buildSkills() {
  const k = K.kits[champ];
  $("skill").innerHTML = Object.entries(k.takes).map(([tid, t]) => `<button data-v="${champ}.${tid}">${t.short ?? t.name}<small>${t.slot ?? ""}</small></button>`).join("");
}
function sync() {
  $("champ").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === champ)));
  $("skill").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === ui.skill)));
  $("cam").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === ui.cam)));
  $("speed").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.v) === ui.speed)));
}
function onStart(kid, tid, t, k) {
  if (kid !== champ) { champ = kid; buildSkills(); }
  const root = document.documentElement.style;
  root.setProperty("--acc", k.pal.main); root.setProperty("--acc-ink", k.pal.dark);
  $("hname").textContent = k.name;
  $("ckey").textContent = t.key ?? ""; $("cname").innerHTML = t.name + " " + tagHtml(t.how);
  $("cnew").textContent = t.neu ?? ""; $("cnow").textContent = t.now ?? ""; $("ctime").textContent = t.time ?? "";
  $("chow").textContent = t.parts ?? ""; $("ccost").textContent = t.cost ?? "";
  $("cpal").innerHTML = ["hot", "main", "deep", "dark"].map((n) => `<i title="${n} ${k.pal[n]}" style="background:${k.pal[n]}"></i>`).join("");
  $("knote").textContent = k.note ?? "";
  sync();
}
const phaseEl = $("phase"), progEl = $("prog");
function onFrame(t, cur) { if (!cur) return; phaseEl.textContent = `${cur.name} · ${t.toFixed(1).replace(".", ",")} с`; progEl.style.width = (t / cur.loop) * 100 + "%"; }

$("champ").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; champ = b.dataset.v; buildSkills(); api.start(`${champ}.${Object.keys(K.kits[champ].takes)[0]}`); });
$("skill").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; api.start(b.dataset.v); });
$("cam").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; ui.cam = b.dataset.v; sync(); });
$("speed").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; ui.speed = Number(b.dataset.v); sync(); });

// The overview: every take of every champion.
const rows = [];
for (const id of champs) {
  const k = K.kits[id];
  rows.push(`<tr class="champrow"><td colspan="4" style="color:${k.pal.main}">${k.name}</td></tr>`);
  for (const [tid, t] of Object.entries(k.takes)) rows.push(`<tr><td><button data-v="${id}.${tid}">${t.name}</button></td><td>${t.key ?? ""}</td><td>${tagHtml(t.how)}</td><td>${t.summary ?? ""}</td></tr>`);
}
$("overview").querySelector("tbody").innerHTML = rows.join("");
$("overview").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; api.start(b.dataset.v); $("stage").scrollIntoView({ behavior: "smooth", block: "center" }); });

buildChamps(); buildSkills();
const fromHash = location.hash.slice(1);
api.start(fromHash && K.kits[fromHash.split(".")[0]]?.takes[fromHash.split(".")[1]] ? fromHash : `${champ}.${Object.keys(K.kits[champ].takes)[0]}`);
})();
