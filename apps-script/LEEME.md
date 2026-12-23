# Copia de Mi auto en tu hoja de Google

Cada cambio que guardas en la app se copia solo a una hoja tuya. Si cambias de teléfono o se borran los datos de Safari, lo recuperas completo.

Se hace **una sola vez y en la computadora**.

## 1. Crear la hoja y pegar el código
1. Abre [sheets.new](https://sheets.new) y ponle de nombre `PER_App_Mi_Auto`. Que sea nueva, solo para esto.
2. En el menú de la hoja: **Extensiones → Apps Script**.
3. Abre [Code.gs](Code.gs) y cópialo con el botón de los dos cuadritos, arriba a la derecha.
4. En Apps Script borra lo que aparece, pega el código y guarda con ⌘S.

## 2. Poner la clave
1. Regresa a la hoja y **recárgala** (⌘R). En unos segundos aparece el menú **Mi auto**, junto a Ayuda.
2. **Mi auto → Poner o cambiar la clave.** La primera vez Google pide permiso: elige tu cuenta, **Configuración avanzada**, **Ir a… (no seguro)** y **Permitir**. Dice «no seguro» porque el código es tuyo y Google no lo ha revisado.
3. Otra vez **Mi auto → Poner o cambiar la clave**. Escribe una de 12 letras o más, o deja vacío y te hace una. Guárdala en Contraseñas.

## 3. Obtener la dirección
1. En Apps Script: **Implementar → Nueva implementación**.
2. En el engrane, elige **Aplicación web**.
3. Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier persona**.
4. **Implementar** y copia la dirección que termina en `/exec`. Guárdala también en Contraseñas: la necesitas para recuperar en otro teléfono.

«Cualquier persona» solo abre la puerta: sin tu clave, la hoja no entrega ni acepta nada.

## 4. Conectar el teléfono
En la app: **Mi auto → Ajustes → Copia en Google**. Pega la dirección y la clave.

En un teléfono nuevo, en la pantalla de bienvenida: **Recuperar de Google**.

## Bueno saber
- Las pestañas son para consultar. Lo que cambies a mano en la hoja no regresa a la app y se borra con la siguiente copia.
- **No edites la pestaña Copia:** de ahí se recupera todo. Guarda 30 copias, una por cada día que usaste la app.
- La dirección y la clave se quedan en tu teléfono. No van en el respaldo que exportas ni en este repositorio.
- ¿Perdiste la dirección? Está en la hoja: **Extensiones → Apps Script → Implementar → Administrar implementaciones**.
- Si cambias la clave en la hoja, la app se detiene y te la pide.
- Si algún día cambia `Code.gs`: pégalo encima y ve a **Implementar → Administrar implementaciones → lápiz → Versión: Nueva versión → Implementar**. Así se conserva la misma dirección.
