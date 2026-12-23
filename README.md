# AURA Studio 🎛️

Estación de producción y edición musical en el navegador, inspirada en la experiencia de un DAW
profesional tipo Adobe Audition. Funciona 100% en el cliente: sin servidor, sin subir tu audio a ningún sitio.

## Demo en vivo

🌐 **https://escaboot-pixel.github.io/aura-studio/**

## Funciones

- **Editor multipista** con línea de tiempo, regla de compases, zoom, ajuste a la rejilla y cursor reproducible.
- **Subir pistas** de audio (WAV, MP3, OGG, M4A… lo que soporte tu navegador).
- **Generar con IA** bases instrumentales en tres estilos: **Trap**, **Reggaetón** y **Romántica**,
  eligiendo BPM, compases y tonalidad. El motor sintetiza batería, 808s, acordes y melodía en tu propio equipo.
- **Grabar voz** con el micrófono y colocarla en la línea de tiempo donde está el cursor.
- **Edición por clip**: mover, recortar por ambos extremos, dividir en el cursor, **cortar/copiar/pegar entre pistas**
  (Ctrl+X / Ctrl+C / Ctrl+V), duplicar, eliminar, ganancia, fundidos de entrada/salida y renombrar.
- **Autotune con 3 estilos** (Natural, Pop y Trap): detecta el tono, lo ajusta a la tonalidad y escala elegidas
  y permite regular la intensidad. Se aplica al clip y se puede deshacer.
- **Pistas ilimitadas**: sube varios audios a la vez, arrástralos y suéltalos en el editor, crea pistas vacías
  o duplica una pista completa con sus clips.
- **Reparto en 3 líneas**: divide un clip (música o voz) en 3 partes iguales y las coloca en 3 pistas consecutivas,
  manteniendo el orden temporal para editar cada tramo por separado.
- **Mezcla profesional**: volumen y paneo por pista, M/S, ecualizador de 3 bandas, compresor, saturación,
  reverb, delay y presets (Voz, Batería, Bajo, Master, Limpiar).
- **Cadena vocal** con un clic (EQ + compresión + reverb + fundidos).
- **Exportar la mezcla a WAV** 44.1 kHz / 16 bits estéreo con todos los efectos aplicados.
- **Cuentas locales** y **guardado de proyectos** (con su audio) en el almacenamiento del navegador.
- **Planes y administrador**: 3 generaciones de IA gratis al día, plan **Premium** ilimitado por **S/ 10 al año**,
  panel de administrador para dar/quitar Premium, reiniciar límites, gestionar solicitudes y enviar mensajes de soporte.
- **Deshacer / rehacer** y atajos de teclado.

> La primera cuenta creada en el navegador se convierte en administradora. Como no hay servidor,
> las cuentas y el panel de administrador gestionan los usuarios guardados en ese mismo navegador.

## Roles

- **Usuario**: 3 generaciones de IA gratis al día y puede solicitar el Premium anual.
- **Administrador**: gestiona planes, límites, solicitudes y mensajes de soporte.
- **Super administrador**: todo lo anterior más nombrar/retirar administradores y reiniciar límites globales.

La cuenta de super administrador usa el usuario `admin` (la clave está definida en `js/auth.js`).
⚠️ Al ser una app 100 % cliente, cualquier credencial viaja en el código público y no constituye
seguridad real. Para producción haría falta un backend con autenticación y pagos.

## Cómo abrirla

Opción rápida: abre `index.html` con doble clic en Chrome, Edge o Firefox.

Opción recomendada (para micrófono, cuentas y guardado sin restricciones):

```bash
# desde esta carpeta
python -m http.server 8080
# o
npx serve .
```

Luego abre <http://localhost:8080>.

> El micrófono y algunas APIs necesitan un contexto seguro (`localhost` o HTTPS).

## Atajos

| Tecla | Acción |
| --- | --- |
| Espacio | Reproducir / pausar |
| S | Dividir el clip seleccionado en el cursor |
| Supr | Eliminar clip (o pista si no hay clip) |
| Ctrl + D | Duplicar clip |
| Ctrl + X / C / V | Cortar / copiar / pegar clip en la pista seleccionada |
| Ctrl + Z / Ctrl + Y | Deshacer / rehacer |
| Ctrl + rueda | Zoom en la línea de tiempo |
| Inicio | Ir al principio |
| ← / → | Mover el clip seleccionado (Shift = 1 s) |

## Estructura

```
index.html        Interfaz principal
css/style.css     Tema visual oscuro
js/util.js        Utilidades: WAV, peaks, hash, IndexedDB, toasts
js/auth.js        Registro / inicio de sesión local
js/generator.js   Motor generativo de bases (Web Audio)
js/autotune.js    Afinación de voz (detección de tono + pitch shift)
js/engine.js      Reproducción, mezcla, exportación y grabación
js/editor.js      Estado del proyecto, lienzo, clips y edición
js/ui.js          Conexión de la interfaz con el editor
```

## Notas

- Cuentas y proyectos se guardan **en este navegador** (localStorage / IndexedDB). No hay nube.
- La "IA" genera la música con algoritmos de síntesis y patrones en el dispositivo; no requiere conexión.
- Formatos de grabación: los que soporte tu navegador (WebM/Opus en Chrome/Edge/Firefox, MP4 en Safari).
