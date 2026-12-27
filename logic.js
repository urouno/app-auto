// Lógica pura (sin DOM) para poder probarla con `node --test`.

export const SOON_KM = 1000; // "próximo" si faltan ≤ 1000 km
export const SOON_DAYS = 30; // "próximo" si faltan ≤ 30 días
export const PRESSURE_CHECK_DAYS = 30; // revisar presión al menos cada 30 días
export const PRESSURE_OK = 2; // ± psi considerado correcto
export const PRESSURE_WARN = 5; // ± psi antes de considerarse crítico
const KM_PER_DAY = 40; // sólo para ordenar por urgencia km vs. días

const parse = (iso) => iso.split('-').map(Number);
const pad = (n) => String(n).padStart(2, '0');

export function todayISO(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Días de `a` a `b` (positivo si `b` es posterior). */
export function daysBetween(a, b) {
  const [ay, am, ad] = parse(a);
  const [by, bm, bd] = parse(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 864e5);
}

/** Suma meses respetando fin de mes (31 ene + 1 mes = 28/29 feb). */
export function addMonths(iso, months) {
  const [y, m, d] = parse(iso);
  const total = m - 1 + months;
  const ny = y + Math.floor(total / 12);
  const nm = ((total % 12) + 12) % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${pad(nm + 1)}-${pad(Math.min(d, last))}`;
}

/** Estado de algo que vence por kilometraje y/o fecha (lo que ocurra primero). */
export function dueStatus(dueKm, dueDate, odometer, today) {
  const kmLeft = dueKm != null && odometer != null ? dueKm - odometer : null;
  const daysLeft = dueDate ? daysBetween(today, dueDate) : null;
  let status = 'ok';
  if (kmLeft == null && daysLeft == null) status = 'unknown';
  else if ((kmLeft != null && kmLeft < 0) || (daysLeft != null && daysLeft < 0)) status = 'overdue';
  else if ((kmLeft != null && kmLeft <= SOON_KM) || (daysLeft != null && daysLeft <= SOON_DAYS)) status = 'soon';
  return { dueKm: dueKm ?? null, dueDate: dueDate || null, kmLeft, daysLeft, status };
}

/** Próximo reemplazo de un consumible a partir del último cambio y sus intervalos. */
export function consumableDue(c) {
  return {
    dueKm: c.lastKm != null && c.intervalKm ? c.lastKm + c.intervalKm : null,
    dueDate: c.lastDate && c.intervalMonths ? addMonths(c.lastDate, c.intervalMonths) : null,
  };
}

/** Fracción de vida útil consumida (0–1+), o null si no hay datos. */
export function consumableWear(c, odometer, today) {
  const parts = [];
  if (c.lastKm != null && c.intervalKm && odometer != null) parts.push((odometer - c.lastKm) / c.intervalKm);
  if (c.lastDate && c.intervalMonths) {
    const total = daysBetween(c.lastDate, addMonths(c.lastDate, c.intervalMonths));
    parts.push(daysBetween(c.lastDate, today) / total);
  }
  return parts.length ? Math.max(0, ...parts) : null;
}

export function tireStatus(value, target) {
  if (value == null || target == null) return 'unknown';
  const diff = Math.abs(value - target);
  return diff <= PRESSURE_OK ? 'ok' : diff <= PRESSURE_WARN ? 'warn' : 'bad';
}

export const TIRES = [
  { key: 'fl', label: 'Delantera izq.', axle: 'pressureFront' },
  { key: 'fr', label: 'Delantera der.', axle: 'pressureFront' },
  { key: 'rl', label: 'Trasera izq.', axle: 'pressureRear' },
  { key: 'rr', label: 'Trasera der.', axle: 'pressureRear' },
];

/** Lectura más reciente (ante empate de fecha gana la última registrada). */
export function latestReading(vehicle) {
  return (vehicle.tires || []).reduce((best, r) => (!best || r.date >= best.date ? r : best), null);
}

const RANK = { overdue: 0, soon: 1, ok: 2, unknown: 3 };
const urgency = (i) => Math.min(i.daysLeft ?? Infinity, i.kmLeft != null ? i.kmLeft / KM_PER_DAY : Infinity);

/** Servicios programados y consumibles con su estado, ordenados por urgencia. */
export function dueItems(vehicle, today) {
  const items = [];
  for (const s of vehicle.services || []) {
    if (s.status !== 'scheduled') continue;
    items.push({ kind: 'service', id: s.id, title: s.type, ...dueStatus(s.dueKm, s.dueDate, vehicle.odometer, today) });
  }
  for (const c of vehicle.consumables || []) {
    const d = consumableDue(c);
    items.push({ kind: 'consumable', id: c.id, title: c.name, ...dueStatus(d.dueKm, d.dueDate, vehicle.odometer, today) });
  }
  return items.sort((a, b) => RANK[a.status] - RANK[b.status] || urgency(a) - urgency(b));
}

/** Alertas de presión: lectura faltante/antigua y llantas fuera de rango. */
export function tireAlerts(vehicle, today) {
  const last = latestReading(vehicle);
  if (!last) return [{ level: 'soon', title: 'Sin lecturas de presión', detail: 'Registra la primera medición.' }];
  const alerts = [];
  const age = daysBetween(last.date, today);
  if (age > PRESSURE_CHECK_DAYS) {
    alerts.push({ level: 'soon', title: 'Revisar presión de llantas', detail: `Última lectura hace ${age} días.` });
  }
  for (const t of TIRES) {
    const target = vehicle[t.axle];
    const st = tireStatus(last[t.key], target);
    if (st === 'warn' || st === 'bad') {
      const diff = last[t.key] - target;
      alerts.push({
        level: st === 'bad' ? 'overdue' : 'soon',
        title: `Llanta ${t.label.toLowerCase()} ${diff < 0 ? 'baja' : 'alta'}`,
        detail: `${last[t.key]} psi (recomendado ${target} psi).`,
      });
    }
  }
  return alerts;
}

/**
 * Indicador de salud 0–100: resta por pendientes vencidos/próximos y llantas fuera de rango.
 * Lo que no tiene registro no penaliza (sólo se cuenta en `untracked`).
 */
export function healthScore(vehicle, today) {
  const items = dueItems(vehicle, today);
  let score = 100;
  for (const i of items) score -= i.status === 'overdue' ? 12 : i.status === 'soon' ? 4 : 0;
  for (const a of tireAlerts(vehicle, today)) score -= a.level === 'overdue' ? 10 : 5;
  score = Math.max(0, Math.min(100, score));
  const level = score >= 90 ? 'excellent' : score >= 75 ? 'good' : score >= 50 ? 'fair' : 'poor';
  return { score, level, untracked: items.filter((i) => i.status === 'unknown').length };
}

/** Gasto por mes (12 posiciones) de los servicios realizados en `year`. */
export function monthlySpend(services, year) {
  const months = Array(12).fill(0);
  for (const s of services || []) {
    if (s.status !== 'done' || !s.date || !s.date.startsWith(`${year}-`)) continue;
    months[Number(s.date.slice(5, 7)) - 1] += s.cost || 0;
  }
  return months;
}

/**
 * Km recorridos por día estimados a partir de puntos {date, km} (servicios realizados y
 * actualizaciones del odómetro). Requiere al menos 14 días entre el primer y el último punto.
 */
export function kmRate(points) {
  const pts = (points || []).filter((p) => p && p.date && p.km != null).sort((a, b) => a.date.localeCompare(b.date));
  if (pts.length < 2) return null;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const days = daysBetween(first.date, last.date);
  if (days < 14) return null;
  const rate = (last.km - first.km) / days;
  return rate > 0 ? rate : null;
}

/** Fecha estimada en que se llegará a `kmLeft` con `rate` km/día. */
export function projectDate(kmLeft, rate, today) {
  if (kmLeft == null || !rate || kmLeft < 0) return null;
  const [y, m, d] = today.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + Math.round(kmLeft / rate) * 864e5);
  return t.toISOString().slice(0, 10);
}

/**
 * Kilometraje que marcaría hoy el tablero a `rate` km/día desde la última lectura, a la decena.
 * null si no hay ritmo, si la lectura es de esta semana o si apenas cambiaría. Sólo es una sugerencia: no mueve los avisos.
 */
export function estimateOdometer(vehicle, rate, today) {
  if (!rate || vehicle.odometer == null) return null;
  const last = [...(vehicle.odoLog || []), ...(vehicle.services || []).filter((s) => s.status === 'done' && s.km != null)]
    .reduce((d, p) => (p.date > d ? p.date : d), '');
  const days = last ? daysBetween(last, today) : 0;
  if (days < 7) return null;
  const guess = Math.round((vehicle.odometer + rate * days) / 10) * 10;
  return guess - vehicle.odometer >= 50 ? guess : null;
}

// ───────── Copia en Google ─────────

/** Huella corta de un texto: con una letra distinta ya es otra. Dice si hay algo nuevo que copiar. */
export function fingerprint(text) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${text.length.toString(36)}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

/** El mismo JSON escrito solo con letras básicas: ninguna celda parte un acento o un emoji. */
export const plainJSON = (json) => json.replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** Lo que distingue a una copia de otra: kilometraje, servicios hechos y fecha de lo último anotado. */
export function summary(vehicle) {
  const done = vehicle.services.filter((s) => s.status === 'done');
  const last = [...done, ...vehicle.tires, ...vehicle.odoLog].reduce((d, x) => (x?.date > d ? x.date : d), '');
  return { km: vehicle.odometer ?? null, services: done.length, last };
}

/** Las pestañas para leer en la hoja, de lo más nuevo a lo más viejo. */
export function sheetTables(vehicle) {
  const newest = (list) => [...list].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const notes = ['Notas', 'texto'];
  return [
    { nombre: 'Kilometraje', columnas: [['Fecha', 'fecha'], ['Kilometraje', 'numero']], filas: newest(vehicle.odoLog).map((p) => [p.date, p.km]) },
    {
      nombre: 'Presión',
      columnas: [['Fecha', 'fecha'], ...TIRES.map((t) => [`${t.label} (psi)`, 'decimal']), notes],
      filas: newest(vehicle.tires).map((r) => [r.date, ...TIRES.map((t) => r[t.key]), r.notes]),
    },
    {
      nombre: 'Servicios',
      columnas: [['Fecha', 'fecha'], ['Servicio', 'texto'], ['Kilometraje', 'numero'], ['Costo', 'dinero'], ['Taller', 'texto'], notes],
      filas: newest(vehicle.services.filter((s) => s.status === 'done')).map((s) => [s.date, s.type, s.km, s.cost, s.shop, s.notes]),
    },
    {
      nombre: 'Programados',
      columnas: [['Servicio', 'texto'], ['Fecha', 'fecha'], ['Al llegar a (km)', 'numero'], notes],
      filas: vehicle.services.filter((s) => s.status === 'scheduled').map((s) => [s.type, s.dueDate, s.dueKm, s.notes]),
    },
    {
      nombre: 'Consumibles',
      columnas: [['Consumible', 'texto'], ['Último cambio', 'fecha'], ['A los (km)', 'numero'], ['Cada (km)', 'numero'], ['Cada (meses)', 'numero'], ['Próximo (km)', 'numero'], ['Próxima fecha', 'fecha'], notes],
      filas: vehicle.consumables.map((c) => {
        const { dueKm, dueDate } = consumableDue(c);
        return [c.name, c.lastDate, c.lastKm, c.intervalKm, c.intervalMonths, dueKm, dueDate, c.notes];
      }),
    },
  ];
}
