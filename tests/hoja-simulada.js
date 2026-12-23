// Una hoja de Google de mentira, para probar apps-script/Code.gs sin internet. Es estricta a propósito: falla donde Google fallaría.
import crypto from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';

const CODIGO = new URL('../apps-script/Code.gs', import.meta.url);

export function hojaSimulada({ zona = 'America/Mexico_City', reloj = { ms: Date.parse('2026-12-23T16:42:00Z') } } = {}) {
  const propiedades = new Map();
  const respuestas = []; // lo que «escribe» la persona en las ventanas del menú
  const ventanas = []; // lo que le contestó la hoja
  let candado = false;
  let ocupada = false;

  class Hoja {
    constructor(nombre) { Object.assign(this, { nombre, id: crypto.randomInt(1e9), filas: 1000, columnas: 26, celdas: new Map(), formatos: new Map(), congeladas: 0 }); }
    getName() { return this.nombre; }
    getSheetId() { return this.id; }
    getMaxRows() { return this.filas; }
    getMaxColumns() { return this.columnas; }
    llenas() { return [...this.celdas].filter(([, v]) => v !== '').map(([k]) => k.split(',').map(Number)); }
    getLastRow() { return Math.max(0, ...this.llenas().map((k) => k[0])); }
    getLastColumn() { return Math.max(0, ...this.llenas().map((k) => k[1])); }
    insertRowsAfter(n, cuantas) { if (n !== this.filas || cuantas < 1) throw new Error('insertRowsAfter: caso no simulado'); this.filas += cuantas; }
    insertColumnsAfter(n, cuantas) { if (n !== this.columnas || cuantas < 1) throw new Error('insertColumnsAfter: caso no simulado'); this.columnas += cuantas; }
    deleteRow(n) {
      if (n < 1 || n > this.filas) throw new Error('Esa fila no existe');
      if (this.filas - 1 <= this.congeladas) throw new Error('No se pueden borrar todas las filas que no están inmovilizadas');
      for (const m of [this.celdas, this.formatos]) {
        const nuevo = new Map();
        for (const [k, v] of m) { const [f, c] = k.split(',').map(Number); if (f !== n) nuevo.set(`${f > n ? f - 1 : f},${c}`, v); }
        m.clear();
        for (const [k, v] of nuevo) m.set(k, v);
      }
      this.filas--;
    }
    clearContents() { this.celdas.clear(); return this; }
    setFrozenRows(n) { this.congeladas = n; }
    setColumnWidths(c, cuantas) { if (c + cuantas - 1 > this.columnas) throw new Error('Esas columnas no existen'); }
    protect() { this.protegida = true; const p = { setDescription: () => p, setWarningOnly: (b) => { this.soloAvisa = b; return p; } }; return p; }
    getRange(fila, columna, alto = 1, ancho = 1) {
      for (const n of [fila, columna, alto, ancho]) if (!Number.isInteger(n) || n < 1) throw new Error(`El intervalo no es válido: ${[fila, columna, alto, ancho]}`);
      if (fila + alto - 1 > this.filas || columna + ancho - 1 > this.columnas) throw new Error('Las coordenadas del intervalo están fuera de las dimensiones de la hoja');
      const cada = (haz) => { for (let f = 0; f < alto; f++) for (let c = 0; c < ancho; c++) haz(`${fila + f},${columna + c}`, f, c); };
      const mide = (m) => { if (!Array.isArray(m) || m.length !== alto || m.some((x) => x.length !== ancho)) throw new Error('El tamaño de los datos no coincide con el del intervalo'); };
      const r = {
        getValues: () => { const m = Array.from({ length: alto }, () => Array(ancho).fill('')); cada((k, f, c) => { m[f][c] = this.celdas.get(k) ?? ''; }); return m; },
        setValues: (m) => { mide(m); cada((k, f, c) => this.celdas.set(k, entiende(m[f][c], this.formatos.get(k)))); return r; },
        setNumberFormat: (x) => { cada((k) => this.formatos.set(k, x)); return r; },
        setNumberFormats: (m) => { mide(m); cada((k, f, c) => this.formatos.set(k, m[f][c])); return r; },
        setFontWeight: () => r,
      };
      return r;
    }
  }

  /** Lo que hace la hoja con un texto: lo toma como si alguien lo hubiera tecleado. */
  function entiende(v, formato) {
    if (v === undefined || v === null) throw new Error('Se escribió un valor vacío sin querer');
    if (typeof v !== 'string') return v;
    if (v.length > 50000) throw new Error('La celda tiene más de 50000 caracteres');
    if (/^[=+]/.test(v)) return { formula: v };
    if (formato === '@') return v;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return { fecha: v };
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    return v;
  }

  const hojas = [new Hoja('Hoja 1')];
  const ss = {
    getSheets: () => [...hojas],
    getNumSheets: () => hojas.length,
    getSheetByName: (n) => hojas.find((h) => h.nombre === n) ?? null,
    insertSheet: (n, lugar) => {
      if (ss.getSheetByName(n)) throw new Error(`Ya existe la hoja «${n}»`);
      if (!Number.isInteger(lugar) || lugar < 0 || lugar > hojas.length) throw new Error('Lugar no válido');
      const h = new Hoja(n);
      hojas.splice(lugar, 0, h);
      return h;
    },
    deleteSheet: (h) => { if (hojas.length === 1) throw new Error('No se puede borrar la única hoja'); hojas.splice(hojas.indexOf(h), 1); },
    getSpreadsheetTimeZone: () => zona,
  };

  class Reloj extends Date { constructor(...a) { super(...(a.length ? a : [reloj.ms])); } static now() { return reloj.ms; } }
  const ui = {
    ButtonSet: { OK: 'ok', OK_CANCEL: 'ok_cancel' }, Button: { OK: 'OK', CANCEL: 'CANCEL' },
    createMenu: (t) => { const m = { titulo: t, partes: [], addItem: (a, b) => { m.partes.push([a, b]); return m; }, addToUi: () => ventanas.push(m) }; return m; },
    prompt: () => { const x = respuestas.shift(); return { getSelectedButton: () => (x === undefined ? 'CANCEL' : 'OK'), getResponseText: () => x ?? '' }; },
    alert: (...a) => { ventanas.push(a); return 'OK'; },
  };
  const salida = (texto) => ({ texto, tipo: 'text/plain', setMimeType(t) { this.tipo = t; return this; } });
  const mundo = vm.createContext({
    Date: Reloj, JSON, String, Number, Math, Array,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, getUi: () => ui, flush: () => {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => propiedades.get(k) ?? null, setProperty: (k, v) => propiedades.set(k, String(v)) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => { if (candado || ocupada) return false; candado = true; return true; }, releaseLock: () => { candado = false; } }) },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: salida },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, sleep: () => {}, getUuid: () => crypto.randomUUID(),
      computeDigest: (a, t) => [...crypto.createHash(a).update(t, 'utf8').digest()].map((b) => (b > 127 ? b - 256 : b)), // con signo, como Google
      formatDate: (d, z, f) => {
        if (!(d instanceof Date) || Number.isNaN(d.getTime())) throw new Error('formatDate: fecha no válida');
        const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
        return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute);
      },
    },
  });
  vm.runInContext(fs.readFileSync(CODIGO, 'utf8'), mundo, { filename: 'Code.gs' });

  const manda = (o) => JSON.parse(mundo.doPost({ postData: { contents: typeof o === 'string' ? o : JSON.stringify(o) } }).texto);
  return {
    ss, reloj, ventanas, mundo, manda,
    menu: (nombre, ...escrito) => { respuestas.push(...escrito); mundo[nombre](); respuestas.length = 0; },
    ocupa: (b) => { ocupada = b; },
    ver: (n) => { const h = ss.getSheetByName(n); return h && h.getLastRow() ? h.getRange(1, 1, h.getLastRow(), h.getLastColumn()).getValues() : []; },
    formulas: () => hojas.flatMap((h) => [...h.celdas].filter(([, v]) => v?.formula).map(([k, v]) => `${h.nombre} ${k} ${v.formula}`)),
  };
}
