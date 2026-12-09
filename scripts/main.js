/**
 * Ascandir - Groupoverview
 * Schlichte Gruppenanzeige für Foundry v14 / dnd5e 6.x
 */

const ID = "ascandir-groupoverview";
const DEFAULT_POS = { left: 110, top: 90, scale: 1 };
const L = (key) => game.i18n.localize(`APO.${key}`);
const F = (key, data) => game.i18n.format(`APO.${key}`, data);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];

const state = {
  el: null,
  unlocked: false,
  renderTimer: null
};

/* -------------------------------------------- */
/*  Daten                                       */
/* -------------------------------------------- */

function getMembers() {
  const ids = game.settings.get(ID, "members") ?? [];
  return ids.map(id => game.actors.get(id)).filter(Boolean);
}

function getPrimaryPartyMembers() {
  try {
    const party = game.settings.get("dnd5e", "primaryParty")?.actor ?? game.actors.party;
    const members = party?.system?.members ?? [];
    return Array.from(members).map(m => m?.actor ?? m).filter(a => a instanceof Actor);
  } catch ( err ) {
    return [];
  }
}

function getPortrait(actor) {
  const src = game.settings.get(ID, "portrait");
  if ( src === "token" ) return actor.prototypeToken?.texture?.src || actor.img;
  return actor.img || actor.prototypeToken?.texture?.src;
}

/** Das Actor-Objekt, das gerade auf der Szene steht (bei nicht verknüpften Token der Token-Actor). */
function liveActor(actor) {
  try {
    return actor.getActiveTokens(false, true)?.find(t => t.actor)?.actor ?? actor;
  } catch ( e ) {
    return actor;
  }
}

function getStatuses(actor) {
  const list = [];
  const seenStatus = new Set();
  const seenImg = new Set();
  const add = (img, name, ids = []) => {
    if ( !img ) return;
    if ( ids.length && ids.every(id => seenStatus.has(id)) ) return;
    const key = `${img}|${name}`;
    if ( seenImg.has(key) ) return;
    ids.forEach(id => seenStatus.add(id));
    seenImg.add(key);
    list.push({ img, name });
  };

  // 1) Aktive Effekte (vom Actor und von Items), die Zustände setzen oder temporär sind
  const effects = actor.appliedEffects ?? Array.from(actor.allApplicableEffects?.() ?? actor.effects ?? []);
  for ( const effect of effects ) {
    if ( !effect || effect.disabled || effect.isSuppressed ) continue;
    const statuses = Array.from(effect.statuses ?? []);
    if ( !statuses.length && !effect.isTemporary ) continue;
    add(effect.img ?? effect.icon, effect.name, statuses);
  }

  // 2) Zustände, die nur als Status am Actor hängen (Fallback)
  for ( const id of actor.statuses ?? [] ) {
    if ( seenStatus.has(id) ) continue;
    const cfg = CONFIG.statusEffects?.find(e => e.id === id);
    const cond = CONFIG.DND5E?.conditionTypes?.[id];
    const img = cfg?.img ?? cfg?.icon ?? cond?.img ?? cond?.icon;
    const name = game.i18n.localize(cfg?.name ?? cond?.name ?? cond?.label ?? id);
    add(img, name, [id]);
  }
  return list;
}

function getSlots(actor) {
  const spells = actor.system?.spells;
  if ( !spells ) return [];
  const out = [];
  for ( let lvl = 1; lvl <= 9; lvl++ ) {
    const s = spells[`spell${lvl}`];
    const max = Number(s?.max) || 0;
    if ( max <= 0 ) continue;
    out.push({ label: ROMAN[lvl], short: String(lvl), title: F("Slots", { level: lvl }), value: Number(s.value) || 0, max });
  }
  const pact = spells.pact;
  if ( (Number(pact?.max) || 0) > 0 ) {
    out.push({ label: `P${ROMAN[pact.level] ?? ""}`, short: "P", title: `${L("Pact")} (${pact.level})`, value: Number(pact.value) || 0, max: Number(pact.max) });
  }
  return out;
}

function getActiveCombatantActorId() {
  return game.combat?.started ? game.combat.combatant?.actor?.id : null;
}

/* -------------------------------------------- */
/*  Darstellung                                 */
/* -------------------------------------------- */

/** Geheime Todesrettungswürfe (Ascandir - DnD5e Automations): dann sieht nur der SL sie. */
function secretDeathSaves() {
  const mod = "ascandir-dnd5e-action-economy";
  if ( !game.modules.get(mod)?.active ) return false;
  try { return !!game.settings.get(mod, "hideDeathSaves"); } catch ( e ) { return false; }
}

function canSeeDeathSaves(actor) {
  if ( !game.settings.get(ID, "showDeathSaves") ) return false;
  if ( game.user.isGM ) return true;
  return actor.isOwner && !secretDeathSaves();
}

/** Zustände in einer festen Zeile: alle sichtbar, bei vielen rücken sie überlappend zusammen. */
const STATUS_ROW_WIDTH = 158;
const STATUS_ICON = 17;
function statusRow(list) {
  const n = list.length;
  if ( !n ) return "";
  const step = n > 1 ? Math.min(STATUS_ICON + 2, (STATUS_ROW_WIDTH - STATUS_ICON) / (n - 1)) : 0;
  const gap = Math.round((step - STATUS_ICON) * 10) / 10;
  return list.map((s, i) => {
    const style = i ? ` style="margin-left:${gap}px"` : "";
    return `<img src="${esc(s.img)}" data-tooltip="${esc(s.name)}" alt=""${style}>`;
  }).join("");
}

function injuryLevel(actor, value, max) {
  if ( actor.statuses?.has("dead") ) return "dead";
  if ( max <= 0 ) return "unhurt";
  if ( value <= 0 ) return "down";
  const pct = value / max;
  if ( pct >= 1 ) return "unhurt";
  if ( pct > 0.75 ) return "slight";
  if ( pct > 0.5 ) return "injured";
  if ( pct > 0.25 ) return "badly";
  return "critical";
}

function memberHTML(baseActor, activeId) {
  const actor = liveActor(baseActor);
  const hp = actor.system?.attributes?.hp ?? {};
  const max = Number(hp.effectiveMax ?? hp.max) || 0;
  const value = Number(hp.value) || 0;
  const temp = Number(hp.temp) || 0;
  const pct = max > 0 ? Math.clamp(value / max, 0, 1) * 100 : 0;
  const ac = actor.system?.attributes?.ac?.value ?? "–";
  const showExact = game.user.isGM || actor.isOwner || game.settings.get(ID, "hpMode") === "exact";
  const hpClass = pct <= 0 ? "down" : pct <= 25 ? "crit" : pct <= 50 ? "hurt" : "ok";

  const statusList = getStatuses(actor);

  let slots = "";
  if ( game.settings.get(ID, "showSlots") ) {
    const list = getSlots(actor);
    // Viele Plätze (hohe Stufen): kompakt als Zahl, damit die Zeile nicht überläuft
    const compact = list.reduce((n, s) => n + s.max, 0) + list.length * 2 > 22;
    slots = list.map(s => {
      const inner = compact
        ? `<em class="${s.value ? "" : "empty"}">${s.value}</em>`
        : Array.from({ length: s.max }, (_, i) => `<i class="${i < s.value ? "on" : ""}"></i>`).join("");
      return `<span class="slot" data-tooltip="${esc(s.title)}: ${s.value}/${s.max}"><b>${compact ? s.short : s.label}</b>${inner}</span>`;
    }).join("");
  }

  let death = "";
  const ds = actor.system?.attributes?.death;
  if ( value <= 0 && max > 0 && ds && actor.type === "character" && canSeeDeathSaves(actor) ) {
    const mk = (n, cls) => Array.from({ length: 3 }, (_, i) => `<i class="${i < n ? cls : ""}"></i>`).join("");
    death = `<div class="apo-death" data-tooltip="${esc(L("DeathSaves"))}">
      <span class="succ">${mk(ds.success ?? 0, "on")}</span><span class="fail">${mk(ds.failure ?? 0, "on")}</span></div>`;
  }

  const hpText = showExact
    ? `<b>${value}</b><span class="sep">/</span>${max}${temp ? ` <b class="temp" data-tooltip="${esc(L("Temp"))}">+${temp}</b>` : ""}`
    : "";
  const tempPct = Math.min(100, max ? temp / max * 100 : 0);

  // SL-Option: Spieler sehen bei anderen nur eine Beschreibung des Verletzungsgrads
  let hpBlock = `<div class="apo-hp">
        <div class="fill" style="width:${pct}%"></div>
        ${temp ? `<div class="tempfill" style="width:${tempPct}%"></div>` : ""}
        <small>${esc(L("HP"))}</small>${hpText ? `<span class="txt">${hpText}</span>` : ""}
      </div>`;
  if ( !showExact && game.settings.get(ID, "hpMode") === "status" ) {
    const lvl = injuryLevel(actor, value, max);
    hpBlock = `<div class="apo-hp apo-injury injury-${lvl}"><span class="txt">${esc(L(`Injury.${lvl}`))}</span></div>`;
  }

  return `
  <div class="apo-member ${baseActor.id === activeId ? "active" : ""} hp-${hpClass}" data-actor-id="${baseActor.id}">
    <div class="apo-portrait"><img src="${esc(getPortrait(actor))}" alt="">${death}</div>
    <div class="apo-body">
      <div class="apo-head">
        <span class="apo-name">${esc(actor.name)}</span>
        <span class="apo-ac" data-tooltip="${esc(L("AC"))}"><i class="fa-solid fa-shield"></i>${esc(ac)}</span>
      </div>
      ${hpBlock}
      <div class="apo-status">${statusRow(statusList)}</div>
      ${game.settings.get(ID, "showSlots") ? `<div class="apo-slots">${slots}</div>` : ""}
    </div>
  </div>`;
}

function ensureElement() {
  if ( state.el ) return state.el;
  const el = document.createElement("section");
  el.id = "ascandir-groupoverview";
  el.addEventListener("pointerdown", onPointerDown);
  el.addEventListener("wheel", onWheel, { passive: false });
  el.addEventListener("click", onClick);
  el.addEventListener("dblclick", onDblClick);
  document.body.appendChild(el);
  state.el = el;
  return el;
}

/* Design vom Ascandir Combat HUD übernehmen (inkl. Themer-Designs) */
const THEME_VARS = [
  "--ach-font-head", "--ach-font-body", "--ach-wood", "--ach-wood-2", "--ach-wood-hi",
  "--ach-frame", "--ach-frame-hi", "--ach-frame-dark", "--ach-parchment", "--ach-parchment-2",
  "--ach-text", "--ach-text-dim", "--ach-banner", "--ach-banner-text", "--ach-hp", "--ach-hp-temp",
  "--ach-highlight", "--ach-tex-grain", "--ach-bg-panel"
];

function syncTheme() {
  const el = state.el;
  if ( !el ) return;
  for ( const v of THEME_VARS ) el.style.removeProperty(v);
  if ( !game.modules.get("ascandir-combat-hud")?.active ) return;
  let source = document.querySelector(".ach-hud");
  let temp = null;
  if ( !source ) {
    // HUD gerade nicht sichtbar: unsichtbares Muster-Element mit dem gewählten Design anlegen
    let theme = "rustic";
    try { theme = game.settings.get("ascandir-combat-hud", "theme") || "rustic"; } catch ( e ) { /* egal */ }
    temp = document.createElement("div");
    temp.className = `ach-hud ach-theme-${String(theme).replace(/[^a-z0-9_-]/gi, "-")}`;
    temp.style.cssText = "position:fixed;left:-9999px;top:-9999px;visibility:hidden;";
    document.body.appendChild(temp);
    source = temp;
  }
  const cs = getComputedStyle(source);
  for ( const v of THEME_VARS ) {
    const val = cs.getPropertyValue(v).trim();
    if ( val ) el.style.setProperty(v, val);
  }
  temp?.remove();
}

function render() {
  const el = ensureElement();
  syncTheme();
  const visible = game.settings.get(ID, "visible");
  const members = getMembers();
  el.classList.toggle("hidden", !visible);
  el.classList.toggle("unlocked", state.unlocked);
  el.classList.toggle("horizontal", game.settings.get(ID, "orientation") === "horizontal");
  el.classList.toggle("with-slots", !!game.settings.get(ID, "showSlots"));
  if ( !visible ) return;

  const activeId = getActiveCombatantActorId();
  const list = members.length
    ? members.map(a => memberHTML(a, activeId)).join("")
    : (state.unlocked || game.user.isGM ? `<div class="apo-empty">${esc(L("Empty"))}</div>` : "");
  el.classList.toggle("empty", !members.length && !state.unlocked && !game.user.isGM);

  const bar = state.unlocked ? `
    <div class="apo-edit-bar">
      <span class="hint">${esc(L("UnlockHint"))}</span>
      <button type="button" data-action="reset" data-tooltip="${esc(L("Reset"))}"><i class="fa-solid fa-rotate-left"></i></button>
    </div>` : "";

  el.innerHTML = `${bar}<div class="apo-list">${list}</div>${state.unlocked ? `<div class="apo-resize"><i class="fa-solid fa-up-right-and-down-left-from-center"></i></div>` : ""}`;
  applyPosition();
}

function scheduleRender() {
  clearTimeout(state.renderTimer);
  state.renderTimer = setTimeout(render, 50);
}

/* -------------------------------------------- */
/*  Position & Skalierung                       */
/* -------------------------------------------- */

let pendingPos = null;
function getPos() {
  if ( pendingPos ) return { ...pendingPos };
  return { ...DEFAULT_POS, ...(game.settings.get(ID, "position") ?? {}) };
}

function applyPosition(pos = getPos()) {
  const el = state.el;
  if ( !el ) return;
  const scale = Math.clamp(Number(pos.scale) || 1, 0.4, 3);
  const maxLeft = Math.max(0, window.innerWidth - 40);
  const maxTop = Math.max(0, window.innerHeight - 40);
  el.style.left = `${Math.clamp(pos.left, 0, maxLeft)}px`;
  el.style.top = `${Math.clamp(pos.top, 0, maxTop)}px`;
  el.style.transform = `scale(${scale})`;
}

let drag = null;

function onPointerDown(event) {
  if ( !state.unlocked || event.button !== 0 ) return;
  if ( event.target.closest("button") ) return;
  event.preventDefault();
  const pos = getPos();
  const isResize = !!event.target.closest(".apo-resize");
  const rect = state.el.getBoundingClientRect();
  drag = { isResize, startX: event.clientX, startY: event.clientY, pos, width: rect.width, height: rect.height, current: { ...pos } };
  state.el.setPointerCapture(event.pointerId);
  state.el.addEventListener("pointermove", onPointerMove);
  state.el.addEventListener("pointerup", onPointerUp, { once: true });
  state.el.addEventListener("pointercancel", onPointerUp, { once: true });
}

function onPointerMove(event) {
  if ( !drag ) return;
  const dx = event.clientX - drag.startX;
  const dy = event.clientY - drag.startY;
  if ( drag.isResize ) {
    // Proportional skalieren anhand der Diagonalen
    const factor = Math.max((drag.width + dx) / drag.width, (drag.height + dy) / drag.height);
    drag.current = { ...drag.pos, scale: Math.clamp(drag.pos.scale * factor, 0.4, 3) };
  } else {
    drag.current = { ...drag.pos, left: drag.pos.left + dx, top: drag.pos.top + dy };
  }
  applyPosition(drag.current);
}

async function onPointerUp(event) {
  state.el.removeEventListener("pointermove", onPointerMove);
  try { state.el.releasePointerCapture(event.pointerId); } catch ( e ) { /* egal */ }
  if ( !drag ) return;
  const next = drag.current;
  drag = null;
  next.scale = Math.round(next.scale * 100) / 100;
  await game.settings.set(ID, "position", next);
}

let wheelSave = null;
function onWheel(event) {
  if ( !state.unlocked ) return;
  event.preventDefault();
  event.stopPropagation();
  const pos = getPos();
  pos.scale = Math.clamp(Math.round((pos.scale + (event.deltaY < 0 ? 0.05 : -0.05)) * 100) / 100, 0.4, 3);
  pendingPos = pos;
  applyPosition(pos);
  clearTimeout(wheelSave);
  wheelSave = setTimeout(async () => {
    await game.settings.set(ID, "position", pos);
    pendingPos = null;
  }, 250);
}

/* -------------------------------------------- */
/*  Klicks                                      */
/* -------------------------------------------- */

async function onClick(event) {
  const btn = event.target.closest("button[data-action]");
  if ( btn ) {
    event.preventDefault();
    if ( btn.dataset.action === "reset" ) return game.settings.set(ID, "position", { ...DEFAULT_POS });
    return;
  }
  if ( state.unlocked ) return;
  const card = event.target.closest(".apo-member");
  if ( !card || !canvas?.ready ) return;
  const actor = game.actors.get(card.dataset.actorId);
  const token = actor?.getActiveTokens(true)[0];
  if ( !token || !token.visible ) return;
  if ( token.isOwner ) token.control({ releaseOthers: !event.shiftKey });
  canvas.animatePan({ x: token.center.x, y: token.center.y, duration: 250 });
}

function onDblClick(event) {
  if ( state.unlocked ) return;
  const card = event.target.closest(".apo-member");
  if ( !card ) return;
  const actor = game.actors.get(card.dataset.actorId);
  if ( actor?.testUserPermission(game.user, "OBSERVER") ) actor.sheet.render(true);
}

/* -------------------------------------------- */
/*  Sperren / Sichtbarkeit                      */
/* -------------------------------------------- */

function setUnlocked(value) {
  state.unlocked = !!value;
  if ( state.unlocked && !game.settings.get(ID, "visible") ) {
    game.settings.set(ID, "visible", true);
  }
  render();
  refreshControls();
}

function refreshControls() {
  const controls = ui.controls;
  if ( !controls ) return;
  const tools = controls.controls?.tokens?.tools ?? controls.controls?.token?.tools;
  if ( tools?.apoUnlock ) tools.apoUnlock.active = state.unlocked;
  if ( tools?.apoShow ) tools.apoShow.active = game.settings.get(ID, "visible");
  controls.render();
}

Hooks.on("getSceneControlButtons", (controls) => {
  const tokens = controls.tokens ?? controls.token;
  if ( !tokens?.tools ) return;
  const order = Object.keys(tokens.tools).length;
  tokens.tools.apoShow = {
    name: "apoShow",
    order: order + 1,
    title: "APO.Tool.Show",
    icon: "fa-solid fa-users",
    toggle: true,
    active: game.settings.get(ID, "visible"),
    onChange: (event, active) => {
      if ( !active && state.unlocked ) state.unlocked = false;
      game.settings.set(ID, "visible", active);
    }
  };
  tokens.tools.apoUnlock = {
    name: "apoUnlock",
    order: order + 2,
    title: "APO.Tool.Unlock",
    icon: "fa-solid fa-up-down-left-right",
    toggle: true,
    active: state.unlocked,
    onChange: (event, active) => setUnlocked(active)
  };
});

/* -------------------------------------------- */
/*  SL: Gruppe festlegen                        */
/* -------------------------------------------- */

const { ApplicationV2 } = foundry.applications.api;

class PartyEditor extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "ascandir-groupoverview-editor",
    tag: "form",
    window: { title: "APO.Editor.Title", icon: "fa-solid fa-users", resizable: true },
    position: { width: 420, height: "auto" },
    classes: ["apo-editor"],
    actions: {
      up: PartyEditor.#onMove,
      down: PartyEditor.#onMove,
      fromParty: PartyEditor.#onFromParty,
      save: PartyEditor.#onSave
    }
  };

  #selected = null;
  #showNpc = false;

  get selected() {
    this.#selected ??= [...(game.settings.get(ID, "members") ?? [])];
    return this.#selected;
  }

  async _renderHTML() {
    const sel = this.selected;
    const types = this.#showNpc ? ["character", "npc"] : ["character"];
    const others = game.actors.filter(a => types.includes(a.type) && !sel.includes(a.id))
      .sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
    const chosen = sel.map(id => game.actors.get(id)).filter(Boolean);
    const row = (a, inParty, i) => `
      <li class="${inParty ? "in" : ""}">
        <input type="checkbox" data-id="${a.id}" ${inParty ? "checked" : ""}>
        <img src="${esc(a.img)}" alt="">
        <span class="name">${esc(a.name)}</span>
        ${inParty ? `
          <button type="button" data-action="up" data-id="${a.id}" ${i === 0 ? "disabled" : ""}><i class="fa-solid fa-chevron-up"></i></button>
          <button type="button" data-action="down" data-id="${a.id}" ${i === chosen.length - 1 ? "disabled" : ""}><i class="fa-solid fa-chevron-down"></i></button>` : ""}
      </li>`;
    return `
      <p class="hint">${esc(L("Editor.Hint"))}</p>
      <label class="npc"><input type="checkbox" name="showNpc" ${this.#showNpc ? "checked" : ""}> ${esc(L("Editor.ShowNpc"))}</label>
      <ul class="apo-pick">
        ${chosen.map((a, i) => row(a, true, i)).join("")}
        ${others.map(a => row(a, false)).join("")}
      </ul>
      <footer>
        <button type="button" data-action="fromParty"><i class="fa-solid fa-people-group"></i> ${esc(L("Editor.FromParty"))}</button>
        <button type="button" data-action="save" class="primary"><i class="fa-solid fa-floppy-disk"></i> ${esc(L("Editor.Save"))}</button>
      </footer>`;
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
    content.querySelectorAll("input[data-id]").forEach(cb => cb.addEventListener("change", () => {
      const id = cb.dataset.id;
      const sel = this.selected;
      if ( cb.checked && !sel.includes(id) ) sel.push(id);
      if ( !cb.checked ) sel.splice(sel.indexOf(id), 1);
      this.render();
    }));
    content.querySelector("input[name=showNpc]")?.addEventListener("change", ev => {
      this.#showNpc = ev.target.checked;
      this.render();
    });
  }

  static #onMove(event, target) {
    const sel = this.selected;
    const i = sel.indexOf(target.dataset.id);
    const j = target.dataset.action === "up" ? i - 1 : i + 1;
    if ( i < 0 || j < 0 || j >= sel.length ) return;
    [sel[i], sel[j]] = [sel[j], sel[i]];
    this.render();
  }

  static #onFromParty() {
    const members = getPrimaryPartyMembers();
    if ( !members.length ) return ui.notifications.warn(L("Editor.NoParty"));
    this.#selected = members.map(a => a.id);
    this.render();
  }

  static async #onSave() {
    await game.settings.set(ID, "members", [...this.selected]);
    this.close();
  }
}

/** Knopf in den Moduleinstellungen: Fenster entsperren und Einstellungen schließen. */
class MoveWindowButton extends ApplicationV2 {
  async render() {
    for ( const app of foundry.applications.instances.values() ) {
      if ( app.id === "settings-config" ) app.close();
    }
    setUnlocked(true);
    return this;
  }
}

/* -------------------------------------------- */
/*  Einstellungen & Hooks                       */
/* -------------------------------------------- */

Hooks.once("init", () => {
  game.settings.register(ID, "members", {
    scope: "world", config: false, type: Array, default: [], onChange: scheduleRender
  });
  game.settings.registerMenu(ID, "partyEditor", {
    name: "APO.Settings.Menu.Name",
    label: "APO.Settings.Menu.Label",
    hint: "APO.Settings.Menu.Hint",
    icon: "fa-solid fa-users",
    type: PartyEditor,
    restricted: true
  });
  game.settings.registerMenu(ID, "moveWindow", {
    name: "APO.Settings.Move.Name",
    label: "APO.Settings.Move.Label",
    hint: "APO.Settings.Move.Hint",
    icon: "fa-solid fa-up-down-left-right",
    type: MoveWindowButton,
    restricted: false
  });
  game.settings.register(ID, "hpMode", {
    name: "APO.Settings.HpMode.Name", hint: "APO.Settings.HpMode.Hint",
    scope: "world", config: true, type: String, default: "exact",
    choices: { exact: "APO.Settings.HpMode.Exact", bar: "APO.Settings.HpMode.Bar", status: "APO.Settings.HpMode.Status" },
    onChange: scheduleRender
  });
  game.settings.register(ID, "orientation", {
    name: "APO.Settings.Orientation.Name", hint: "APO.Settings.Orientation.Hint",
    scope: "client", config: true, type: String, default: "vertical",
    choices: { vertical: "APO.Settings.Orientation.Vertical", horizontal: "APO.Settings.Orientation.Horizontal" },
    onChange: scheduleRender
  });
  game.settings.register(ID, "portrait", {
    name: "APO.Settings.Portrait.Name", hint: "APO.Settings.Portrait.Hint",
    scope: "client", config: true, type: String, default: "actor",
    choices: { actor: "APO.Settings.Portrait.Actor", token: "APO.Settings.Portrait.Token" },
    onChange: scheduleRender
  });
  game.settings.register(ID, "showSlots", {
    name: "APO.Settings.ShowSlots.Name", hint: "APO.Settings.ShowSlots.Hint",
    scope: "world", config: true, type: Boolean, default: true, onChange: scheduleRender
  });
  game.settings.register(ID, "showDeathSaves", {
    name: "APO.Settings.ShowDeath.Name", hint: "APO.Settings.ShowDeath.Hint",
    scope: "world", config: true, type: Boolean, default: false, onChange: scheduleRender
  });
  game.settings.register(ID, "visible", {
    scope: "client", config: false, type: Boolean, default: true, onChange: scheduleRender
  });
  game.settings.register(ID, "position", {
    scope: "client", config: false, type: Object, default: { ...DEFAULT_POS }, onChange: () => applyPosition()
  });
});

/* SL-Einstellungen (TP-Anzeige, Zauberplätze) vor Spielern komplett verbergen */
const GM_ONLY = ["hpMode", "showSlots", "showDeathSaves"];
Hooks.on("renderSettingsConfig", (app, html) => {
  if ( game.user.isGM ) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  for ( const key of GM_ONLY ) {
    root?.querySelector(`[name="${ID}.${key}"]`)?.closest(".form-group")?.remove();
  }
});

Hooks.once("ready", () => {
  render();
  window.addEventListener("resize", () => applyPosition());
});

const isMember = (actor) => !!actor && (game.settings.get(ID, "members") ?? []).includes(actor.id);
const effectActor = (effect) => {
  const p = effect?.parent;
  return p instanceof Actor ? p : p?.parent instanceof Actor ? p.parent : null;
};

Hooks.on("updateSetting", (setting) => {
  if ( setting.key === "ascandir-dnd5e-action-economy.hideDeathSaves" ) scheduleRender();
});

Hooks.on("clientSettingChanged", (key) => {
  if ( key === "ascandir-combat-hud.theme" ) setTimeout(render, 100);
});

Hooks.on("updateActor", (actor) => { if ( isMember(actor) ) scheduleRender(); });
Hooks.on("updateToken", (token) => { if ( isMember(token.actor) || isMember(game.actors.get(token.actorId)) ) scheduleRender(); });
Hooks.on("canvasReady", scheduleRender);
Hooks.on("deleteActor", (actor) => { if ( isMember(actor) ) scheduleRender(); });
for ( const h of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"] ) {
  Hooks.on(h, (effect) => { if ( isMember(effectActor(effect)) ) scheduleRender(); });
}
for ( const h of ["createItem", "updateItem", "deleteItem"] ) {
  Hooks.on(h, (item) => { if ( isMember(item.parent) ) scheduleRender(); });
}
for ( const h of ["updateCombat", "deleteCombat", "combatStart"] ) Hooks.on(h, scheduleRender);
