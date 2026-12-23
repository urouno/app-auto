/**
 * Mi auto · copia en Google
 *
 * Guarda en esta hoja una copia de los datos de la app Mi auto y la entrega cuando la pides desde otro teléfono.
 * Solo contesta a quien manda la clave. Aquí no hay datos ni claves: este archivo puede ser público.
 *
 * Cómo se instala (una sola vez, en la computadora): LEEME.md, en esta misma carpeta.
 * Si cambias este archivo: Implementar → Administrar implementaciones → lápiz → Versión: «Nueva versión» → Implementar.
 * Así se conserva la misma dirección /exec.
 */

const COPIA = 'Copia';
const COLUMNAS = ['Número', 'Guardada', 'Teléfono', 'Resumen', 'Fecha exacta', 'Id', 'Envío', 'Letras', 'Huella', 'Datos (no los edites)'];
const FIJAS = COLUMNAS.length - 1; // de ahí en adelante van los datos, en partes
const POR_CELDA = 45000; // Google acepta hasta 50,000 letras por celda
const PARTES = 15;
const CONSERVA = 30; // copias: una por día y por teléfono
const CLAVE_MINIMA = 12;
const FORMATO = { texto: '@', fecha: 'd mmm yyyy', numero: '#,##0', decimal: '0.0', dinero: '$#,##0.00' };

// ───────── Menú de la hoja ─────────
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Mi auto').addItem('Poner o cambiar la clave', 'ponerClave').addToUi();
}

function ponerClave() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Clave de Mi auto', 'Escribe una clave de ' + CLAVE_MINIMA + ' letras o más. Si lo dejas vacío, te hago una.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const escrita = r.getResponseText().trim();
  if (escrita && escrita.length < CLAVE_MINIMA) {
    ui.alert('Es muy corta', 'Debe tener ' + CLAVE_MINIMA + ' letras o más. No cambié nada.', ui.ButtonSet.OK);
    return;
  }
  const clave = escrita || Utilities.getUuid().replace(/-/g, '').slice(0, 16).match(/.{4}/g).join('-');
  PropertiesService.getScriptProperties().setProperty('CLAVE', huella_('mi-auto:' + clave)); // se guarda su huella, no la clave
  ui.alert('Clave guardada', (escrita ? 'Escríbela igual en la app.' : 'Cópiala y pégala en la app:\n\n' + clave) + '\n\nGuárdala en Contraseñas: aquí no se vuelve a ver.', ui.ButtonSet.OK);
}

// ───────── Lo que contesta a la app ─────────
function doGet() {
  return ContentService.createTextOutput('La copia de Mi auto está lista. Pega esta dirección en la app.');
}

function doPost(e) {
  try {
    const p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
    if (!clave) return json_({ ok: false, error: 'sin_clave' });
    if (huella_('mi-auto:' + String(p.clave || '').trim()) !== clave) {
      Utilities.sleep(700); // probar claves una por una sale muy lento
      return json_({ ok: false, error: 'clave' });
    }
    if (p.accion === 'leer') return json_(aSolas_(() => ({ ok: true, copia: leer_() })));
    if (p.accion === 'guardar') return json_(guardar_(p));
    return json_({ ok: false, error: 'accion' });
  } catch (err) {
    return json_({ ok: false, error: 'hoja', detalle: String((err && err.message) || err).slice(0, 200) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** Una petición a la vez: dos copias juntas no se mezclan. */
function aSolas_(haz) {
  const candado = LockService.getScriptLock();
  if (!candado.tryLock(20000)) return { ok: false, error: 'ocupada' };
  try {
    return haz();
  } finally {
    SpreadsheetApp.flush();
    candado.releaseLock();
  }
}

// ───────── Guardar ─────────
/**
 * p.datos: todo, en JSON. p.id: nombre de esta copia. p.base: la última copia que ese teléfono conoce.
 * Si la hoja tiene otra más nueva no se toca nada: la app te enseña las dos y tú eliges.
 */
function guardar_(p) {
  const datos = String(p.datos || '');
  const todo = JSON.parse(datos || 'null');
  if (!todo || !Array.isArray(todo.vehicles) || !todo.vehicles.length) return { ok: false, error: 'vacia' }; // un teléfono vacío nunca reemplaza la copia
  if (!/^\w[\w-]{0,79}$/.test(p.id)) return { ok: false, error: 'accion' };
  if (datos.length > POR_CELDA * PARTES) return { ok: false, error: 'grande' };

  return aSolas_(() => {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const hoja = ss.getSheetByName(COPIA) || nuevaCopia_(ss);
    const filas = filas_(hoja);
    const ultima = filas[0];
    const id = String(p.id);
    const envio = Number(p.envio) || 0;
    if (ultima && ultima.id === id && ultima.envio >= envio) return { ok: true, id: id, fecha: ultima.fecha }; // se repitió o llegó tarde
    if (ultima && ultima.id !== id && ultima.id !== p.base) return { ok: false, error: 'distinta' };

    // Mismo teléfono y mismo día: se actualiza su copia. Si no, va en una fila nueva y las de antes se quedan.
    const ahora = new Date();
    const zona = ss.getSpreadsheetTimeZone();
    const dia = (d) => Utilities.formatDate(d, zona, 'yyyy-MM-dd');
    const telefono = texto_(p.telefono);
    const misma = ultima && (ultima.id === id || (!p.aparte && ultima.telefono === telefono && dia(new Date(ultima.fecha)) === dia(ahora)));
    const fila = misma ? ultima.fila : Math.max(2, hoja.getLastRow() + 1);
    const numero = misma ? ultima.numero : (ultima ? ultima.numero : 0) + 1;

    const celdas = [numero, Utilities.formatDate(ahora, zona, 'yyyy-MM-dd HH:mm'), telefono, texto_(p.resumen), ahora.toISOString(), id, envio, datos.length, huella_(datos)].map(String);
    for (let i = 0; i < datos.length; i += POR_CELDA) celdas.push('|' + datos.slice(i, i + POR_CELDA) + '|');
    const ancho = Math.max(celdas.length, hoja.getLastColumn());
    while (celdas.length < ancho) celdas.push(''); // borra lo que sobre de una copia más larga
    asegura_(hoja, fila, ancho);
    hoja.getRange(fila, 1, 1, ancho).setNumberFormat('@').setValues([celdas]);
    SpreadsheetApp.flush(); // la copia ya está a salvo; lo demás es para leer

    if (!misma) filas.slice(CONSERVA - 1).map((f) => f.fila).sort((a, b) => b - a).forEach((n) => hoja.deleteRow(n));
    let aviso = '';
    try {
      tablas_(ss, p.tablas);
    } catch (err) {
      aviso = String((err && err.message) || err).slice(0, 200);
    }
    return { ok: true, id: id, fecha: ahora.toISOString(), aviso: aviso };
  });
}

function nuevaCopia_(ss) {
  const hoja = ss.insertSheet(COPIA, ss.getNumSheets());
  hoja.getRange(1, 1, 1, COLUMNAS.length).setNumberFormat('@').setValues([COLUMNAS]).setFontWeight('bold');
  hoja.setFrozenRows(1);
  try {
    hoja.protect().setDescription('De aquí recupera tus datos la app Mi auto').setWarningOnly(true); // avisa antes de editar
  } catch (err) { /* sin el aviso también funciona */ }
  return hoja;
}

/** Las copias guardadas, sin los datos; la más nueva primero. */
function filas_(hoja) {
  const n = hoja.getLastRow() - 1;
  if (n < 1) return [];
  return hoja.getRange(2, 1, n, FIJAS).getValues()
    .map((c, i) => ({ fila: i + 2, numero: Number(c[0]), telefono: String(c[2]), fecha: String(c[4]), id: String(c[5]), envio: Number(c[6]), letras: Number(c[7]), huella: String(c[8]) }))
    .filter((f) => f.numero > 0 && f.id)
    .sort((a, b) => b.numero - a.numero);
}

// ───────── Recuperar ─────────
/** La copia más nueva que esté completa. Si alguien la editó a mano, se usa la anterior y se avisa. */
function leer_() {
  const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(COPIA);
  const filas = hoja ? filas_(hoja) : [];
  if (!filas.length) return null;
  const n = hoja.getLastColumn() - FIJAS;
  for (let i = 0; n > 0 && i < filas.length; i++) {
    const f = filas[i];
    const datos = hoja.getRange(f.fila, FIJAS + 1, 1, n).getValues()[0].map((c) => String(c).slice(1, -1)).join('');
    if (datos.length === f.letras && huella_(datos) === f.huella) return { id: filas[0].id, fecha: f.fecha, telefono: f.telefono, datos: datos, atrasada: i > 0 };
  }
  return { id: filas[0].id, danada: true };
}

// ───────── Pestañas para leer ─────────
/**
 * tablas: [{ nombre, columnas: [[título, tipo], …], filas: [[…], …] }]. Se vuelven a escribir completas en cada copia,
 * pero solo las que creó este código: si ya tenías una pestaña con ese nombre, no se toca.
 */
function tablas_(ss, tablas) {
  const propiedades = PropertiesService.getScriptProperties();
  const mias = JSON.parse(propiedades.getProperty('PESTANAS') || '[]');
  const ajenas = [];
  (tablas || []).slice(0, 10).forEach((t, lugar) => {
    if (!t.nombre || t.nombre === COPIA) return;
    const ancho = t.columnas.length;
    let hoja = ss.getSheetByName(t.nombre);
    if (hoja && mias.indexOf(hoja.getSheetId()) < 0) return ajenas.push('«' + t.nombre + '»');
    if (!hoja) {
      hoja = ss.insertSheet(t.nombre, Math.min(lugar, ss.getNumSheets()));
      mias.push(hoja.getSheetId());
      propiedades.setProperty('PESTANAS', JSON.stringify(mias));
      hoja.setFrozenRows(1);
      hoja.setColumnWidths(1, ancho, 140);
    }
    const filas = t.filas.map((f) => t.columnas.map((c, i) => celda_(f[i], c[1])));
    asegura_(hoja, filas.length + 1, ancho);
    hoja.clearContents();
    hoja.getRange(1, 1, 1, ancho).setNumberFormat('@').setValues([t.columnas.map((c) => c[0])]).setFontWeight('bold');
    if (!filas.length) return;
    const formatos = t.columnas.map((c) => FORMATO[c[1]] || '@');
    hoja.getRange(2, 1, filas.length, ancho).setNumberFormats(filas.map(() => formatos)).setValues(filas);
  });
  // La pestaña vacía con la que nace toda hoja nueva
  const hojas = ss.getSheets();
  const vacia = hojas.filter((h) => /^(Hoja|Sheet) ?1$/.test(h.getName()) && h.getLastRow() === 0)[0];
  if (vacia && hojas.length > 1) ss.deleteSheet(vacia);
  if (ajenas.length) throw new Error('Tu hoja ya tenía ' + ajenas.join(', ') + ' y no la toqué. Ponle otro nombre a la tuya.');
}

function celda_(v, tipo) {
  if (v === null || v === undefined || v === '') return '';
  if (tipo === 'fecha' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  if (tipo !== 'texto' && tipo !== 'fecha' && typeof v === 'number' && isFinite(v)) return v;
  return texto_(v);
}

/** Un texto que empieza como fórmula lleva un espacio antes: la hoja lo enseña, no lo ejecuta. */
function texto_(v) {
  const t = String(v === null || v === undefined ? '' : v).slice(0, 5000);
  return /^[=+\-@']/.test(t) ? ' ' + t : t;
}

function asegura_(hoja, filas, columnas) {
  if (hoja.getMaxRows() < filas) hoja.insertRowsAfter(hoja.getMaxRows(), filas - hoja.getMaxRows());
  if (hoja.getMaxColumns() < columnas) hoja.insertColumnsAfter(hoja.getMaxColumns(), columnas - hoja.getMaxColumns());
}

function huella_(texto) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto, Utilities.Charset.UTF_8)
    .map((b) => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}
