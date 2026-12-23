import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.js';
import { hojaSimulada } from './hoja-simulada.js';

const DIA = 864e5;
const auto = (km = 48250, mas = {}) => ({
  version: 2,
  vehicles: [{
    id: 'v1', name: 'Mi Ignis', odometer: km, odoLog: [{ date: '2026-12-01', km: km - 900 }, { date: '2026-12-23', km }],
    tires: [{ id: 't1', date: '2026-12-20', fl: 36, fr: 35.5, rl: 32, rr: 31, notes: '' }],
    services: [
      { id: 's1', status: 'done', type: 'Cambio de aceite', date: '2026-06-16', km: 40120, cost: 1250.5, shop: 'Taller «Ñandú»', notes: 'Filtro 🚗 y aceite' },
      { id: 's2', status: 'done', type: 'Verificación', date: '2026-09-04', km: 44100, cost: null, shop: '', notes: '' },
      { id: 's3', status: 'scheduled', type: 'Alineación', dueDate: '2027-01-10', dueKm: null, notes: '' },
    ],
    consumables: [{ id: 'c1', name: 'Aceite de motor', lastDate: '2026-06-16', lastKm: 40120, intervalKm: 10000, intervalMonths: 6, notes: '' }],
    ...mas,
  }],
});

/** Una hoja lista, con clave, y un teléfono que le manda copias como lo hace la app. */
function lista(opciones) {
  const g = hojaSimulada(opciones);
  g.menu('ponerClave', 'clave-de-prueba');
  const telefono = (nombre) => {
    const t = { base: null, n: 0, ids: 0 };
    t.guarda = (estado, mas = {}) => {
      const datos = L.plainJSON(JSON.stringify(estado));
      const r = g.manda({ accion: 'guardar', clave: 'clave-de-prueba', base: t.base, id: `${nombre.replace(/\W/g, '_')}-${++t.ids}`, envio: ++t.n, telefono: nombre, resumen: 'x', datos, tablas: L.sheetTables(estado.vehicles[0]), ...mas });
      if (r.ok) t.base = r.id;
      return r;
    };
    return t;
  };
  return Object.assign(g, { telefono, lee: () => g.manda({ accion: 'leer', clave: 'clave-de-prueba' }).copia, copias: () => g.ver('Copia').slice(1) });
}

test('sin clave o con otra, la hoja no entrega ni acepta nada', () => {
  const g = hojaSimulada();
  assert.equal(g.manda({ accion: 'leer', clave: '' }).error, 'sin_clave');
  g.menu('ponerClave', 'muy corta');
  assert.equal(g.manda({ accion: 'leer', clave: 'muy corta' }).error, 'sin_clave');
  g.menu('ponerClave', '  clave-de-prueba ');
  for (const clave of ['', undefined, null, 'otra', 'CLAVE-DE-PRUEBA']) {
    assert.deepEqual(g.manda({ accion: 'leer', clave }), { ok: false, error: 'clave' });
    assert.deepEqual(g.manda({ accion: 'guardar', clave, id: 'x', datos: JSON.stringify(auto()) }), { ok: false, error: 'clave' });
  }
  assert.equal(g.ss.getSheetByName('Copia'), null);
  assert.deepEqual(g.manda({ accion: 'leer', clave: ' clave-de-prueba ' }), { ok: true, copia: null });
  assert.equal(g.manda('esto no es JSON').error, 'hoja');
  assert.equal(g.manda({ accion: 'borrar', clave: 'clave-de-prueba' }).error, 'accion');
});

test('la clave hecha por la hoja sirve, y cambiarla deja fuera a la anterior', () => {
  const g = hojaSimulada();
  g.menu('ponerClave', '');
  const primera = g.ventanas.at(-1)[1].match(/[0-9a-f]{4}(-[0-9a-f]{4}){3}/)[0];
  assert.equal(g.manda({ accion: 'leer', clave: primera }).ok, true);
  g.menu('ponerClave'); // «Cancelar»
  assert.equal(g.manda({ accion: 'leer', clave: primera }).ok, true);
  g.menu('ponerClave', 'clave-nueva-larga');
  assert.equal(g.manda({ accion: 'leer', clave: primera }).error, 'clave');
  assert.equal(g.manda({ accion: 'leer', clave: 'clave-nueva-larga' }).ok, true);
});

test('lo que regresa es idéntico a lo que se guardó, con acentos y emojis', () => {
  const g = lista();
  const estado = auto(48250, { name: 'Ñandú 🚙', plate: 'ABC-123-D' });
  assert.equal(g.telefono('iPhone').guarda(estado).ok, true);
  const c = g.lee();
  assert.deepEqual(JSON.parse(c.datos), estado);
  assert.equal(L.fingerprint(JSON.stringify(JSON.parse(c.datos))), L.fingerprint(JSON.stringify(estado)));
  assert.equal(c.atrasada, false);
  assert.match(c.datos, /^[\x20-\x7e]+$/);
});

test('pestañas para leer: en orden, con lo más nuevo arriba y sin la hoja vacía', () => {
  const g = lista();
  g.telefono('iPhone').guarda(auto());
  assert.deepEqual(g.ss.getSheets().map((h) => h.getName()), ['Kilometraje', 'Presión', 'Servicios', 'Programados', 'Consumibles', 'Copia']);
  assert.deepEqual(g.ver('Kilometraje'), [['Fecha', 'Kilometraje'], [{ fecha: '2026-12-23' }, 48250], [{ fecha: '2026-12-01' }, 47350]]);
  assert.deepEqual(g.ver('Servicios')[1], [{ fecha: '2026-09-04' }, 'Verificación', 44100, '', '', '']);
  assert.deepEqual(g.ver('Servicios')[2], [{ fecha: '2026-06-16' }, 'Cambio de aceite', 40120, 1250.5, 'Taller «Ñandú»', 'Filtro 🚗 y aceite']);
  assert.deepEqual(g.ver('Programados')[1], ['Alineación', { fecha: '2027-01-10' }, '', '']);
  assert.deepEqual(g.ver('Consumibles')[1].slice(0, 7), ['Aceite de motor', { fecha: '2026-06-16' }, 40120, 10000, 6, 50120, { fecha: '2026-12-16' }]);
  assert.deepEqual(g.ver('Presión')[1].slice(0, 5), [{ fecha: '2026-12-20' }, 36, 35.5, 32, 31]);
  assert.equal(g.ss.getSheetByName('Copia').soloAvisa, true);
});

test('si la hoja ya tenía una pestaña con ese nombre, no se toca y se avisa', () => {
  const g = lista();
  const tuya = g.ss.insertSheet('Servicios', 0);
  tuya.getRange(1, 1, 1, 2).setValues([['Cliente', 'Cobro']]);
  const t = g.telefono('iPhone');
  for (const km of [1000, 1100]) {
    const r = t.guarda(auto(km));
    assert.equal(r.ok, true);
    assert.match(r.aviso, /ya tenía «Servicios» y no la toqué/);
  }
  assert.deepEqual(g.ver('Servicios'), [['Cliente', 'Cobro']]);
  assert.equal(g.ver('Kilometraje')[1][1], 1100);
  assert.equal(JSON.parse(g.lee().datos).vehicles[0].odometer, 1100);
});

test('al borrar un servicio, su renglón también se va de la hoja', () => {
  const g = lista();
  const t = g.telefono('iPhone');
  t.guarda(auto());
  const menos = auto();
  menos.vehicles[0].services = [];
  t.guarda(menos);
  assert.equal(g.ver('Servicios').length, 1);
  assert.equal(g.ver('Programados').length, 1);
});

test('mismo día y mismo teléfono: una sola copia; al otro día, otra', () => {
  const g = lista();
  const t = g.telefono('iPhone');
  t.guarda(auto(1000));
  t.guarda(auto(1100));
  assert.equal(g.copias().length, 1);
  g.reloj.ms = Date.parse('2026-12-24T05:59:00Z'); // 23:59 del mismo día en el centro de México
  t.guarda(auto(1200));
  assert.equal(g.copias().length, 1);
  g.reloj.ms += 2 * 60000;
  t.guarda(auto(1300));
  assert.equal(g.copias().length, 2);
  assert.equal(JSON.parse(g.lee().datos).vehicles[0].odometer, 1300);
});

test('si eliges reemplazar, lo que había queda aparte aunque sea del mismo día', () => {
  const g = lista();
  const t = g.telefono('iPhone');
  t.guarda(auto(1000));
  t.guarda(auto(5), { aparte: true });
  assert.equal(g.copias().length, 2);
});

test('un teléfono que no conoce la última copia no puede taparla', () => {
  const g = lista();
  const viejo = g.telefono('iPhone');
  const nuevo = g.telefono('iPhone nuevo');
  viejo.guarda(auto(1000));
  nuevo.base = g.lee().id; // la recuperó
  assert.equal(nuevo.guarda(auto(2000)).ok, true);
  const antes = JSON.stringify(g.ver('Copia'));
  assert.deepEqual(viejo.guarda(auto(1500)), { ok: false, error: 'distinta' });
  assert.deepEqual(g.telefono('otro').guarda(auto(1)), { ok: false, error: 'distinta' });
  assert.equal(JSON.stringify(g.ver('Copia')), antes);
  viejo.base = g.lee().id; // las vio y eligió la suya
  assert.equal(viejo.guarda(auto(1500)).ok, true);
  assert.equal(g.copias().length, 3);
});

test('si se pierde la respuesta, repetir no crea otra copia ni se confunde', () => {
  const g = lista();
  const t = g.telefono('iPhone');
  t.guarda(auto(1000));
  const base = t.base;
  assert.equal(t.guarda(auto(1100), { id: 'intento' }).ok, true);
  t.base = base; // la respuesta nunca llegó
  g.reloj.ms += DIA;
  assert.equal(t.guarda(auto(1200), { id: 'intento' }).ok, true);
  assert.equal(g.copias().length, 1);
  assert.equal(JSON.parse(g.lee().datos).vehicles[0].odometer, 1200);
});

test('un envío que llega tarde no tapa a uno más nuevo', () => {
  const g = lista();
  const t = g.telefono('iPhone');
  t.guarda(auto(1200), { id: 'intento', envio: 8 });
  t.base = null;
  assert.equal(t.guarda(auto(1100), { id: 'intento', envio: 7 }).ok, true);
  assert.equal(JSON.parse(g.lee().datos).vehicles[0].odometer, 1200);
});

test('un teléfono vacío nunca reemplaza la copia', () => {
  const g = lista();
  const t = g.telefono('iPhone');
  t.guarda(auto());
  for (const datos of ['', 'null', '{}', '{"vehicles":[]}', '{"vehicles":7}']) assert.equal(g.manda({ accion: 'guardar', clave: 'clave-de-prueba', base: t.base, id: 'x', envio: 99, datos }).error, 'vacia');
  assert.equal(g.manda({ accion: 'guardar', clave: 'clave-de-prueba', base: t.base, id: 'x', envio: 99, datos: '{"vehicles":[' }).error, 'hoja');
  assert.deepEqual(JSON.parse(g.lee().datos), auto());
});

test('se conservan 30 copias, también después de años de uso', () => {
  const g = lista();
  const t = g.telefono('iPhone');
  for (let i = 0; i < 1100; i++) {
    g.reloj.ms += DIA;
    assert.equal(t.guarda(auto(1000 + i), { tablas: [] }).ok, true, `día ${i}`);
  }
  assert.equal(g.copias().length, 30);
  assert.equal(JSON.parse(g.lee().datos).vehicles[0].odometer, 2099);
});

test('datos muy largos: se parten en celdas y no queda nada de la copia anterior', () => {
  const g = lista();
  const t = g.telefono('iPhone');
  const largo = auto();
  largo.vehicles[0].services = Array.from({ length: 700 }, (_, i) => ({ id: `s${i}`, status: 'done', type: 'Servicio', date: '2026-01-01', km: i, cost: i, shop: 'Taller', notes: 'ñ'.repeat(30) }));
  assert.equal(t.guarda(largo).ok, true);
  assert.deepEqual(JSON.parse(g.lee().datos), largo);
  assert.equal(t.guarda(auto()).ok, true);
  assert.equal(g.copias().length, 1);
  assert.deepEqual(JSON.parse(g.lee().datos), auto());
  largo.vehicles[0].notes = 'x'.repeat(700000);
  assert.equal(t.guarda(largo).error, 'grande');
});

test('más pestañas y filas de las que trae una hoja nueva', () => {
  const g = lista();
  const muchas = auto();
  muchas.vehicles[0].services = Array.from({ length: 1500 }, (_, i) => ({ id: `s${i}`, status: 'done', type: 'S', date: '2026-01-01', km: i, cost: 1, shop: '', notes: '' }));
  assert.equal(g.telefono('iPhone').guarda(muchas).aviso, '');
  assert.equal(g.ver('Servicios').length, 1501);
});

test('si alguien edita la última copia a mano, se usa la anterior y se avisa', () => {
  const g = lista();
  const t = g.telefono('iPhone');
  t.guarda(auto(1000));
  g.reloj.ms += DIA;
  t.guarda(auto(2000));
  const hoja = g.ss.getSheetByName('Copia');
  hoja.celdas.set('3,10', hoja.celdas.get('3,10').replace('2000', '9999'));
  const c = g.lee();
  assert.equal(c.atrasada, true);
  assert.equal(c.id, t.base); // para seguir copiando después de recuperar
  assert.equal(JSON.parse(c.datos).vehicles[0].odometer, 1000);
  hoja.celdas.set('2,10', '|{}|');
  assert.deepEqual(g.lee(), { id: t.base, danada: true });
  assert.equal(t.guarda(auto(2100)).ok, true);
  assert.equal(JSON.parse(g.lee().datos).vehicles[0].odometer, 2100);
});

test('borrar u ordenar la pestaña Copia no rompe nada', () => {
  const g = lista();
  const t = g.telefono('iPhone');
  t.guarda(auto(1000));
  g.reloj.ms += DIA;
  t.guarda(auto(2000));
  const hoja = g.ss.getSheetByName('Copia');
  for (let c = 1; c <= 10; c++) { const a = hoja.celdas.get(`2,${c}`); hoja.celdas.set(`2,${c}`, hoja.celdas.get(`3,${c}`)); hoja.celdas.set(`3,${c}`, a); }
  assert.equal(JSON.parse(g.lee().datos).vehicles[0].odometer, 2000);
  g.ss.deleteSheet(hoja);
  assert.equal(g.lee(), null);
  assert.equal(t.guarda(auto(2100)).ok, true);
  assert.equal(JSON.parse(g.lee().datos).vehicles[0].odometer, 2100);
});

test('un texto que parece fórmula se queda como texto', () => {
  const g = lista();
  const malo = auto();
  Object.assign(malo.vehicles[0].services[0], { type: '=IMPORTXML("https://x.mx";"//a")', shop: '+52 461 000 0000', notes: '-1+2' });
  malo.vehicles[0].consumables[0].name = '=1+1';
  assert.equal(g.telefono('iPhone').guarda(malo, { id: '=1+1' }).error, 'accion');
  assert.equal(g.telefono('iPhone').guarda(malo, { telefono: '=1+1', resumen: '=2+2' }).aviso, '');
  assert.deepEqual(g.formulas(), []);
  assert.equal(g.ver('Servicios')[2][1], ' =IMPORTXML("https://x.mx";"//a")');
  assert.deepEqual(JSON.parse(g.lee().datos), malo);
});

test('si la hoja está ocupada o fallan las pestañas, la copia no se pierde', () => {
  const g = lista();
  const t = g.telefono('iPhone');
  g.ocupa(true);
  assert.equal(t.guarda(auto()).error, 'ocupada');
  g.ocupa(false);
  const r = t.guarda(auto(), { tablas: [{ nombre: 'Rota' }] });
  assert.equal(r.ok, true);
  assert.notEqual(r.aviso, '');
  assert.deepEqual(JSON.parse(g.lee().datos), auto());
  assert.equal(t.guarda(auto(7), { tablas: [{ nombre: 'Copia', columnas: [['x', 'texto']], filas: [['y']] }] }).ok, true);
  assert.equal(JSON.parse(g.lee().datos).vehicles[0].odometer, 7);
});

test('resumen y huella', () => {
  assert.deepEqual(L.summary(auto().vehicles[0]), { km: 48250, services: 2, last: '2026-12-23' });
  assert.deepEqual(L.summary({ services: [], tires: [], odoLog: [] }), { km: null, services: 0, last: '' });
  const vistas = new Set();
  for (let i = 0; i < 20000; i++) vistas.add(L.fingerprint(`{"odometer":${i}}`));
  assert.equal(vistas.size, 20000);
});
