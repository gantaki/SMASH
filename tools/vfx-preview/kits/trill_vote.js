// Trill's ballot: one row per button, the takes to choose from and a comment, saved per viewer to the published
// artifact's db (votes/<viewer id>), where Claude reads them. Opened locally, with no artifact runtime, it still draws
// and plays the takes but says that nothing is saved.
(() => {
if (!K.kits.trill || !K.page) return;
const T = "trill.";
const BALLOT = [
  { id: "aria", btn: "ПКМ", name: "Aria", opts: [["A", "ariaA", "A «Аккорд»"], ["B", "ariaB", "B «Хор»"]] },
  { id: "flutter", btn: "Пробел", name: "Flutter", opts: [["A", "flutterA", "A «Крылья»"], ["B", "flutterB", "B «Трель»"]] },
  { id: "sforzando", btn: "Shift+Пробел", name: "Sforzando", opts: [["A", "flutterA", "A · кольцо шевронов"], ["B", "flutterB", "B · волна стана"]] },
  { id: "allegro", btn: "Q", name: "Allegro", opts: [["A", "allegroA", "A «Пассаж»"], ["B", "allegroB", "B «Глиссандо»"]] },
  { id: "tacet", btn: "E", name: "Tacet", opts: [["A", "tacetA", "A «Пауза»"], ["B", "tacetB", "B «Фермата»"]] },
  { id: "fork", btn: "R", name: "Fork", opts: [["A", "forkA", "A «Гул»"], ["B", "forkB", "B «Карусель»"]] },
  { id: "ult", btn: "X", name: "Ritardando", opts: [["A", "ultA", "A «Волна»"], ["B", "ultB", "B «Поток нот»"], ["C", "ultC", "C «Такты»"]] },
];
const NONE = ["none", null, "Ни один"];

const css = document.createElement("style");
css.textContent = `
.vote{display:grid;gap:10px;margin-top:12px}
.vrow{display:grid;grid-template-columns:minmax(130px,170px) minmax(0,440px) minmax(0,1fr);gap:10px 14px;align-items:center;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 14px}
.vrow .seg{justify-self:start}
.vrow b{font:400 17px "Russo One",sans-serif;display:block}
.vrow .lbl{display:block}
.vrow input{width:100%;font:15px Rubik,sans-serif;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:9px 11px;min-height:40px}
.vrow input:focus-visible,.vgen textarea:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
.vgen textarea{width:100%;min-height:84px;font:15px/1.45 Rubik,sans-serif;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:11px 14px;resize:vertical;margin-top:10px}
.vstat{font-size:14px;color:var(--dim);margin-top:10px;min-height:1.5em}
@media(max-width:760px){.vrow{grid-template-columns:1fr}}`;
document.head.appendChild(css);

const band = document.createElement("div");
band.className = "band"; band.style.paddingTop = "0";
band.innerHTML = `<div class="wrap"><h2>Твой выбор</h2>
  <p class="lead">По одному варианту на кнопку; вариант проигрывается, когда его выбираешь. В поле рядом можно написать, что взять из другого или что поправить. Сохраняется само, в данные этой страницы: их видят владелец страницы и Claude, который по ним продолжит работу.</p>
  <div class="vote" id="vote"></div>
  <div class="vgen"><textarea id="vgen" placeholder="Общее: что поменять во всём ките, что понравилось, что нет"></textarea></div>
  <div class="vstat" id="vstat" role="status"></div></div>`;
document.getElementById("overview").closest(".band").before(band);

const state = { picks: {}, notes: {}, general: "" };
const box = band.querySelector("#vote"), gen = band.querySelector("#vgen"), stat = band.querySelector("#vstat");
const say = (s) => { stat.textContent = s; };

for (const r of BALLOT) {
  const row = document.createElement("div"); row.className = "vrow";
  const head = document.createElement("div");
  const b = document.createElement("b"); b.textContent = r.name;
  const l = document.createElement("span"); l.className = "lbl"; l.textContent = r.btn;
  head.append(b, l);
  const seg = document.createElement("div"); seg.className = "seg"; seg.setAttribute("role", "group"); seg.setAttribute("aria-label", r.name);
  for (const [v, take, label] of [...r.opts, NONE]) {
    const o = document.createElement("button"); o.type = "button"; o.dataset.v = v; o.textContent = label; o.setAttribute("aria-pressed", "false");
    o.addEventListener("click", () => {
      state.picks[r.id] = state.picks[r.id] === v ? null : v; paint(); save();
      if (take) K.page.start(T + take);
    });
    seg.appendChild(o);
  }
  const note = document.createElement("input"); note.type = "text"; note.placeholder = "Комментарий (необязательно)"; note.dataset.id = r.id;
  note.setAttribute("aria-label", `${r.name}: комментарий`);
  note.addEventListener("input", () => { state.notes[r.id] = note.value; later(); });
  note.addEventListener("change", () => save());
  row.append(head, seg, note); box.appendChild(row);
}
gen.addEventListener("input", () => { state.general = gen.value; later(); });
gen.addEventListener("change", () => save());

function paint() {
  for (const seg of box.querySelectorAll(".seg")) {
    const id = BALLOT[[...box.children].indexOf(seg.parentElement)].id;
    for (const o of seg.children) o.setAttribute("aria-pressed", String(state.picks[id] === o.dataset.v));
  }
  for (const n of box.querySelectorAll("input")) if (document.activeElement !== n) n.value = state.notes[n.dataset.id] ?? "";
  if (document.activeElement !== gen) gen.value = state.general ?? "";
}

// Saving: one write at a time, only on a change; typing is gathered into one write per pause.
let ref = null, ready = false, busy = false, dirty = false, timer = 0, last = "";
function later() { clearTimeout(timer); timer = setTimeout(save, 900); }
async function save() {
  clearTimeout(timer);
  if (!ready) { dirty = true; return; }
  const body = JSON.stringify(state);
  if (body === last) return;
  if (busy) { dirty = true; return; }
  busy = true; dirty = false; say("Сохраняю…");
  try { await ref.set({ ...JSON.parse(body), at: new Date().toISOString() }); last = body; say("Сохранено."); }
  catch (e) {
    if (e?.code === "invalid_argument") { ready = false; say("Нет прав сохранять на этой странице: выбор виден только тебе, пока она открыта."); }
    else say(`Не сохранилось (${e?.code ?? "ошибка"}). Попробую снова при следующем изменении.`);
  }
  busy = false; if (dirty && ready) save();
}

paint();
if (!window.claude?.use) { say("Здесь не сохраняется: выбор пишется только на опубликованной странице."); return; }
say("Подключаюсь к данным страницы…");
(async () => {
  const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
  const uid = db && user ? await user.id() : null;
  if (!uid) { say("Сохранение недоступно в этом просмотре (нужно войти в аккаунт)."); return; }
  ref = db.doc("votes/" + uid);
  const slow = setTimeout(() => say("Данные страницы пока не отвечают: выбор сохранится, когда они ответят."), 10000);
  try {
    const snap = await ref.get(); clearTimeout(slow);
    if (snap.exists) {
      const d = snap.data();
      Object.assign(state.picks, d.picks ?? {}); Object.assign(state.notes, d.notes ?? {});
      if (typeof d.general === "string" && !state.general) state.general = d.general;
      last = JSON.stringify({ picks: d.picks ?? {}, notes: d.notes ?? {}, general: d.general ?? "" });
      paint(); say("Твой прошлый выбор загружен; можно менять.");
    } else say("Выбери варианты: сохраняется само.");
    ready = true; if (dirty) save();
  } catch (e) { clearTimeout(slow); say(`Не удалось загрузить данные (${e?.code ?? "ошибка"}).`); }
})();
})();
