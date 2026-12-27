import * as L from './logic.js';
import * as IGNIS from './ignis.js';
import { I, consIcon, serviceIcon, CAR_SIDE, carTop, PAINTS } from './icons.js';

// ───────────────────────── Estado y persistencia ─────────────────────────
const KEY = 'auto-mantenimiento:v1';
const THEME_KEY = 'auto-mantenimiento:tema';
const VERSION = 2;
const emptyState = () => ({ version: VERSION, vehicles: [] });

function normalize(data) {
  if (!data || !Array.isArray(data.vehicles)) return null;
  for (const v of data.vehicles) {
    v.id ||= uid();
    v.name = String(v.name || 'Vehículo');
    for (const k of ['tires', 'services', 'consumables', 'odoLog']) if (!Array.isArray(v[k])) v[k] = [];
  }
  // Datos de la versión genérica (v1): se ajustan una vez a los valores del Ignis.
  if ((data.version || 1) < VERSION && data.vehicles[0]) applyIgnisPreset(data.vehicles[0]);
  return { version: VERSION, vehicles: data.vehicles };
}

/** Pone presiones e intervalos del Ignis conservando las fechas y km de los últimos cambios. */
function applyIgnisPreset(v) {
  const { name, ...fixed } = IGNIS.VEHICLE;
  Object.assign(v, fixed);
  v.name ||= name;
  for (const [cname, intervalKm, intervalMonths, notes] of IGNIS.CONSUMABLES) {
    const c = v.consumables.find((x) => x.name === cname);
    if (c) Object.assign(c, { intervalKm, intervalMonths, notes: c.notes || notes });
    else v.consumables.push({ id: uid(), name: cname, intervalKm, intervalMonths, lastDate: '', lastKm: null, notes });
  }
}

function load() {
  try {
    return normalize(JSON.parse(localStorage.getItem(KEY))) || emptyState();
  } catch {
    return emptyState();
  }
}

let saveFailed = false;
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    saveFailed = false;
  } catch {
    saveFailed = true;
  }
  Google.schedule();
}

function uid() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

let state = load();
const vehicle = () => state.vehicles[0] || null;
/** Anota la lectura del odómetro (una por día) para estimar el ritmo de manejo. */
function logOdo(v, km, date = L.todayISO()) {
  if (km == null) return;
  v.odoLog ||= [];
  const same = v.odoLog.find((p) => p.date === date);
  if (same) same.km = Math.max(same.km, km);
  else v.odoLog.push({ date, km });
  if (v.odoLog.length > 400) v.odoLog.splice(0, v.odoLog.length - 400);
}

/** km/día estimados con lo que ya hay registrado (servicios y odómetro). */
const rateOf = (v) => L.kmRate([...v.services.filter((s) => s.status === 'done'), ...(v.odoLog || [])]);
const paintOf = (v) => PAINTS.find((p) => p[0] === v?.color) || PAINTS[0];

/** Estado sólo de la interfaz (no se guarda). */
const ui = { consFilter: 'all', consOpen: new Set(), moreOpen: false, animate: true };

const SERVICE_TYPES = IGNIS.SERVICE_TYPES;
const MODEL = 'Suzuki Ignis 2020 · GLX CVT';

// ───────────────────────── Utilidades de presentación ─────────────────────────
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const nf = new Intl.NumberFormat('es-MX');
const km = (n) => (n == null ? '—' : `${nf.format(n)} km`);
const moneyFmt = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const money = (n) => (n == null ? '' : moneyFmt.format(n));
const moneyShort = (n) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(n);
const fdate = (iso) => (iso ? new Date(`${iso}T00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const fdateShort = (iso) => (iso ? new Date(`${iso}T00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }) : '—');
const STATUS_LABEL = { ok: 'Al día', soon: 'Próximo', overdue: 'Vencido', unknown: 'Sin registro' };
const TIRE_LABEL = { ok: 'Correcta', warn: 'Revisar', bad: 'Crítica', unknown: 'Sin dato' };
const HEALTH_LABEL = { excellent: 'Excelente', good: 'Buen estado', fair: 'Requiere atención', poor: 'Atención urgente' };
const TIRE_SHORT = { fl: 'DI', fr: 'DD', rl: 'TI', rr: 'TD' };
const chip = (status, label = STATUS_LABEL[status]) => `<span class="chip-status ${status}"><i></i>${esc(label)}</span>`;

function plural(n, one, many) {
  return `${nf.format(n)} ${n === 1 ? one : many}`;
}

/** "Faltan 1,200 km o 45 días" / "Vencido por 300 km". */
function dueText(i) {
  if (i.status === 'unknown') return 'Registra el último cambio para calcular el próximo.';
  const over = [];
  const left = [];
  if (i.kmLeft != null) (i.kmLeft < 0 ? over : left).push(km(Math.abs(i.kmLeft)));
  if (i.daysLeft != null) (i.daysLeft < 0 ? over : left).push(plural(Math.abs(i.daysLeft), 'día', 'días'));
  return over.length ? `Vencido por ${over.join(' y ')}` : `Faltan ${left.join(' o ')}`;
}

/** Lo que más apremia, en corto: "1,350 km", "12 días", "Hoy". */
let currentRate = null;
function shortLeft(i) {
  if (i.status === 'unknown') return '—';
  const kmDays = i.kmLeft != null ? i.kmLeft / (currentRate || 40) : Infinity;
  const useKm = i.kmLeft != null && (i.daysLeft == null || kmDays < i.daysLeft);
  if (useKm) return km(Math.abs(i.kmLeft));
  if (i.daysLeft === 0) return 'Hoy';
  if (Math.abs(i.daysLeft) >= 90) return plural(Math.round(Math.abs(i.daysLeft) / 30.4), 'mes', 'meses');
  return plural(Math.abs(i.daysLeft), 'día', 'días');
}

function dueWhen(i) {
  const parts = [];
  if (i.dueKm != null) parts.push(`a los ${km(i.dueKm)}`);
  if (i.dueDate) parts.push(`el ${fdate(i.dueDate)}`);
  return parts.join(' o ');
}

/** "≈ 12 ene 2027" si el vencimiento por km se puede proyectar con el ritmo de manejo. */
function kmEta(i, today) {
  if (!currentRate || i.kmLeft == null || i.kmLeft < 0) return '';
  const eta = L.projectDate(i.kmLeft, currentRate, today);
  return eta && (!i.dueDate || eta < i.dueDate) ? fdate(eta) : '';
}

/** Un solo dato para los renglones: la fecha que toca, o la que resulta a tu ritmo. El detalle completo va al abrir. */
function whenShort(i, today) {
  if (i.status === 'unknown') return '';
  if (i.status === 'overdue') return 'Vencido';
  const eta = kmEta(i, today);
  if (eta) return `≈ ${eta}`;
  return i.dueDate ? fdate(i.dueDate) : `a los ${km(i.dueKm)}`;
}

function ago(iso, today) {
  const d = L.daysBetween(iso, today);
  if (d <= 0) return 'hoy';
  if (d === 1) return 'ayer';
  if (d < 31) return `hace ${d} días`;
  const m = Math.round(d / 30.4);
  return m < 12 ? `hace ${plural(m, 'mes', 'meses')}` : `hace ${plural(Math.round(m / 12), 'año', 'años')}`;
}

/** Anillo de progreso SVG (0–1). */
function ring(fraction, { size = 56, stroke = 6, cls = '', inner = '' } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const f = fraction == null ? 0 : Math.max(0, Math.min(1, fraction));
  return `<span class="ring ${cls}" style="--size:${size}px">
    <svg viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle class="ring-track" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"/>
      <circle class="ring-value" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"
        stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - f)).toFixed(2)}" style="--c-len:${c.toFixed(2)}"/>
    </svg><span class="ring-inner">${inner}</span></span>`;
}

const pageHead = (title, sub, action = '') => `
  <header class="page-head">
    <div><h1>${title}</h1>${sub ? `<p class="page-sub">${sub}</p>` : ''}</div>${action}
  </header>`;

const empty = (icon, title, text, action = '') =>
  `<div class="empty"><span class="empty-ic">${icon}</span><b>${title}</b><p>${text}</p>${action}</div>`;

// ───────────────────────── Toast y confirmación ─────────────────────────
const toastEl = document.getElementById('toast');
let toastTimer;
function toast(msg, icon = I.check, tone = 'ok', undo = null, label = 'Deshacer') {
  toastEl.innerHTML = `<span class="toast-ic ${tone}">${icon}</span><span>${esc(msg)}</span>${undo ? `<button type="button" class="toast-btn">${label}</button>` : ''}`;
  toastEl.querySelector('.toast-btn')?.addEventListener('click', () => {
    toastEl.classList.remove('show');
    undo();
  });
  toastEl.classList.remove('show');
  void toastEl.offsetWidth;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('show');
    toastEl.querySelector('.toast-btn')?.setAttribute('disabled', ''); // ya no se ve: que tampoco responda
  }, undo || tone === 'bad' ? 6000 : 2600);
}

const confirmDlg = document.getElementById('confirm');
function confirmSheet({ title, text, confirmLabel = 'Continuar', danger = false, icon = I.alert }) {
  return new Promise((resolve) => {
    confirmDlg.innerHTML = `<form method="dialog" class="confirm">
      <span class="confirm-ic ${danger ? 'bad' : 'soon'}">${icon}</span>
      <h2>${esc(title)}</h2><p>${esc(text)}</p>
      <div class="confirm-actions">
        <button class="btn ghost" value="no">Cancelar</button>
        <button class="btn ${danger ? 'danger-solid' : 'primary'}" value="yes">${esc(confirmLabel)}</button>
      </div></form>`;
    confirmDlg.addEventListener('close', () => resolve(confirmDlg.returnValue === 'yes'), { once: true });
    confirmDlg.returnValue = '';
    confirmDlg.showModal();
  });
}

// Aviso después de guardar: si no cupo, lo dice en vez de anunciar que salió bien.
function savedToast(msg, icon = I.check, undo = null) {
  if (saveFailed) return toast('No se pudo guardar en este dispositivo', I.alert, 'bad');
  toast(msg, icon, 'ok', undo);
}

// ───────────────────────── Formularios (hoja inferior) ─────────────────────────
const dlg = document.getElementById('dialog');

function closeSheet(d = dlg) {
  if (!d.open || d.classList.contains('closing')) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return d.close();
  d.classList.add('closing');
  setTimeout(() => {
    d.classList.remove('closing');
    d.close();
  }, 200);
}

function fieldHTML(f) {
  const id = `f-${f.name}`;
  const common = `id="${id}" name="${f.name}" ${f.required ? 'required' : ''}`;
  const val = f.value ?? '';
  let input;
  if (f.type === 'textarea') input = `<textarea ${common} rows="2" placeholder="${esc(f.placeholder || 'Opcional')}">${esc(val)}</textarea>`;
  else if (f.type === 'swatches') {
    input = `<div class="swatches" role="radiogroup">${PAINTS.map(([key, label, hex]) => `<label class="swatch" title="${label}">
      <input type="radio" name="${f.name}" value="${key}" ${key === val ? 'checked' : ''}><span style="--sw:${hex}"></span><small>${label}</small></label>`).join('')}</div>
      <div class="swatch-preview">${CAR_SIDE}</div>`;
  } else if (f.type === 'stepper') {
    input = `<div class="stepper ${f.status || ''}" ${f.target != null ? `data-target="${f.target}"` : ''}>
      <button type="button" class="step" data-step="-${f.step ?? 1}" aria-label="Menos">${I.minus}</button>
      <input ${common} type="number" inputmode="decimal" min="${f.min ?? 0}" step="${f.step ?? 1}" value="${esc(val)}">
      <button type="button" class="step" data-step="${f.step ?? 1}" aria-label="Más">${I.plus}</button></div>`;
  } else if (f.type === 'number') {
    input = `<div class="input-wrap ${f.big ? 'big' : ''}"><input ${common} type="number" inputmode="decimal" min="${f.min ?? 0}" step="${f.step ?? 1}"
      value="${esc(val)}" placeholder="${esc(f.placeholder || '')}">${f.unit ? `<span class="unit">${f.unit}</span>` : ''}</div>`;
    if (f.suggest) input += `<button type="button" class="chip suggest" data-fill="${id}" data-value="${f.suggest.value}">${I.trend}${esc(f.suggest.label)}</button>`;
  } else if (f.type === 'password') {
    input = `<div class="input-wrap secret"><input ${common} type="password" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false">
      <button type="button" class="peek" data-peek>Ver</button></div>`;
  } else {
    input = `<input ${common} type="${f.type || 'text'}" value="${esc(val)}" ${f.max ? `max="${f.max}"` : ''} ${f.attrs || ''}
      placeholder="${esc(f.placeholder || '')}" autocomplete="off">`;
    if (f.chips) {
      input += `<div class="chips-scroll">${f.chips.map((o) => `<button type="button" class="chip ${o === val ? 'active' : ''}"
        data-fill="${id}" data-value="${esc(o)}">${f.chipIcon || serviceIcon(o)}${esc(o)}</button>`).join('')}</div>`;
    }
  }
  const tag = f.type === 'stepper' || f.type === 'swatches' || f.chips || f.suggest ? 'div' : 'label';
  if (tag === 'div' && f.type !== 'swatches') input = input.replace(`id="${id}"`, `id="${id}" aria-label="${esc(f.label)}"`);
  return `<${tag} class="field ${f.full || f.type === 'textarea' || f.chips ? 'full' : ''} ${f.area ? `area-${f.area}` : ''}" ${tag === 'label' ? `for="${id}"` : ''}>
    <span class="field-label">${esc(f.label)}</span>${input}${f.hint ? `<small class="hint" data-hint="${f.name}">${f.hint}</small>` : ''}</${tag}>`;
}

/* Borrador: si cierras sin guardar, lo escrito vuelve al abrir el mismo formulario, con «Empezar de cero».
   Si el registro cambió entretanto, el borrador viejo se descarta. */
const Borrador = (() => {
  const guardados = {}, activos = new WeakMap(), marca = e => /^(checkbox|radio)$/.test(e.type);
  const campos = r => [...r.querySelectorAll('input,textarea,select')].filter(e => (e.name || e.id) && !/^(password|file)$/.test(e.type));
  const id = e => (e.name || e.id) + (e.type === 'radio' ? ':' + e.value : '');
  const foto = r => Object.fromEntries(campos(r).map(e => [id(e), marca(e) ? e.checked : e.value]));
  const pon = (r, v) => campos(r).forEach(e => { if (marca(e)) e.checked = v[id(e)]; else e.value = v[id(e)]; e.dispatchEvent(new Event('input', { bubbles: true })); });
  const anota = ev => {
    const a = activos.get(ev.currentTarget), f = foto(ev.currentTarget);
    if (!a || Object.keys(f).join() !== Object.keys(a.base).join()) return;      /* la hoja ya muestra otra cosa */
    if (JSON.stringify(f) === JSON.stringify(a.base)) delete guardados[a.clave]; else guardados[a.clave] = { base: a.base, foto: f };
  };
  return {
    /* Se llama al terminar de pintar el formulario. `donde`: en qué elemento va el aviso. Contesta true si recuperó algo. */
    conectar(clave, raiz, donde = raiz) {
      const base = foto(raiz), g = guardados[clave];
      if (!activos.has(raiz)) { raiz.addEventListener('input', anota); raiz.addEventListener('change', anota); }
      activos.set(raiz, { clave, base });
      if (!g) return false;
      if (JSON.stringify(g.base) !== JSON.stringify(base)) { delete guardados[clave]; return false; }
      pon(raiz, g.foto);
      const p = document.createElement('div'); p.className = 'borrador';
      p.innerHTML = '<span>Sigues donde te quedaste.</span><button type="button">Empezar de cero</button>';
      p.querySelector('button').addEventListener('click', ev => { ev.stopPropagation(); delete guardados[clave]; pon(raiz, base); p.remove(); });
      donde.prepend(p);
      return true;
    },
    /* Al guardar o eliminar. También deja de escuchar: al cerrarse la ventana, el campo activo manda un último «change». */
    olvidar(clave, raiz) { delete guardados[clave]; activos.delete(raiz); }
  };
})();

/**
 * onSubmit(values, form) devuelve un mensaje de error (string) o nada si todo salió bien. Si tiene que esperar a internet,
 * devuelve una promesa que contesta el error, false (cancelaste: el formulario sigue abierto) o { msg, undo }.
 * Los campos numéricos vacíos llegan como null.
 */
function openForm({ title, intro, icon = I.edit, fields, note = '', submitLabel = 'Guardar', busyLabel = 'Guardando…', onSubmit, onDelete, deleteName, toastMsg = 'Guardado', layout, afterOpen }) {
  const tireKeys = new Set(L.TIRES.map((t) => t.key));
  const body = layout === 'tires'
    ? `${fields.filter((f) => !tireKeys.has(f.name) && f.type !== 'textarea').map(fieldHTML).join('')}
       <div class="tire-form full">${fields.filter((f) => tireKeys.has(f.name)).map(fieldHTML).join('')}
         <div class="tire-form-car">${carTop()}</div></div>
       ${fields.filter((f) => f.type === 'textarea').map(fieldHTML).join('')}`
    : fields.map(fieldHTML).join('');
  dlg.innerHTML = `
    <form novalidate>
      <div class="grabber" aria-hidden="true"></div>
      <header class="sheet-head">
        <span class="sheet-ic">${icon}</span>
        <div><h2>${esc(title)}</h2>${intro ? `<p>${esc(intro)}</p>` : ''}</div>
        <button type="button" class="icon-btn" data-cancel aria-label="Cerrar">${I.x}</button>
      </header>
      <div class="sheet-body"><div class="fields">${body}</div>
        <p class="error" role="alert" hidden></p>${note}</div>
      <footer class="sheet-foot">
        ${onDelete ? `<button type="button" class="btn ghost danger" data-del>${I.trash}Eliminar</button>` : ''}
        <button class="btn primary grow">${I.check}${esc(submitLabel)}</button>
      </footer>
    </form>`;
  const form = dlg.querySelector('form');
  const draftKey = JSON.stringify([title, fields.map((f) => f.value)]);
  const done = (msg, undo) => {
    Borrador.olvidar(draftKey, form);
    finish(msg, undo);
  };
  const showError = (msg) => {
    const p = form.querySelector('.error');
    p.innerHTML = `${I.alert}<span>${esc(msg)}</span>`;
    p.hidden = false;
    p.scrollIntoView({ block: 'nearest' });
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (dlg.classList.contains('closing')) return;       // segundo clic del mismo gesto: ya se guardó
    const missing = fields.find((f) => f.required && !String(form.elements[f.name].value).trim());
    if (missing) {
      showError(`Completa: ${missing.label}.`);
      return form.elements[missing.name].focus();         // al final, para que quede a la vista el campo que falta
    }
    const values = {};
    for (const f of fields) {
      const raw = String(form.elements[f.name].value ?? '').trim();
      const isNum = f.type === 'number' || f.type === 'stepper';
      values[f.name] = isNum ? (raw === '' || Number.isNaN(Number(raw)) ? null : Number(raw)) : raw;
    }
    const err = onSubmit(values, form);
    if (err?.then) return void wait(err);
    if (err) return showError(err);
    done(toastMsg);
  });
  /** Mientras contesta internet, el botón lo dice y no acepta otro toque. */
  const wait = async (answer) => {
    const btn = form.querySelector('.sheet-foot .primary');
    const label = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = busyLabel;
    form.querySelector('.error').hidden = true;
    const r = await answer;
    if (r?.msg) return done(r.msg, r.undo);
    btn.disabled = false;
    btn.innerHTML = label;
    if (r) showError(r);
  };
  form.addEventListener('click', (e) => {
    const step = e.target.closest('[data-step]');
    if (step) {
      const input = step.parentElement.querySelector('input');
      const n = Number(input.value || 0) + Number(step.dataset.step);
      input.value = Math.max(0, Math.round(n * 10) / 10);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      navigator.vibrate?.(5);
    }
    const peek = e.target.closest('[data-peek]');
    if (peek) {
      const input = peek.previousElementSibling;
      input.type = input.type === 'password' ? 'text' : 'password';
      peek.textContent = input.type === 'password' ? 'Ver' : 'Ocultar';
    }
    const fill = e.target.closest('[data-fill]');
    if (fill) {
      const input = form.elements[fill.dataset.fill.slice(2)];
      input.value = fill.dataset.value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  // La sugerencia marcada es la que dice el campo, también al recuperar lo escrito.
  form.addEventListener('input', (e) => {
    form.querySelectorAll(`[data-fill="${e.target.id}"]`).forEach((c) => c.classList.toggle('active', c.dataset.value === e.target.value));
  });
  // Steppers con presión objetivo: color en vivo según el estado de la llanta.
  form.addEventListener('input', (e) => {
    const box = e.target.closest('.stepper[data-target]');
    if (!box) return;
    const v = e.target.value === '' ? null : Number(e.target.value);
    box.className = `stepper ${L.tireStatus(v, Number(box.dataset.target))}`;
    const key = e.target.name;
    form.querySelector(`.tire-form-car .ct-tire:nth-of-type(${['fl', 'fr', 'rl', 'rr'].indexOf(key) + 1})`)
      ?.setAttribute('class', `ct-tire ${L.tireStatus(v, Number(box.dataset.target))}`);
  });
  const preview = (e) => {
    if (e.target.type !== 'radio' || !e.target.checked) return;
    const hex = PAINTS.find((p) => p[0] === e.target.value)?.[2];
    form.querySelector('.swatch-preview')?.style.setProperty('--paint', hex);
  };
  form.addEventListener('change', preview);
  form.addEventListener('input', preview);
  const checked = form.querySelector('.swatches input:checked');
  if (checked) checked.dispatchEvent(new Event('change', { bubbles: true }));
  form.querySelectorAll('.stepper[data-target] input').forEach((inp) => inp.dispatchEvent(new Event('input', { bubbles: true })));
  form.querySelector('[data-cancel]').addEventListener('click', () => closeSheet());
  form.querySelector('[data-del]')?.addEventListener('click', () => {
    if (dlg.classList.contains('closing')) return;       // segundo clic: «Deshacer» debe regresar lo de antes del primero
    const before = JSON.stringify(state);
    const name = deleteName || 'el registro';
    onDelete();
    done(`Se eliminó ${name}`, () => {
      state = normalize(JSON.parse(before));
      save();
      render();
      savedToast(`Recuperado: ${name}`);
    });
  });
  afterOpen?.(form);
  Borrador.conectar(draftKey, form, form.querySelector('.fields'));
  showSheet();
}
function showSheet() {
  if (dlg.open) return dlg.querySelector('[data-cancel]').focus(); // ya estaba abierta y solo cambió de contenido
  dlg.showModal();
  history.pushState({ sheet: true }, '');
}
/** Cierra la hoja, guarda, vuelve a pintar y avisa. */
function finish(msg, undo) {
  closeSheet();
  save();
  render();
  if (msg) savedToast(msg, I.check, undo);
}
// Atrás cierra la hoja en vez de cambiar la sección de atrás.
let backing = false; // el «atrás» que pide la propia hoja al cerrarse no debe cerrar la siguiente
history.scrollRestoration = 'manual'; // al cerrar una hoja, la pantalla se queda donde estaba
addEventListener('popstate', () => {
  if (backing) backing = false;
  else closeSheet();
});
dlg.addEventListener('close', () => {
  Object.assign(dlg.style, { transform: '', transition: '' });
  if (history.state?.sheet) {
    backing = true;
    history.back();
  }
  Google.paint();
});
dlg.addEventListener('click', (e) => {
  // Solo fuera de la hoja: al arrastrar o tocar la cabecera, el toque también llega a nombre de la hoja.
  const r = dlg.getBoundingClientRect();
  if (e.target === dlg && (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right)) closeSheet();
});

/** En celular, la hoja se cierra arrastrándola hacia abajo desde la cabecera. */
(function enableDrag(d) {
  let y0 = null;
  let dy = 0;
  d.addEventListener('pointerdown', (e) => {
    if (y0 != null || d.classList.contains('closing') || !matchMedia('(max-width: 640px)').matches || !e.target.closest('.grabber, .sheet-head') || e.target.closest('button')) return;
    y0 = e.clientY;
    dy = 0;
    d.style.transition = 'none';
    d.setPointerCapture?.(e.pointerId);
  });
  d.addEventListener('pointermove', (e) => {
    if (y0 == null) return;
    dy = Math.max(0, e.clientY - y0);
    d.style.transform = `translateY(${dy}px)`;
  });
  const end = () => {
    if (y0 == null) return;
    y0 = null;
    if (dy > 110) return closeSheet(d); // sigue bajando desde donde la soltaste
    d.style.transition = 'transform .25s cubic-bezier(.2, .8, .2, 1)';
    d.style.transform = '';
  };
  d.addEventListener('pointerup', end);
  d.addEventListener('pointercancel', end);
})(dlg);
dlg.addEventListener('cancel', (e) => {
  e.preventDefault();
  closeSheet();
});

const bumpOdometer = (v, value, date) => {
  if (value == null) return;
  if (value > (v.odometer ?? 0)) v.odometer = value;
  logOdo(v, value, date);
};

/**
 * Un dedazo en el kilometraje mueve todos los avisos. Compara con el último registro: si baja o sube más de 10,000 km,
 * devuelve la pregunta, y tocar el botón otra vez lo acepta. `known`: lo que ya traía el registro que se edita.
 */
function kmGuard(v, button = 'Guardar', known = null) {
  const prev = v?.odometer;
  const lastDate = (v?.odoLog || []).reduce((d, p) => (p.date > d ? p.date : d), '') || L.todayISO();
  let asked = known;
  let askedAt = -Infinity;
  return (value, date) => {
    if (!prev || value == null) return;
    if (value === asked && performance.now() - askedAt > 400) return; // dos toques seguidos no contestan la pregunta
    const diff = value - prev;
    // Un servicio de antes sí lleva menos kilómetros: hasta 1,000 por un viaje y 100 más por cada día que pasó.
    const days = date ? L.daysBetween(date, lastDate) : -1;
    if (diff <= 10000 && -diff <= (days < 0 ? 0 : 1000 + 100 * days)) return;
    asked = value;
    askedAt = performance.now();
    return `${km(value)} ${diff < 0 ? 'es menos que' : `son ${km(diff)} más que`} tu último registro (${km(prev)}). Revísalo; si está bien, toca «${button}» otra vez.`;
  };
}

function vehicleForm(v) {
  const d = IGNIS.VEHICLE;
  const askKm = kmGuard(v);
  openForm({
    title: v ? 'Mis datos' : 'Configura tu Ignis',
    icon: I.car,
    intro: v ? MODEL : 'Sólo necesitamos el kilometraje actual; lo demás ya viene listo.',
    submitLabel: v ? 'Guardar' : 'Comenzar',
    toastMsg: v ? 'Datos actualizados' : '¡Listo! Tu Ignis está configurado',
    fields: [
      { name: 'odometer', label: 'Kilometraje actual', type: 'number', required: true, value: v?.odometer, full: true, big: true, unit: 'km', placeholder: '0' },
      { name: 'name', label: 'Alias', required: true, value: v?.name ?? d.name },
      { name: 'plate', label: 'Placas', value: v?.plate, placeholder: 'Opcional' },
      { name: 'pressureFront', label: 'Presión delantera (psi)', type: 'stepper', step: 0.5, required: true, value: v?.pressureFront ?? d.pressureFront },
      { name: 'pressureRear', label: 'Presión trasera (psi)', type: 'stepper', step: 0.5, required: true, value: v?.pressureRear ?? d.pressureRear },
      { name: 'color', label: 'Color de tu Ignis', type: 'swatches', value: v?.color ?? PAINTS[0][0], full: true },
    ],
    onSubmit(values) {
      values.plate = values.plate.toUpperCase();
      if (v) {
        const ask = askKm(values.odometer);
        if (ask) return ask;
        if (values.odometer !== v.odometer) logOdo(v, values.odometer);
        return void Object.assign(v, values);
      }
      const nv = { id: uid(), tires: [], services: [], consumables: [], odoLog: [] };
      applyIgnisPreset(nv);
      state.vehicles = [Object.assign(nv, values)];
      logOdo(nv, values.odometer);
      location.hash = '#resumen';
    },
  });
}

/** Lo que has usado antes, primero: los servicios más repetidos y tus últimos talleres. */
function usualServices(v) {
  const times = (t) => v.services.filter((s) => s.type === t).length;
  return [...SERVICE_TYPES].sort((a, b) => times(b) - times(a));
}
function shopField(v, value) {
  const done = v.services.filter((s) => s.status === 'done' && s.shop).sort((a, b) => b.date.localeCompare(a.date));
  const shops = [...new Set(done.map((s) => s.shop))].slice(0, 4);
  return { name: 'shop', label: 'Taller', value, placeholder: 'Opcional', ...(shops.length && { chips: shops, chipIcon: I.pin }) };
}

function odometerForm(v) {
  const guess = L.estimateOdometer(v, rateOf(v), L.todayISO());
  const prev = v.odometer ?? 0;
  const askKm = kmGuard(v);
  openForm({
    title: 'Actualizar kilometraje',
    icon: I.gauge,
    intro: `Último registro: ${km(v.odometer)}`,
    toastMsg: 'Kilometraje actualizado',
    fields: [{ name: 'odometer', label: 'Lectura del odómetro', type: 'number', required: true, value: v.odometer, full: true, big: true, unit: 'km', hint: '&nbsp;',
      suggest: guess && { value: guess, label: `A tu ritmo irías en ≈ ${km(guess)}` } }],
    onSubmit(values) {
      const ask = askKm(values.odometer);
      if (ask) return ask;
      v.odometer = values.odometer;
      logOdo(v, values.odometer);
    },
    afterOpen(form) {
      const input = form.elements.odometer;
      const hint = form.querySelector('[data-hint="odometer"]');
      const upd = () => {
        const diff = Number(input.value) - prev;
        hint.className = `hint ${diff < 0 ? 'warn' : ''}`;
        hint.innerHTML = !input.value || !diff ? 'Escribe la lectura actual del tablero.'
          : diff > 0 ? `+${nf.format(diff)} km desde el último registro`
            : `${nf.format(diff)} km: es menor que el último registro`;
      };
      input.addEventListener('input', upd);
      upd();
      // En el teléfono, enfocar mientras la hoja sube la hace brincar: ahí se enfoca al tocar, con el número ya seleccionado.
      input.addEventListener('focus', () => requestAnimationFrame(() => input.select()));
      if (matchMedia('(pointer: fine)').matches) requestAnimationFrame(() => input.focus({ preventScroll: true }));
    },
  });
}

function tireForm(v, r) {
  const today = L.todayISO();
  openForm({
    title: r ? 'Editar lectura' : 'Registrar presión',
    icon: I.tire,
    intro: `Mide en frío · ${v.pressureFront} psi adelante · ${v.pressureRear} psi atrás`,
    toastMsg: r ? 'Lectura actualizada' : 'Presión registrada',
    layout: 'tires',
    fields: [
      { name: 'date', label: 'Fecha', type: 'date', required: true, value: r?.date ?? today, max: today, full: true },
      ...L.TIRES.map((t) => ({ name: t.key, area: t.key, label: t.label, type: 'stepper', step: 0.5, required: true, target: v[t.axle], value: r?.[t.key] ?? v[t.axle] })),
      { name: 'notes', label: 'Notas', type: 'textarea', value: r?.notes },
    ],
    onSubmit(values) {
      if (r) Object.assign(r, values);
      else v.tires.push({ id: uid(), ...values });
    },
    onDelete: r && (() => (v.tires = v.tires.filter((x) => x !== r))),
    deleteName: r && `la lectura del ${fdate(r.date)}`,
  });
}

/** Servicio realizado. Si `from` es un servicio programado, lo convierte en realizado. */
function serviceDoneForm(v, s, from) {
  const today = L.todayISO();
  const submitLabel = from ? 'Marcar como realizado' : 'Guardar';
  const askKm = kmGuard(v, submitLabel, s?.km);
  openForm({
    title: from ? 'Completar servicio' : s ? 'Editar servicio' : 'Registrar servicio',
    icon: I.wrench,
    toastMsg: from ? 'Servicio completado' : s ? 'Servicio actualizado' : 'Servicio registrado',
    submitLabel,
    fields: [
      { name: 'type', label: 'Servicio', required: true, value: s?.type ?? from?.type, chips: usualServices(v), full: true, placeholder: 'Elige o escribe' },
      { name: 'date', label: 'Fecha', type: 'date', required: true, value: s?.date ?? today, max: today },
      { name: 'km', label: 'Kilometraje', type: 'number', value: s?.km ?? v.odometer, unit: 'km' },
      { name: 'cost', label: 'Costo', type: 'number', full: v.services.some((x) => x.status === 'done' && x.shop), step: 0.01, value: s?.cost, unit: 'MXN', placeholder: '0.00' },
      shopField(v, s?.shop),
      { name: 'notes', label: 'Notas', type: 'textarea', value: s?.notes ?? from?.notes },
    ],
    onSubmit(values) {
      const ask = askKm(values.km, values.date);
      if (ask) return ask;
      const target = s || from;
      if (target) {
        Object.assign(target, values, { status: 'done' });
        delete target.dueDate;
        delete target.dueKm;
      } else v.services.push({ id: uid(), status: 'done', ...values });
      bumpOdometer(v, values.km, values.date);
    },
    onDelete: s && (() => (v.services = v.services.filter((x) => x !== s))),
    deleteName: s && `«${s.type}»`,
  });
}

function serviceScheduledForm(v, s) {
  openForm({
    title: s ? 'Editar programado' : 'Programar servicio',
    icon: I.calendar,
    intro: 'Te avisamos con lo que ocurra primero: fecha o kilometraje.',
    toastMsg: s ? 'Servicio actualizado' : 'Servicio programado',
    fields: [
      { name: 'type', label: 'Servicio', required: true, value: s?.type, chips: usualServices(v), full: true, placeholder: 'Elige o escribe' },
      { name: 'dueDate', label: 'Fecha', type: 'date', value: s?.dueDate },
      { name: 'dueKm', label: 'Al llegar a', type: 'number', value: s?.dueKm, unit: 'km' },
      { name: 'notes', label: 'Notas', type: 'textarea', value: s?.notes },
    ],
    onSubmit(values) {
      if (!values.dueDate && values.dueKm == null) return 'Indica una fecha o un kilometraje.';
      if (s) Object.assign(s, values);
      else v.services.push({ id: uid(), status: 'scheduled', ...values });
    },
    onDelete: s && (() => (v.services = v.services.filter((x) => x !== s))),
    deleteName: s && `«${s.type}»`,
  });
}

function consumableForm(v, c) {
  openForm({
    title: c ? c.name : 'Nuevo consumible',
    icon: c ? consIcon(c.name) : I.drop,
    intro: c ? 'Ajusta el intervalo o registra cuándo fue el último cambio.' : 'Intervalo por kilometraje, por tiempo o ambos.',
    toastMsg: c ? 'Consumible actualizado' : 'Consumible agregado',
    fields: [
      { name: 'name', label: 'Consumible', required: true, value: c?.name, full: true },
      { name: 'lastDate', label: 'Último cambio', type: 'date', value: c?.lastDate, max: L.todayISO() },
      { name: 'lastKm', label: 'A los', type: 'number', value: c?.lastKm, unit: 'km' },
      { name: 'intervalKm', label: 'Cada', type: 'number', min: 1, value: c?.intervalKm, unit: 'km' },
      { name: 'intervalMonths', label: 'Cada', type: 'number', min: 1, value: c?.intervalMonths, unit: 'meses' },
      { name: 'notes', label: 'Notas (marca, especificación…)', type: 'textarea', value: c?.notes },
    ],
    onSubmit(values) {
      if (!values.intervalKm && !values.intervalMonths) return 'Indica al menos un intervalo (km o meses).';
      if (c) Object.assign(c, values);
      else v.consumables.push({ id: uid(), ...values });
    },
    onDelete: c && (() => (v.consumables = v.consumables.filter((x) => x !== c))),
    deleteName: c && `«${c.name}»`,
  });
}

/** Registra el reemplazo: reinicia el contador y deja constancia en la bitácora. */
function replaceForm(v, c) {
  const today = L.todayISO();
  const submitLabel = 'Registrar reemplazo';
  const askKm = kmGuard(v, submitLabel);
  openForm({
    title: `Reemplazar ${c.name.toLowerCase()}`,
    icon: consIcon(c.name),
    submitLabel,
    intro: 'Reinicia el contador y lo anota en tu bitácora.',
    toastMsg: `${c.name}: contador reiniciado`,
    fields: [
      { name: 'date', label: 'Fecha', type: 'date', required: true, value: today, max: today },
      { name: 'km', label: 'Kilometraje', type: 'number', required: true, value: v.odometer, unit: 'km' },
      { name: 'cost', label: 'Costo', type: 'number', full: v.services.some((x) => x.status === 'done' && x.shop), step: 0.01, unit: 'MXN', placeholder: '0.00' },
      shopField(v),
      { name: 'notes', label: 'Notas', type: 'textarea' },
    ],
    onSubmit(values) {
      const ask = askKm(values.km, values.date);
      if (ask) return ask;
      c.lastDate = values.date;
      c.lastKm = values.km;
      v.services.push({ id: uid(), status: 'done', type: `Reemplazo: ${c.name}`, ...values });
      bumpOdometer(v, values.km, values.date);
    },
  });
}

// ───────────────────────── Copia en Google ─────────────────────────
const phoneName = () => {
  const ua = navigator.userAgent;
  const kind = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : 'Computadora';
  return `${kind} ${uid().slice(0, 4)}`;
};

/** "hoy, 10:42" · "ayer, 18:05" · "el 20 dic 2026, 09:12" */
function when(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hour = d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const days = L.daysBetween(L.todayISO(d), L.todayISO());
  return `${days <= 0 ? 'hoy' : days === 1 ? 'ayer' : `el ${fdate(L.todayISO(d))}`}, ${hour}`;
}

const describe = (v) => {
  const s = L.summary(v);
  return `${km(s.km)} y ${plural(s.services, 'servicio', 'servicios')}`;
};

/**
 * Primero se guarda en el teléfono y después se manda una copia completa a tu hoja (apps-script/Code.gs).
 * La dirección y la clave viven aparte de los datos: no salen en el respaldo ni están en el repositorio.
 */
const Google = (() => {
  const CFG = 'auto-mantenimiento:google';
  const OTHER = 'auto-mantenimiento:otra-copia'; // la que no elegiste, por si la necesitas
  // Con esto no se vuelve a intentar solo: hace falta que corrijas o decidas algo.
  const STOP = { clave: 'la clave no coincide', sin_clave: 'tu hoja no tiene clave', distinta: 'tu hoja tiene otra copia' };
  const EXPLAIN = {
    clave: 'La clave no coincide con la de tu hoja.',
    sin_clave: 'Tu hoja todavía no tiene clave. Ponla en su menú «Mi auto» y escríbela aquí.',
    distinta: 'Otro teléfono guardó una copia distinta en tu hoja.',
    ocupada: 'Tu hoja está ocupada. Intenta otra vez en un minuto.',
    grande: 'Tus datos ya no caben en la copia.',
    formato: 'Esa dirección no contestó como tu hoja. Intenta otra vez; si sigue, copia de nuevo la que termina en /exec.',
    red: 'Tu hoja no contestó. Revisa que la dirección termine en /exec y que el acceso sea «Cualquier persona».',
  };
  const FULL = 'Este teléfono ya no tiene espacio para guardar. No cambié nada.';
  const RETRY = [20e3, 60e3, 180e3, 600e3];
  const LATE_DAYS = 3;

  const read = (key) => {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  };
  const write = (key, value) => {
    try {
      if (value) localStorage.setItem(key, JSON.stringify(value));
      else localStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  };

  /** url, clave, telefono · base, id, envio, aparte: ver guardar_ en Code.gs · huella, fecha, aviso: lo último copiado · error · desde: cuándo empezó lo pendiente */
  let g = read(CFG);
  let running = null;
  let busy = false;
  let timer;
  let tries = 0;
  let shown = '';

  const mark = () => (vehicle() ? L.fingerprint(JSON.stringify(state)) : '');
  const pending = () => Boolean(g && vehicle() && mark() !== g.huella);
  const set = (values) => {
    Object.assign(g, values);
    write(CFG, g);
  };
  const explain = (error) => (error === 'red' && !navigator.onLine
    ? 'Sin internet. Conéctate y vuelve a intentar.'
    : EXPLAIN[error] || 'Tu hoja tuvo un problema. Intenta otra vez; si sigue, revisa que el código esté completo.');

  /** [tono, texto] de cómo va la copia. */
  function status() {
    if (!g) return ['brand', 'Sin conectar: tus datos viven solo en este teléfono'];
    if (busy) return ['brand', 'Buscando la copia de tu hoja…'];
    if (STOP[g.error]) return ['bad', `Detenida: ${STOP[g.error]}`];
    if (running) return ['brand', 'Copiando…'];
    if (pending()) return ['soon', `Cambios por subir${!navigator.onLine ? ' · sin internet' : !g.error ? '' : ['red', 'formato'].includes(g.error) ? ' · tu hoja no contestó' : ' · tu hoja tuvo un problema'}`];
    if (!g.fecha) return ['brand', 'Conectada: se llena cuando configures tu auto'];
    if (g.aviso) return ['soon', `Guardado ${when(g.fecha)}, pero las pestañas para leer no se actualizaron`];
    return ['ok', `Guardado en Google ${when(g.fecha)}`];
  }

  /** En Inicio solo avisa si te toca hacer algo o si lleva días sin copiarse. */
  function noticeText() {
    if (!g || !vehicle()) return '';
    if (STOP[g.error]) return `La copia en Google está detenida: ${STOP[g.error]}.`;
    const days = g.desde && pending() ? Math.floor((Date.now() - g.desde) / 864e5) : 0;
    return days >= LATE_DAYS ? `Hace ${days} días que no se copia nada a tu hoja de Google.` : '';
  }
  function notice() {
    shown = noticeText();
    return shown ? `<div class="banner">${I.alert}<span>${shown}</span><button class="btn small" data-action="google-fix">Revisar</button></div>` : '';
  }

  function paint() {
    const [tone, text] = status();
    document.querySelectorAll('[data-google]').forEach((el) => {
      if (el.textContent !== text) el.textContent = text;
    });
    document.querySelectorAll('[data-google-tone]').forEach((el) => {
      el.className = `${el.dataset.googleTone} ${tone}`;
    });
    paintGoogleSheet();
    if (noticeText() !== shown && currentTab()[0] === 'resumen' && !dlg.open && !confirmDlg.open) render();
  }

  async function ask(body, { url, clave }) {
    const stop = new AbortController();
    const limit = setTimeout(() => stop.abort(), 45e3);
    try {
      // La clave va en el cuerpo, nunca en la dirección. «text/plain» evita una pregunta previa que Google no contesta.
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, clave }), signal: stop.signal });
      const answer = JSON.parse(await res.text());
      return typeof answer?.ok === 'boolean' ? answer : { ok: false, error: 'formato' };
    } catch (e) {
      return { ok: false, error: e instanceof SyntaxError ? 'formato' : 'red' };
    } finally {
      clearTimeout(limit);
    }
  }

  async function upload() {
    const { url, clave } = g;
    const huella = mark();
    // El mismo nombre en cada intento: si se pierde la respuesta, repetir no crea otra copia.
    set({ id: g.id || uid(), envio: (g.envio || 0) + 1 });
    const { base, id, envio, telefono, aparte } = g;
    const v = vehicle();
    const r = await ask({ accion: 'guardar', base, id, envio, telefono, aparte, resumen: describe(v), datos: L.plainJSON(JSON.stringify(state)), tablas: L.sheetTables(v) }, g);
    if (g?.url !== url || g.clave !== clave) return true; // mientras tanto la desconectaste o cambiaste
    if (r.ok) {
      set({ base: r.id, id: null, huella, fecha: r.fecha, aviso: r.aviso || '', error: null, desde: mark() === huella ? null : Date.now(), aparte: !aparte && g.aparte });
      return true;
    }
    const stored = read(CFG);
    if (r.error === 'distinta' && stored?.url === url && stored.base !== base) { // la subió otra pestaña de este teléfono
      g = stored;
      return true;
    }
    set({ error: r.error });
    return false;
  }

  function send() {
    clearTimeout(timer);
    if (running || busy || !pending() || STOP[g.error] || !navigator.onLine) return paint();
    running = upload().catch(() => false).then((ok) => {
      running = null;
      tries = ok ? 0 : tries + 1;
      if (pending() && !STOP[g.error]) timer = setTimeout(send, ok ? 300 : RETRY[Math.min(tries, RETRY.length) - 1]);
      paint();
    });
    paint();
  }

  /** Al guardar, al volver a la app y al regresar la señal. */
  function schedule(ms = 1200) {
    clearTimeout(timer);
    tries = 0;
    if (g) {
      const left = pending();
      if (left !== Boolean(g.desde)) set({ desde: left ? Date.now() : null });
      if (left && !STOP[g.error]) timer = setTimeout(send, ms);
    }
    paint();
  }

  /**
   * Deja `data` en este teléfono, `other` como la copia de reserva y `config` como la conexión.
   * Todo o nada: si no hay espacio, queda como estaba.
   */
  function replace(data, other, config, msg, canUndo = false) {
    const before = { data: state, other: read(OTHER), g };
    if (!(write(OTHER, other) && write(KEY, data) && write(CFG, config))) {
      write(OTHER, before.other);
      write(KEY, before.data);
      write(CFG, before.g);
      return FULL;
    }
    const { base } = config;
    if (data !== state) ui.animate = true;
    state = data;
    g = config;
    const undo = () => {
      state = before.data;
      // Si en estos segundos ya se subió, tu hoja se queda con esa copia y la de antes va en otra fila.
      if (g) g = before.g && (g.base === base ? { ...before.g, id: g.id || before.g.id, envio: g.envio } : { ...g, aparte: true });
      write(CFG, g);
      write(OTHER, before.other);
      save();
      render();
      savedToast(g ? 'Se quedó lo que tenías' : 'Se quedó lo que tenías, sin conectar');
    };
    return { msg, undo: canUndo ? undo : null };
  }

  /**
   * Compara este teléfono con la hoja y los deja iguales. `choose`: enseña las dos copias aunque la de la hoja sea la última de este teléfono.
   * Contesta un texto si algo falló, false si cancelaste, o { msg, undo } si quedó bien.
   */
  async function match({ url, clave }, { choose = false, open = () => true } = {}) {
    busy = true; // que no se suba nada mientras se compara
    paint();
    try {
      await running;
      const r = await ask({ accion: 'leer' }, { url, clave });
      if (!open()) return false;
      if (!r.ok) return explain(r.error);
      const copy = r.copia;
      const theirs = (() => {
        try { return copy?.datos ? normalize(JSON.parse(copy.datos)) : null; } catch { return null; }
      })();
      const there = theirs?.vehicles[0];
      const here = vehicle();
      const link = (values) => ({ telefono: phoneName(), envio: 0, ...g, url, clave, id: null, error: null, aviso: '', ...values });
      if (!copy) return replace(state, read(OTHER), link({ base: null, huella: '', fecha: null }), here ? 'Conectada: tu primera copia va en camino' : 'Conectada: tu hoja está vacía');
      if (!there && !here) return 'La copia de tu hoja está dañada y no se puede recuperar.';
      if (!there) return replace(state, read(OTHER), link({ base: copy.id, huella: '', aparte: true }), 'Conectada: la copia de tu hoja estaba dañada y va una nueva');

      const fresh = { base: copy.id, huella: '', aparte: true }; // se sube lo de este teléfono, en otra fila
      const same = { base: copy.id, huella: L.fingerprint(JSON.stringify(theirs)), fecha: copy.fecha, aparte: false };
      if (mark() === same.huella) return replace(state, read(OTHER), link(copy.atrasada ? fresh : same), 'Tu teléfono y tu hoja tienen lo mismo');
      if (here && !choose && g && [g.base, g.id].includes(copy.id)) return replace(state, read(OTHER), link({ id: g.id }), 'Conectada: van tus cambios por subir');

      const from = `Se guardó ${when(copy.fecha)}, desde ${String(copy.telefono).split(' ')[0]}.${copy.atrasada ? ' La más reciente está dañada; esta es la anterior.' : ''}`;
      const pick = here
        ? await chooseCopy(here, there, from)
        : (await confirmSheet({ title: 'Recuperar tu auto', text: `En tu hoja hay ${describe(there)}. ${from}`, confirmLabel: 'Recuperar', icon: I.car })) && 'there';
      if (!pick || !open()) return false;
      if (pick === 'here') return replace(state, { fecha: copy.fecha, datos: theirs }, link(fresh), 'Se queda la de este teléfono');
      return replace(theirs, here ? { fecha: new Date().toISOString(), datos: state } : read(OTHER), link(copy.atrasada ? fresh : same), `Recuperé ${describe(there)}`, Boolean(here));
    } catch {
      return explain();
    } finally {
      busy = false;
      schedule();
    }
  }

  /** Cambia lo de este teléfono por la copia que no elegiste, y al revés. */
  function swap() {
    const theirs = normalize(read(OTHER)?.datos);
    if (!theirs?.vehicles.length) return FULL;
    return replace(theirs, { fecha: new Date().toISOString(), datos: state }, { ...g, aparte: true }, `Ahora tienes ${describe(theirs.vehicles[0])}`, true);
  }

  return {
    status, notice, paint, schedule, send, match, swap, pending,
    config: () => g,
    isBusy: () => busy,
    canSend: () => Boolean(!running && !busy && pending() && navigator.onLine),
    stopped: () => (g && STOP[g.error] ? g.error : ''),
    /** Qué pasó y cómo se arregla, si la última copia falló o quedó a medias. */
    why: () => (g?.error && pending() ? explain(g.error) : g?.aviso || ''),
    other: () => {
      const o = read(OTHER);
      const v = normalize(o?.datos)?.vehicles[0];
      return v ? { fecha: o.fecha, vehicle: v } : null;
    },
    /** La próxima copia va en otra fila: la que ya está en la hoja se conserva. */
    apart: () => g && set({ aparte: true }),
    off: () => {
      clearTimeout(timer);
      g = null;
      write(CFG, null);
      paint();
    },
    // Otra pestaña de este teléfono copió, conectó o desconectó.
    reload: (key) => {
      if (key !== CFG) return;
      g = read(CFG);
      paint();
    },
  };
})();

function chooseCopy(here, there, from) {
  return new Promise((resolve) => {
    const card = (value, title, v, extra = '') => {
      const { last } = L.summary(v);
      return `<button class="copy-card" value="${value}"><b>${title}</b><span>${describe(v)}</span><small>${last ? `Lo último que anotaste es del ${fdate(last)}.` : 'Sin registros.'} ${extra}</small></button>`;
    };
    confirmDlg.innerHTML = `<form method="dialog" class="confirm">
      <span class="confirm-ic soon">${I.cloud}</span>
      <h2>Elegir qué copia se queda</h2><p>Este teléfono y tu hoja no tienen lo mismo.</p>
      <div class="copies">${card('here', 'La de este teléfono', here)}${card('there', 'La de tu hoja', there, esc(from))}</div>
      <p>La otra queda guardada, por si la necesitas.</p>
      <button class="btn ghost wide" value="" autofocus>Cancelar</button></form>`;
    confirmDlg.addEventListener('close', () => resolve(confirmDlg.returnValue), { once: true });
    confirmDlg.returnValue = '';
    confirmDlg.showModal();
  });
}

const GOOGLE_STEPS = 'https://github.com/urouno/app-auto/blob/main/apps-script/LEEME.md';
const sheetIs = (el) => dlg.open && !dlg.classList.contains('closing') && dlg.contains(el);
const keyFails = () => ['clave', 'sin_clave'].includes(Google.stopped());

function googleForm() {
  const now = Google.config();
  openForm({
    title: !vehicle() ? 'Recuperar de Google' : now ? 'Cambiar dirección o clave' : 'Conectar con Google',
    icon: I.cloud,
    intro: keyFails() ? Google.why() : vehicle() ? 'Cada cambio que guardes se copia solo a tu hoja.' : 'Conecta tu hoja y te digo qué encontré.',
    submitLabel: 'Conectar',
    busyLabel: 'Conectando…',
    fields: [
      { name: 'url', label: 'Dirección de tu hoja', type: 'url', required: true, full: true, value: now?.url, placeholder: 'https://script.google.com/…', hint: 'La que termina en /exec.', attrs: 'inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false"' },
      { name: 'clave', label: 'Clave', type: 'password', required: true, full: true, hint: 'La que pusiste en el menú «Mi auto» de tu hoja.' },
    ],
    note: `<a class="btn link-btn" href="${GOOGLE_STEPS}" target="_blank" rel="noopener">${I.info}Pasos para crear la hoja</a>`,
    onSubmit({ url, clave }, form) {
      if (!/^https:\/\/script\.google\.com\/\S+\/exec$/.test(url)) return 'Pega la dirección completa: empieza con https://script.google.com/ y termina en /exec.';
      return Google.match({ url, clave }, { open: () => sheetIs(form) });
    },
  });
}

/** Cómo va la copia y lo que puedes hacer con ella. `fix`: empieza de una vez con lo que la detuvo. */
function googleSheet(fix = false) {
  if (!Google.config() || !vehicle() || (fix && keyFails())) return googleForm();
  dlg.innerHTML = `<div class="g-sheet">
    <div class="grabber" aria-hidden="true"></div>
    <header class="sheet-head"><span class="sheet-ic">${I.cloud}</span>
      <div><h2>Copia en Google</h2><p>Cada cambio que guardas se copia solo a tu hoja.</p></div>
      <button type="button" class="icon-btn" data-cancel aria-label="Cerrar">${I.x}</button></header>
    <div class="sheet-body"><p role="status" data-google data-google-tone="g-state"></p>
      <p class="error" role="alert" hidden></p><div data-google-actions></div></div></div>`;
  const box = dlg.querySelector('.g-sheet');
  const error = box.querySelector('.error');
  const done = (r) => {
    if (r?.msg) return finish(r.msg, r.undo);
    if (!r) return;
    error.innerHTML = `${I.alert}<span>${esc(r)}</span>`;
    error.hidden = false;
  };
  const run = {
    form: googleForm,
    send: Google.send,
    bring: async () => done(await Google.match(Google.config(), { choose: true, open: () => sheetIs(box) })),
    swap: () => done(Google.swap()),
    async off() {
      const left = Google.pending() ? ' Lo que falta por subir se queda solo aquí.' : '';
      if (!(await confirmSheet({ title: 'Desconectar tu hoja', text: `Este teléfono deja de mandar copias.${left} Tu hoja se queda como está y puedes volver a conectarla.`, confirmLabel: 'Desconectar', danger: true, icon: I.cloud }))) return;
      Google.off();
      closeSheet();
      render();
      toast('Hoja desconectada', I.cloud);
    },
  };
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-cancel]')) return closeSheet();
    const btn = e.target.closest('[data-g]');
    if (!btn || !sheetIs(box) || Google.isBusy()) return;
    error.hidden = true;
    run[btn.dataset.g]();
  });
  Google.paint();
  showSheet();
  if (fix && Google.stopped()) run.bring();
}

function paintGoogleSheet() {
  const box = dlg.querySelector('[data-google-actions]');
  if (!box || !Google.config()) return;
  const off = Google.isBusy() ? 'disabled' : '';
  const stopped = Google.stopped();
  const main = stopped === 'distinta' ? ['bring', 'Elegir qué copia se queda'] : stopped ? ['form', 'Escribir la clave'] : Google.canSend() && ['send', 'Copiar ahora'];
  const other = Google.other();
  const row = (g, icon, title, small, tone = 'brand') => `<li><button type="button" data-g="${g}" ${off}><span class="tile-ic ${tone}">${icon}</span><span><b>${title}</b><small>${small}</small></span>${I.chevron}</button></li>`;
  const why = Google.why();
  const html = `${why ? `<p class="note">${I.info}<span>${esc(why)}</span></p>` : ''}
    ${main ? `<button type="button" class="btn primary wide" data-g="${main[0]}" ${off}>${main[1]}</button>` : ''}
    <ul class="settings">
      ${stopped === 'distinta' ? '' : row('bring', I.download, 'Traer la copia de la hoja', 'Te enseño las dos y tú eliges')}
      ${other ? row('swap', I.refresh, 'Cambiar a la otra copia', `${describe(other.vehicle)} · del ${fdate(L.todayISO(new Date(other.fecha)))}`) : ''}
      ${row('form', I.edit, 'Cambiar dirección o clave', 'Si las cambiaste en tu hoja')}
      ${row('off', I.x, 'Desconectar', 'Tu hoja se queda como está', 'bad')}
    </ul>`;
  if (box.dataset.html === html) return;
  const focus = box.contains(document.activeElement) && document.activeElement.dataset.g;
  box.innerHTML = html;
  box.dataset.html = html;
  if (focus) (box.querySelector(`[data-g="${focus}"]`) || dlg.querySelector('[data-cancel]')).focus();
}

// ───────────────────────── Componentes de vista ─────────────────────────
function tireDiagram(v, reading) {
  const st = {};
  const pods = L.TIRES.map((t) => {
    st[t.key] = reading ? L.tireStatus(reading[t.key], v[t.axle]) : 'unknown';
    const diff = reading ? reading[t.key] - v[t.axle] : null;
    return `<div class="tp ${st[t.key]}" style="grid-area:${t.key}">
      <span class="tp-label">${t.label}</span>
      <span class="tp-value"><b>${reading ? esc(reading[t.key]) : '—'}</b><small>psi</small></span>
      <span class="tp-state">${reading ? `${TIRE_LABEL[st[t.key]]}${diff && st[t.key] !== 'ok' ? ` · ${diff > 0 ? '+' : ''}${nf.format(diff)}` : ''}` : 'Sin dato'}</span>
    </div>`;
  }).join('');
  return `<div class="tire-diagram">${pods}<div class="td-car">${carTop(st)}</div></div>`;
}

/** Mini gráfica de presión de una llanta con la banda correcta (±PRESSURE_OK). */
function sparkline(values, target) {
  const W = 150; const H = 64; const pad = 6;
  const lo = Math.min(target - L.PRESSURE_WARN - 1, ...values);
  const hi = Math.max(target + L.PRESSURE_WARN + 1, ...values);
  const y = (val) => pad + (H - pad * 2) * (1 - (val - lo) / (hi - lo));
  const x = (i) => (values.length === 1 ? W / 2 : pad + (i * (W - pad * 2)) / (values.length - 1));
  const pts = values.map((val, i) => `${x(i).toFixed(1)},${y(val).toFixed(1)}`);
  const band = `<rect class="sp-band" x="0" y="${y(target + L.PRESSURE_OK)}" width="${W}" height="${y(target - L.PRESSURE_OK) - y(target + L.PRESSURE_OK)}" rx="4"/>`;
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${band}
    <line class="sp-target" x1="0" x2="${W}" y1="${y(target)}" y2="${y(target)}"/>
    ${values.length > 1 ? `<polyline class="sp-line" points="${pts.join(' ')}"/>` : ''}
    ${values.map((val, i) => `<circle class="sp-dot ${L.tireStatus(val, target)}" cx="${x(i)}" cy="${y(val)}" r="${i === values.length - 1 ? 3.6 : 2.4}"/>`).join('')}
  </svg>`;
}

function alertList(v, today) {
  const items = L.dueItems(v, today);
  return [
    ...L.tireAlerts(v, today).map((a) => ({ ...a, icon: I.tire, action: 'tire-add' })),
    ...items.filter((i) => i.status === 'overdue' || i.status === 'soon').map((i) => ({
      level: i.status,
      title: i.kind === 'service' ? i.title : `Reemplazar ${i.title.toLowerCase()}`,
      detail: dueText(i),
      icon: i.kind === 'service' ? serviceIcon(i.title) : consIcon(i.title),
      action: i.kind === 'service' ? 'sched-done' : 'cons-replace',
      id: i.id,
    })),
  ].sort((a, b) => (a.level === 'overdue' ? 0 : 1) - (b.level === 'overdue' ? 0 : 1));
}

// ───────────────────────── Vistas ─────────────────────────
const HEALTH_TONE = { excellent: 'ok', good: 'ok', fair: 'soon', poor: 'overdue' };
const ALERTS_SHOWN = 3;
const alertRow = (a) => `<li><button class="alert-row ${a.level}" data-action="${a.action}" ${a.id ? `data-id="${a.id}"` : ''}>
  <span class="alert-ic">${a.icon}</span>
  <span class="alert-txt"><b>${esc(a.title)}</b><small>${esc(a.detail)}</small></span>
  <span class="chev">${I.chevron}</span></button></li>`;

/** De arriba a abajo: cómo está el auto, qué hacer ahora y qué viene. Lo demás vive en su sección. */
function viewResumen(v, today) {
  const items = L.dueItems(v, today);
  const alerts = alertList(v, today);
  const health = L.healthScore(v, today);
  const last = L.latestReading(v);
  const year = today.slice(0, 4);
  const spent = L.monthlySpend(v.services, year).reduce((a, b) => a + b, 0);
  const upcoming = items.filter((i) => i.status === 'ok').slice(0, 4);
  const guess = L.estimateOdometer(v, currentRate, today);
  const more = alerts.slice(ALERTS_SHOWN);
  const tires = {};
  for (const t of L.TIRES) tires[t.key] = last ? L.tireStatus(last[t.key], v[t.axle]) : 'unknown';
  const about = [v.name, v.plate, currentRate && `≈ ${nf.format(Math.round(currentRate * 30.4))} km/mes`].filter(Boolean).join(' · ');

  return `
    <section class="hero">
      <div class="hero-mid">
        <div class="hero-car">${CAR_SIDE}</div>
        ${ring(health.score / 100, { size: 84, stroke: 7, cls: `health-ring ${HEALTH_TONE[health.level]}`, inner: `<b>${health.score}</b><small>salud</small>` })}
      </div>
      <div><h1>${HEALTH_LABEL[health.level]}</h1><p class="page-sub">${esc(about)}</p></div>
    </section>

    <section class="card act">
      <button class="odo" data-action="odometer">
        <span class="odo-txt"><span><b>${nf.format(v.odometer ?? 0)}</b> km</span>${guess ? `<small>Hoy irías en ≈ ${km(guess)}</small>` : ''}</span>
        <span class="odo-cta">Actualizar ${I.chevron}</span>
      </button>
      <div class="quick">
        ${[['tire-add', I.tire, 'Presión'], ['svc-add', I.wrench, 'Servicio'], ['sched-add', I.calendar, 'Programar']]
          .map(([a, ic, l]) => `<button class="quick-btn" data-action="${a}">${ic}${l}</button>`).join('')}
      </div>
    </section>

    <div class="cols">
      <section class="card">
        <header class="card-head"><h2>Ahora</h2>${alerts.length ? `<span class="muted">${plural(alerts.length, 'pendiente', 'pendientes')}</span>` : ''}</header>
        ${alerts.length
          ? `<ul class="alerts">${alerts.slice(0, ALERTS_SHOWN).map(alertRow).join('')}</ul>
            ${more.length ? `<details class="more" data-more ${ui.moreOpen ? 'open' : ''}><summary>${more.length} más ${I.chevron}</summary><ul class="alerts">${more.map(alertRow).join('')}</ul></details>` : ''}`
          : empty(I.shield, 'Todo en orden', 'No hay nada pendiente.')}
        ${health.untracked ? `<a class="tip" href="#consumibles"><span>${plural(health.untracked, 'consumible', 'consumibles')} sin registro</span>${I.chevron}</a>` : ''}
      </section>

      ${upcoming.length ? `<section class="card">
        <header class="card-head"><h2>Lo que viene</h2><a class="link" href="#consumibles">Ver todo</a></header>
        <ul class="upcoming">${upcoming.map((i) => {
          const c = i.kind === 'consumable' ? v.consumables.find((x) => x.id === i.id) : null;
          const wear = c ? L.consumableWear(c, v.odometer, today) : null;
          return `<li>${ring(wear == null ? 0 : 1 - wear, { size: 40, stroke: 3, cls: i.status, inner: i.kind === 'service' ? serviceIcon(i.title) : consIcon(i.title) })}
            <span class="up-txt"><b>${esc(i.title)}</b><small>${esc(whenShort(i, today))}</small></span>
            <span class="up-left">${shortLeft(i)}</span></li>`;
        }).join('')}</ul></section>` : ''}
    </div>

    <section class="glance">
      <a class="card" href="#llantas"><h2>Llantas</h2>
        <span class="mini-tires"><span class="mini-car">${carTop(tires)}</span>${L.TIRES.map((t) => `<b class="${tires[t.key]}" style="grid-area:${t.key}" aria-label="${t.label}: ${last ? `${esc(last[t.key])} psi, ${TIRE_LABEL[tires[t.key]].toLowerCase()}` : 'sin dato'}">${last ? esc(last[t.key]) : '—'}</b>`).join('')}</span>
        <small class="muted">${last ? `psi · ${ago(last.date, today)}` : 'Sin lecturas'}</small></a>
      <a class="card" href="#bitacora"><h2>Gasto ${year}</h2>
        <b class="glance-num">${moneyShort(spent)}</b>
        <span class="mini-bars" aria-hidden="true">${(() => {
          const m = L.monthlySpend(v.services, year);
          const max = Math.max(...m, 1);
          return m.map((n) => `<i class="${n ? 'on' : ''}" style="--h:${n ? Math.max(12, (n / max) * 100) : 0}%"></i>`).join('');
        })()}</span></a>
    </section>`;
}

function viewLlantas(v, today) {
  const last = L.latestReading(v);
  const history = [...v.tires].reverse().sort((a, b) => b.date.localeCompare(a.date));
  const series = [...v.tires].sort((a, b) => a.date.localeCompare(b.date)).slice(-8);
  return `
    ${pageHead('Llantas', last ? `Medidas ${ago(last.date, today)}` : 'Aún no hay mediciones',
      `<button class="btn primary" data-action="tire-add">${I.plus}<span>Registrar</span></button>`)}
    <section class="card">
      ${tireDiagram(v, last)}
      <p class="muted center">Ideal: <b>${esc(v.pressureFront)}</b> adelante · <b>${esc(v.pressureRear)}</b> atrás · cada ${L.PRESSURE_CHECK_DAYS} días</p>
    </section>
    ${series.length > 1 ? `<section class="card">
      <header class="card-head"><h2>Tendencia</h2><span class="muted">Últimas ${series.length} lecturas</span></header>
      <div class="sparks">${L.TIRES.map((t) => {
        const vals = series.map((r) => r[t.key]).filter((x) => x != null);
        const lastVal = vals[vals.length - 1];
        return `<div class="spark-card ${L.tireStatus(lastVal, v[t.axle])}">
          <div class="spark-head"><small>${t.label}</small><b>${esc(lastVal)}</b></div>${sparkline(vals, v[t.axle])}</div>`;
      }).join('')}</div>
      <p class="muted small">Verde: hasta ±${L.PRESSURE_OK} psi de lo ideal (la franja). Ámbar: hasta ±${L.PRESSURE_WARN}. Rojo: más.</p>
    </section>` : ''}
    <section class="card">
      <header class="card-head"><h2>Historial</h2><span class="muted">${plural(history.length, 'lectura', 'lecturas')}</span></header>
      ${history.length ? `<ul class="history">${history.map((r) => `<li><button class="hist-row" data-action="tire-edit" data-id="${r.id}">
          <span class="hist-date"><b>${fdateShort(r.date)}</b><small>${r.date.slice(0, 4)}</small></span>
          <span class="hist-vals">${L.TIRES.map((t) => `<span class="pv ${L.tireStatus(r[t.key], v[t.axle])}"><small>${TIRE_SHORT[t.key]}</small>${esc(r[t.key])}</span>`).join('')}</span>
          <span class="chev">${I.chevron}</span></button>
          ${r.notes ? `<p class="hist-note">${esc(r.notes)}</p>` : ''}</li>`).join('')}</ul>`
        : empty(I.tire, 'Sin lecturas', 'Registra la presión de tus llantas en frío para empezar a ver su tendencia.', `<button class="btn primary" data-action="tire-add">${I.plus}Primera lectura</button>`)}
    </section>`;
}

const CATEGORIES = [
  ['motor', 'Motor y aceite', ['aceite', 'agencia', 'filtro', 'bujía', 'anticongelante', 'refrigerante', 'cvt'], 'var(--cat-1)'],
  ['llantas', 'Llantas', ['llanta', 'alineación', 'balanceo', 'rotación'], 'var(--cat-2)'],
  ['frenos', 'Frenos y suspensión', ['freno', 'balata', 'pastilla', 'suspensión'], 'var(--cat-3)'],
  ['tramites', 'Trámites', ['verificación', 'tenencia', 'refrendo', 'seguro', 'placa'], 'var(--cat-4)'],
  ['cuidado', 'Cuidado y otros', [], 'var(--cat-5)'],
];
function categoryOf(type) {
  const t = String(type || '').toLowerCase();
  return CATEGORIES.find(([, , keys]) => keys.some((k) => t.includes(k))) || CATEGORIES[CATEGORIES.length - 1];
}

function spendBreakdown(services, year) {
  const totals = new Map();
  for (const s of services) {
    if (s.status !== 'done' || !s.cost || !s.date.startsWith(year)) continue;
    const cat = categoryOf(s.type);
    totals.set(cat, (totals.get(cat) || 0) + s.cost);
  }
  const rows = [...totals].sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((a, [, n]) => a + n, 0);
  if (!total) return '';
  return `<details class="breakdown">
    <summary><span>Por categoría</span>${I.chevron}<span class="stack" role="img" aria-label="Gasto por categoría">${rows.map(([c, n]) => `<i style="flex:${n};background:${c[3]}"></i>`).join('')}</span></summary>
    <ul>${rows.map(([c, n]) => `<li><i style="background:${c[3]}"></i><span>${c[1]}</span><b>${moneyShort(n)}</b><small>${Math.round((n / total) * 100)}%</small></li>`).join('')}</ul>
  </details>`;
}

function viewBitacora(v, today) {
  const scheduled = L.dueItems(v, today).filter((i) => i.kind === 'service');
  const done = v.services.filter((s) => s.status === 'done').reverse().sort((a, b) => b.date.localeCompare(a.date));
  const year = today.slice(0, 4);
  const months = L.monthlySpend(v.services, year);
  const spent = months.reduce((a, b) => a + b, 0);
  const max = Math.max(...months, 1);
  const curMonth = Number(today.slice(5, 7)) - 1;
  const countYear = done.filter((s) => s.date.startsWith(year)).length;
  const MONTHS = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  const byYear = done.reduce((acc, s) => ((acc[s.date.slice(0, 4)] ||= []).push(s), acc), {});

  return `
    ${pageHead('Bitácora', `${plural(done.length, 'servicio registrado', 'servicios registrados')}`,
      `<button class="btn primary" data-action="svc-add">${I.plus}<span>Registrar</span></button>`)}
    <section class="card">
      <header class="card-head"><h2>Programados</h2><button class="btn ghost small" data-action="sched-add">${I.calendar}Programar</button></header>
      ${scheduled.length ? `<ul class="sched">${scheduled.map((i) => `<li class="sched-item ${i.status}">
          <button class="sched-main" data-action="sched-edit" data-id="${i.id}">
            <span class="tile-ic ${i.status}">${serviceIcon(i.title)}</span>
            <span class="sched-txt"><b>${esc(i.title)}</b><small>${i.status === 'overdue' ? 'Vencido · ' : ''}${esc(dueWhen(i))}</small></span>
            <span class="up-left ${i.status}">${shortLeft(i)}</span>
          </button>
          <button class="btn small ${i.status === 'ok' ? 'ghost' : 'primary'}" data-action="sched-done" data-id="${i.id}">${I.check}Realizado</button></li>`).join('')}</ul>`
        : empty(I.calendar, 'Nada programado', 'Programa la verificación, el próximo servicio o lo que necesites recordar.')}
    </section>

    <section class="card spend">
      <div class="spend-top">
        <div><small class="muted">Gasto en ${year}</small><b class="spend-total">${money(spent) || '$0.00'}</b></div>
        <div class="spend-meta"><span><b>${countYear}</b> servicios</span>${countYear ? `<span><b>${moneyShort(spent / countYear)}</b> promedio</span>` : ''}</div>
      </div>
      <div class="bars" role="img" aria-label="Gasto mensual de ${year}">
        ${months.map((m, i) => `<div class="bar-col ${i === curMonth ? 'current' : ''} ${i > curMonth ? 'future' : ''}" title="${money(m)}">
          <span class="bar-fill" style="--h:${m ? Math.max(6, (m / max) * 100) : 0}%"></span><small>${MONTHS[i]}</small></div>`).join('')}
      </div>
      ${spendBreakdown(v.services, year)}
    </section>

    <section class="card">
      <header class="card-head"><h2>Historial</h2></header>
      ${done.length ? Object.keys(byYear).sort().reverse().map((y) => `
        <div class="tl-year"><span>${y}</span><small>${money(byYear[y].reduce((a, s) => a + (s.cost || 0), 0))}</small></div>
        <ol class="timeline">${byYear[y].map((s) => `<li>
          <span class="tl-dot">${serviceIcon(s.type)}</span>
          <button class="tl-card" data-action="svc-edit" data-id="${s.id}">
            <span class="tl-txt"><b>${esc(s.type)}</b>
              <small>${fdate(s.date)}${s.km != null ? ` · ${km(s.km)}` : ''}</small>
              ${s.shop ? `<small class="tl-shop">${I.pin}${esc(s.shop)}</small>` : ''}
              ${s.notes ? `<small class="tl-note">${esc(s.notes)}</small>` : ''}</span>
            ${s.cost != null ? `<span class="amount">${money(s.cost)}</span>` : ''}
          </button></li>`).join('')}</ol>`).join('')
        : empty(I.log, 'Tu bitácora está vacía', 'Registra cada visita al taller para llevar el historial y el gasto de tu Ignis.', `<button class="btn primary" data-action="svc-add">${I.plus}Registrar servicio</button>`)}
    </section>`;
}

function viewConsumibles(v, today) {
  const items = L.dueItems(v, today).filter((i) => i.kind === 'consumable');
  const counts = items.reduce((acc, i) => ((acc[i.status] = (acc[i.status] || 0) + 1), acc), {});
  const filters = [['all', 'Todos', items.length], ['overdue', 'Vencidos', counts.overdue], ['soon', 'Próximos', counts.soon], ['ok', 'Al día', counts.ok], ['unknown', 'Sin registro', counts.unknown]]
    .filter(([id, , n]) => id === 'all' || n);
  if (!filters.some(([id]) => id === ui.consFilter)) ui.consFilter = 'all';
  const shown = items.filter((i) => ui.consFilter === 'all' || i.status === ui.consFilter);
  const okShare = items.length ? (counts.ok || 0) / items.length : 0;

  // Lo que comparten la tarjeta y el renglón abierto.
  const consParts = (i) => {
    const c = v.consumables.find((x) => x.id === i.id);
    const wear = L.consumableWear(c, v.odometer, today);
    const life = wear == null ? null : Math.max(0, 1 - wear);
    const every = [c.intervalKm && km(c.intervalKm), c.intervalMonths && plural(c.intervalMonths, 'mes', 'meses')].filter(Boolean).join(' / ');
    const lastTxt = c.lastDate || c.lastKm != null ? [c.lastDate && fdate(c.lastDate), c.lastKm != null && km(c.lastKm)].filter(Boolean).join(' · ') : '';
    const unknown = i.status === 'unknown';
    return {
      c,
      life,
      edit: `<button class="icon-btn" data-action="cons-edit" data-id="${c.id}" aria-label="Editar ${esc(c.name)}">${I.edit}</button>`,
      info: `${unknown ? `<p class="cons-left muted">¿Cuándo fue el último cambio?</p>`
        : `<p class="cons-left">${i.status === 'overdue' ? 'Vencido · ' : 'Faltan '}<b>${shortLeft(i)}</b>${life != null ? `<span class="life">${Math.round(life * 100)}% de vida</span>` : ''}</p>`}
        <dl class="cons-meta">
          <div><dt>Intervalo</dt><dd>${esc(every)}</dd></div>
          <div><dt>${unknown ? 'Último' : 'Próximo'}</dt><dd>${unknown ? 'Sin registro' : esc(dueWhen(i).replace(/^a los /, '').replace(/^el /, ''))}</dd></div>
          ${kmEta(i, today) ? `<div class="eta"><dt>A tu ritmo</dt><dd>${I.trend}≈ ${kmEta(i, today)}</dd></div>` : ''}
          ${lastTxt ? `<div><dt>Último cambio</dt><dd>${esc(lastTxt)}</dd></div>` : ''}
        </dl>
        ${c.notes ? `<p class="cons-notes">${esc(c.notes)}</p>` : ''}`,
      main: unknown
        ? `<button class="btn ghost wide" data-action="cons-edit" data-id="${c.id}">${I.calendar}Registrar último cambio</button>`
        : `<button class="btn ${i.status === 'ok' ? 'ghost' : 'primary'} wide" data-action="cons-replace" data-id="${c.id}">${I.refresh}Registrar reemplazo</button>`,
    };
  };
  const consRow = (i) => {
    const p = consParts(i);
    const now = i.status === 'overdue' || i.status === 'soon';
    return `<div class="cons-line ${now ? 'now' : ''}"><details class="cons-row ${i.status}" data-cons="${p.c.id}" ${ui.consOpen.has(p.c.id) ? 'open' : ''}>
        <summary>${ring(p.life, { size: 44, stroke: 4, cls: i.status, inner: consIcon(p.c.name) })}
          <span class="up-txt"><b>${esc(p.c.name)}</b>${i.status === 'unknown' ? '' : `<small>${esc(whenShort(i, today))}</small>`}</span>
          ${i.status === 'unknown' ? '' : `<span class="up-left">${shortLeft(i)}</span>`}${I.chevron}</summary>
        <div class="cons-more">${p.info}<div class="cons-actions">${p.main}${p.edit}</div></div>
      </details>${now ? `<button class="icon-btn done" data-action="cons-replace" data-id="${p.c.id}" aria-label="Registrar reemplazo: ${esc(p.c.name)}">${I.check}</button>` : ''}</div>`;
  };
  // Todo en renglones que se abren al tocar; lo urgente va primero y trae a la mano su botón de reemplazo.
  const groups = [['Por atender', ['overdue', 'soon']], [STATUS_LABEL.ok, ['ok']], [STATUS_LABEL.unknown, ['unknown']]]
    .map(([label, st]) => [label, shown.filter((i) => st.includes(i.status))]).filter(([, l]) => l.length)
    .map(([label, l]) => `<section class="card cons-list"><header class="card-head"><h2>${label}</h2><span class="muted">${l.length}</span></header>${l.map(consRow).join('')}</section>`);

  return `
    ${pageHead('Consumibles', `${plural(counts.ok || 0, 'al día', 'al día')} de ${items.length}`,
      `<button class="btn ghost" data-action="cons-add">${I.plus}<span>Agregar</span></button>`)}
    <section class="seg-overview">
      <div class="seg-bar" role="img" aria-label="${Math.round(okShare * 100)}% al día">
        ${['overdue', 'soon', 'ok', 'unknown'].map((s) => counts[s] ? `<i class="${s}" style="flex:${counts[s]}"></i>` : '').join('')}
      </div>
      <div class="filters" role="tablist">${filters.map(([id, label, n]) => `<button role="tab" class="filter ${id} ${ui.consFilter === id ? 'active' : ''}"
        aria-selected="${ui.consFilter === id}" data-action="filter" data-id="${id}">${id !== 'all' ? '<i></i>' : ''}${label}<span>${n}</span></button>`).join('')}</div>
    </section>
    ${shown.length ? groups.join('')
    : `<section class="card">${empty(I.drop, 'Sin consumibles', 'Agrega el primero para llevar su control.')}</section>`}`;
}

const refMark = (ref) => (ref ? '<sup class="ref" title="Dato de referencia: confírmalo">*</sup>' : '');
const HIGHLIGHTS = [
  ['82', 'hp', 'Potencia'], ['113', 'Nm', 'Torque'], ['20.9', 'km/L', 'Rendimiento'],
  ['32', 'L', 'Tanque'], ['895', 'kg', 'Peso'], ['271', 'L', 'Cajuela'],
];
const FLUID_ICON = [I.oil, I.gear, I.thermo, I.zap, I.battery, I.wiper];
const THEME_LABEL = { auto: 'Automático', light: 'Claro', dark: 'Oscuro' };

function viewFicha(v) {
  const [copyTone, copyText] = Google.status();
  return `
    <section class="spec-hero">
      <div><h1>Suzuki Ignis</h1><p class="page-sub">2020 · GLX · CVT · 1.2 L</p></div>
      <div class="spec-car">${CAR_SIDE}</div>
    </section>
    <section class="highlights">${HIGHLIGHTS.map(([val, unit, label]) => `<div class="hl">
      <b>${val}<small>${unit}</small></b><span>${label}</span></div>`).join('')}</section>

    <section class="card">
      <div class="accordion">
        <details><summary><span>Líquidos y refacciones</span>${I.chevron}</summary>
          <ul class="fluids">${IGNIS.FLUIDS.map(([k, val, ref], i) => `<li>${FLUID_ICON[i] || I.drop}
            <div><b>${k}${refMark(ref)}</b><p>${val}</p></div></li>`).join('')}</ul></details>
        ${IGNIS.SPECS.map(([group, rows]) => `<details>
        <summary><span>${group}</span>${I.chevron}</summary>
        <dl class="specs">${rows.map(([k, val, ref]) => `<div><dt>${k}</dt><dd>${val}${refMark(ref)}</dd></div>`).join('')}</dl>
      </details>`).join('')}</div>
      <p class="muted small"><b class="ref">*</b> Dato de referencia: confírmalo con el manual, la etiqueta de la puerta o tu agencia.</p>
    </section>

    <section class="card">
      <header class="card-head"><h2>Bajo el cofre</h2><span class="muted">Toca un punto</span></header>
      <div class="bay"><img src="icons/motor.webp" alt="Motor del Suzuki Ignis con siete puntos de revisión numerados" loading="lazy" width="1280" height="720">
        ${IGNIS.ENGINE_BAY.map((p, i) => `<button class="pin" style="left:${p.x}%;top:${p.y}%" data-action="pin" data-id="${i}" aria-label="${esc(p.title)}">${i + 1}</button>`).join('')}
        <span class="bay-tag">${I.flag}Frente del auto ↓</span></div>
      <div class="guide">${IGNIS.ENGINE_BAY.map((p, i) => `<details id="pin-${i}" data-pin="${i}"><summary><span class="pin static">${i + 1}</span><b>${p.title}</b>${I.chevron}</summary>
        <small>${p.where}</small><p>${p.text}</p></details>`).join('')}</div>
      <p class="note">${I.info}<span>${IGNIS.ENGINE_BAY_NOTE}</span></p>
    </section>

    <section class="card">
      <header class="card-head"><h2>Ajustes</h2></header>
      <ul class="settings">
        <li><button data-action="veh-edit"><span class="tile-ic brand">${I.user}</span><span><b>Mis datos</b><small>${esc(v.name)}${v.plate ? ` · ${esc(v.plate)}` : ''} · presión recomendada</small></span>${I.chevron}</button></li>
        <li><button data-action="theme"><span class="tile-ic brand">${I.contrast}</span><span><b>Apariencia</b><small>${THEME_LABEL[theme()]}</small></span>${I.chevron}</button></li>
        <li><button data-action="google"><span data-google-tone="tile-ic" class="tile-ic ${copyTone}">${I.cloud}</span><span><b>Copia en Google</b><small data-google>${copyText}</small></span>${I.chevron}</button></li>
        <li><button data-action="export"><span class="tile-ic brand">${I.download}</span><span><b>Exportar respaldo</b><small>Descarga un archivo con todos tus datos</small></span>${I.chevron}</button></li>
        <li><button data-action="import"><span class="tile-ic brand">${I.upload}</span><span><b>Importar respaldo</b><small>Restaura desde un archivo</small></span>${I.chevron}</button></li>
        <li><button data-action="preset"><span class="tile-ic soon">${I.refresh}</span><span><b>Restablecer valores del Ignis</b><small>Presiones e intervalos de fábrica</small></span>${I.chevron}</button></li>
      </ul>
      <p class="privacy">${I.shield}${Google.config() ? 'Tus datos se guardan en este dispositivo y en tu hoja de Google.' : 'Tus datos se guardan sólo en este dispositivo. Sin cuentas, funciona sin conexión.'}</p>
    </section>`;
}

function viewWelcome() {
  return `<section class="welcome">
    <div class="welcome-art">${CAR_SIDE}</div>
    <h1>Tu Ignis, siempre a punto.</h1>
    <p class="welcome-lead">Presión de llantas, servicios y consumibles ya configurados para tu auto. Sólo falta el kilometraje.</p>
    <ul class="features">
      <li><span class="tile-ic brand">${I.tire}</span><div><b>Presión al instante</b><small>Diagrama de las cuatro llantas y su tendencia</small></div></li>
      <li><span class="tile-ic brand">${I.clock}</span><div><b>Recordatorios inteligentes</b><small>Por kilometraje o fecha, lo que ocurra primero</small></div></li>
      <li><span class="tile-ic brand">${I.hood}</span><div><b>Guía bajo el cofre</b><small>Ficha técnica, líquidos y puntos de revisión</small></div></li>
    </ul>
    <button class="btn primary xl" data-action="veh-add">Empezar ${I.chevron}</button>
    <div class="welcome-links"><button class="btn link-btn" data-action="google">${I.cloud}Recuperar de Google</button>
    <button class="btn link-btn" data-action="import">${I.upload}Tengo un respaldo</button></div>
    <p class="privacy">${I.shield}Privado: sin cuentas, tus datos se quedan en tu dispositivo.</p>
  </section>`;
}

// ───────────────────────── Tema ─────────────────────────
const theme = () => localStorage.getItem(THEME_KEY) || 'auto';
function applyTheme() {
  const t = theme();
  if (t === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  const btn = document.getElementById('theme-btn');
  if (btn) {
    btn.innerHTML = { auto: I.contrast, light: I.sun, dark: I.moon }[t];
    btn.setAttribute('aria-label', `Tema: ${THEME_LABEL[t]}`);
  }
}
function cycleTheme() {
  const next = { auto: 'light', light: 'dark', dark: 'auto' }[theme()];
  try { localStorage.setItem(THEME_KEY, next); } catch { /* sin almacenamiento */ }
  applyTheme();
  if (currentTab()[0] === 'ficha') render();
  toast(`Tema: ${THEME_LABEL[next]}`, { auto: I.contrast, light: I.sun, dark: I.moon }[next]);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

// ───────────────────────── Render y navegación ─────────────────────────
const TABS = [
  ['resumen', 'Inicio', I.home, viewResumen],
  ['llantas', 'Llantas', I.tire, viewLlantas],
  ['bitacora', 'Bitácora', I.log, viewBitacora],
  ['consumibles', 'Consumibles', I.drop, viewConsumibles],
  ['ficha', 'Mi auto', I.car, viewFicha],
];
const currentTab = () => TABS.find((t) => t[0] === location.hash.slice(1)) || TABS[0];

const app = document.getElementById('app');
const nav = document.getElementById('nav');
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let paintTimer;
/** En la bienvenida, el auto va mostrando los colores disponibles. */
function cyclePaint(el) {
  clearInterval(paintTimer);
  if (!el || reduceMotion()) return;
  let i = 0;
  paintTimer = setInterval(() => {
    if (!el.isConnected) return clearInterval(paintTimer);
    i = (i + 1) % PAINTS.length;
    el.style.setProperty('--paint', PAINTS[i][2]);
  }, 2200);
}

function render() {
  const v = vehicle();
  const today = L.todayISO();
  const warn = saveFailed ? `<p class="banner">${I.alert}No se pudo guardar en este navegador (almacenamiento bloqueado o lleno). Exporta un respaldo.</p>` : '';
  document.body.classList.toggle('onboarding', !v);
  if (!v) {
    document.documentElement.style.removeProperty('--paint');
    nav.innerHTML = '';
    app.innerHTML = warn + viewWelcome();
    cyclePaint(app.querySelector('.welcome-art'));
    return;
  }
  currentRate = rateOf(v);
  document.documentElement.style.setProperty('--paint', paintOf(v)[2]);
  const tab = currentTab();
  const pending = alertList(v, today).length;
  paintNav(tab[0], pending);
  const filters = app.querySelector('.filters')?.scrollLeft || 0;
  app.innerHTML = warn + (tab[0] === 'resumen' ? Google.notice() : '') + tab[3](v, today);
  if (filters && app.querySelector('.filters')) app.querySelector('.filters').scrollLeft = filters;
  if (ui.animate) {
    ui.animate = false;
    // Un solo fundido corto y sin desplazar nada: varias animaciones a la vez tiemblan en el teléfono.
    if (!reduceMotion()) app.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
  }
}

/** La barra se crea una vez; después solo cambia lo marcado y el número, para que no parpadee. */
function paintNav(current, pending) {
  if (!nav.children.length) {
    nav.innerHTML = TABS.map(([id, label, icon]) => `<a href="#${id}"><span class="tab-ic">${icon}${id === 'resumen' ? '<span class="dot" hidden></span>' : ''}</span>
      <span class="tab-label">${label}</span></a>`).join('');
  }
  for (const a of nav.children) {
    if (a.hash === `#${current}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  const dot = nav.querySelector('.dot');
  dot.hidden = !pending;
  dot.textContent = pending;
  dot.setAttribute('aria-label', plural(pending, 'pendiente', 'pendientes'));
}

function navigate() {
  ui.animate = true;
  ui.consOpen.clear();
  render();
  scrollTo(0, 0);
}

function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `auto-mantenimiento-${L.todayISO()}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Respaldo descargado', I.download);
}

function importData() {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'application/json,.json' });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    let data = null;
    try {
      data = normalize(JSON.parse(await file.text()));
    } catch { /* se informa abajo */ }
    if (!data) return toast('El archivo no es un respaldo válido', I.alert, 'bad');
    if (vehicle() && !(await confirmSheet({ title: '¿Reemplazar tus datos?', text: 'Importar reemplazará todos los datos actuales por los del respaldo.', confirmLabel: 'Importar', danger: true, icon: I.upload }))) return;
    state = data;
    Google.apart(); // la copia de antes de importar se queda en la hoja
    save();
    ui.animate = true;
    render();
    savedToast('Respaldo importado', I.upload);
  });
  input.click();
}

/** Desde la foto, un punto a la vez: abre su explicación y cierra las demás. La marca en la foto sigue a lo que esté abierto. */
function highlightPin(i) {
  app.querySelectorAll('[data-pin]').forEach((el) => { el.open = el.dataset.pin === String(i); });
  return app.querySelector(`#pin-${i}`);
}

const ACTIONS = {
  'veh-add': () => vehicleForm(),
  'veh-edit': (v) => vehicleForm(v),
  preset: async (v) => {
    if (!(await confirmSheet({ title: '¿Restablecer valores?', text: 'La presión recomendada y los intervalos vuelven a los del Ignis. Tu historial y las fechas de los últimos cambios se conservan.', confirmLabel: 'Restablecer', icon: I.refresh }))) return;
    applyIgnisPreset(v);
    save();
    render();
    savedToast('Valores del Ignis restablecidos', I.refresh);
  },
  odometer: (v) => odometerForm(v),
  'tire-add': (v) => tireForm(v),
  'tire-edit': (v, id) => tireForm(v, v.tires.find((x) => x.id === id)),
  'svc-add': (v) => serviceDoneForm(v),
  'svc-edit': (v, id) => serviceDoneForm(v, v.services.find((x) => x.id === id)),
  'sched-add': (v) => serviceScheduledForm(v),
  'sched-edit': (v, id) => serviceScheduledForm(v, v.services.find((x) => x.id === id)),
  'sched-done': (v, id) => serviceDoneForm(v, null, v.services.find((x) => x.id === id)),
  'cons-add': (v) => consumableForm(v),
  'cons-edit': (v, id) => consumableForm(v, v.consumables.find((x) => x.id === id)),
  'cons-replace': (v, id) => replaceForm(v, v.consumables.find((x) => x.id === id)),
  filter: (v, id) => {
    ui.consFilter = id;
    render();
  },
  pin: (v, id) => highlightPin(id)?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'nearest' }),
  theme: cycleTheme,
  google: () => googleSheet(),
  'google-fix': () => googleSheet(true),
  export: exportData,
  import: importData,
};

app.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (btn) ACTIONS[btn.dataset.action]?.(vehicle(), btn.dataset.id, btn);
});
// Renglones abiertos de Consumibles: siguen abiertos al guardar o filtrar.
app.addEventListener('toggle', (e) => {
  const id = e.target.dataset.cons;
  const pin = e.target.dataset.pin;
  if (pin) app.querySelector(`.pin[data-id="${pin}"]`)?.classList.toggle('active', e.target.open);
  if ('more' in e.target.dataset) ui.moreOpen = e.target.open;
  if (id) ui.consOpen[e.target.open ? 'add' : 'delete'](id);
}, true);
document.getElementById('theme-btn').addEventListener('click', cycleTheme);
addEventListener('hashchange', navigate);
addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 8), { passive: true });
// Otra pestaña modificó los datos: recargar para no sobrescribirlos.
addEventListener('storage', (e) => {
  if (e.key === KEY && !dlg.open) {
    state = load();
    render();
  }
  Google.reload(e.key);
});

// Sin internet la app funciona igual; el encabezado lo dice para que se sepa que lo anotado sí se guarda.
function showNet() {
  const el = document.getElementById('net');
  if (el) el.textContent = navigator.onLine ? '' : 'Sin internet · se guarda aquí';
}
addEventListener('online', showNet);
addEventListener('offline', showNet);
document.addEventListener('visibilitychange', showNet); // al volver a la app
addEventListener('online', () => Google.schedule(0));
addEventListener('offline', () => Google.paint());
document.addEventListener('visibilitychange', () => (document.hidden ? Google.send() : Google.schedule(500)));

applyTheme();
render();
showNet();
Google.schedule();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const anterior = navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (anterior) toast('Hay una versión nueva', I.check, 'ok', () => location.reload(), 'Actualizar');
  });
}
