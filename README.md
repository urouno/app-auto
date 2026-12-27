# Mi Ignis · Mantenimiento

Aplicación web para administrar el mantenimiento de un **Suzuki Ignis 2020 GLX CVT** (mercado mexicano). Funciona en el navegador (celular o computadora), sin servidor ni cuentas: los datos se guardan en el propio dispositivo y, si se conecta, también en una hoja de Google propia.

## Funciones

- **Presión de llantas** — registro de lecturas por llanta, diagrama con la última medición comparada contra la presión recomendada (correcta ±2 psi, crítica a más de ±5 psi), historial y aviso cuando pasan más de 30 días sin medir.
- **Bitácora de servicios** — servicios realizados (fecha, kilometraje, costo, taller, notas) y programados por fecha y/o kilometraje; un servicio programado se completa con un toque y pasa al historial. Muestra el gasto del año.
- **Consumibles** — intervalos por kilometraje y/o meses (lo que ocurra primero), cálculo del próximo reemplazo, barra de vida útil y estado: *al día*, *próximo* (≤ 1,000 km o ≤ 30 días) o *vencido*. Al registrar un reemplazo se reinicia el contador y queda asentado en la bitácora.
- **Resumen** — todos los pendientes en una sola pantalla.
- **Ficha** — ficha técnica del Ignis, líquidos y refacciones, y guía de revisión bajo el cofre sobre la foto del motor.
- **Copia en Google** (opcional) — cada cambio se copia solo a una hoja propia y se puede recuperar en otro teléfono. Si el teléfono y la hoja tienen datos distintos, pregunta cuál se queda. Pasos en [`apps-script/LEEME.md`](apps-script/LEEME.md).
- Respaldo con exportar/importar JSON, tema claro/oscuro/automático y uso sin conexión (PWA instalable).

### Diseño

Menos es más: una idea por bloque, renglones en vez de cajas y color sólo para avisar.

- **Inicio** responde en orden: cómo está el auto (salud 0–100), qué hacer ahora (tres pendientes a la vista, el resto en «más»), qué viene con su fecha estimada, y un vistazo a llantas y gasto. Cada pendiente abre el formulario correcto.
- **Llantas** con vista superior del auto, gráficas de tendencia e historial; sólo se colorea lo que está fuera de rango.
- **Bitácora** con lo programado primero, gráfica de gasto mensual (por categoría al abrir) e historial por año.
- **Consumibles** en renglones que se abren al tocar; lo urgente va arriba con su botón ✓ para registrar el reemplazo.
- **Sugerencias**: si llevas 7 días o más sin anotar kilometraje, propone el que tocaría a tu ritmo; los servicios que más repites y tus últimos talleres salen primero.
- **Ritmo de manejo**: con las lecturas del odómetro y los servicios ya registrados estima tus km/mes y proyecta la fecha aproximada de los vencimientos por kilometraje. La bitácora muestra además el gasto por categoría.
- Color de carrocería opcional para personalizar las ilustraciones. Logo e íconos PNG para la pantalla de inicio (Android e iOS).
- Formularios como hojas inferiores (se cierran deslizando hacia abajo), con controles +/− para la presión, sugerencias rápidas de servicio, confirmaciones y avisos (toasts). Navegación flotante en celular y barra lateral en escritorio.

La app viene configurada con la presión de llantas (36/32 psi para 175/60 R16) y los consumibles del Ignis con sus intervalos; sólo pide el kilometraje actual.

### Sobre los datos técnicos

Los datos de `ignis.js` provienen de la ficha técnica de Suzuki México y de fuentes públicas. Los marcados con `*` en la app (aceites, capacidades, bujías, batería, plumas, presión de llantas) son **de referencia**, tomados de catálogos de refacciones o manuales de otros mercados: confírmalos con el manual del propietario, la etiqueta de la puerta del conductor o la agencia.

## Uso local

No requiere instalación de dependencias:

```bash
npm start
```

y abre <http://localhost:8080>. Pruebas de la lógica de cálculo:

```bash
npm test
```

## Publicación

El flujo `.github/workflows/pages.yml` ejecuta las pruebas y despliega a GitHub Pages en cada push a `main`. Requiere activar una vez **Settings → Pages → Source: GitHub Actions** en el repositorio.

## Estructura

| Archivo | Contenido |
| --- | --- |
| `ignis.js` | Datos del Ignis: ficha técnica, líquidos, consumibles, guía del motor |
| `logic.js` | Cálculos puros: vencimientos, estado de llantas, alertas, salud, gasto mensual y las tablas de la copia en Google |
| `icons.js` | Iconos e ilustraciones SVG |
| `icons/` | Logo en PNG para instalar la app (192, 512, maskable, Apple) |
| `app.js` | Estado (localStorage), formularios y vistas |
| `styles.css` | Estilos, tema claro/oscuro |
| `sw.js` | Service worker para uso sin conexión |
| `apps-script/` | Código de la hoja de Google (`Code.gs`) y cómo instalarlo; no se publica con la app |
| `tests/` | Pruebas con `node --test`; `hoja-simulada.js` imita a Google para probar `Code.gs` sin internet |
