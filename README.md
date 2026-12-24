# AURA Studio 🎛️

Estación de producción y edición musical en el navegador, inspirada en la experiencia de un DAW
profesional tipo Adobe Audition, con un **modo Crear canciones** al estilo Suno. Funciona 100 % en el
cliente: tu audio no se sube a ningún servidor.

## Demo en vivo

🌐 **https://escaboot-pixel.github.io/aura-studio/**

## Funciones

- **Modo Crear canciones (estilo Suno)**: pulsa **✨ Crear** en la barra superior, describe tu idea o escribe la
  letra, elige estilo (Auto, Trap, Reggaetón, Romántica, Pop, Rock, Synthwave, Lo-Fi, Cumbia, Electrónica o
  Hip-Hop), duración (30 s a 2 min), BPM/tonalidad/escala opcionales y tipo de voz. AURA escribe la letra si la
  dejas vacía, compone arreglos, sintetiza batería, bajo, acordes, melodía y voz, masteriza, crea una portada
  procedural y guarda la canción en la **biblioteca** para reproducirla, descargar su **WAV 16 bits** u
  **abrirla en el Estudio** como pista editable.
  - **Voz IA**: corista sintético local por filtros de formantes vocales (estilizado; no es una voz humana real).
  - **Mi voz**: graba tu voz con el micrófono o sube un audio corto; se guarda como perfil en tu navegador y se
    usa como instrumento principal (vocal chops reales de tu muestra, afinados a la melodía). No se clona tu voz
    para cantar letras ni se envía a ningún servidor.
  - **Dúo** (Mi voz + corista sintético) o **Instrumental**.
  - La biblioteca y los perfiles de voz se guardan en IndexedDB (`aura-studio-songs` y `aura-studio-voices`);
    las canciones nuevas se reproducen al terminar y sobreviven a la recarga de la página.
- **Editor multipista** con línea de tiempo virtualizada (solo dibuja el tramo visible, aunque el proyecto dure horas),
  regla de tiempo, zoom, ajuste a rejilla configurable (compás, tiempo, ½ tiempo, ¼ de tiempo) y cursor reproducible.
- **Subir pistas** de audio (WAV, MP3, OGG, M4A… lo que soporte tu navegador) con selección múltiple o arrastrando
  archivos al editor.
- **Generar bases** en tres estilos: **Trap**, **Reggaetón** y **Romántica**, eligiendo BPM, compases y tonalidad.
  El motor sintetiza batería, 808s, acordes y melodía en tu propio equipo; la duración del clip coincide exactamente
  con los compases para poder repetirlo en bucle sin huecos. (Es síntesis algorítmica local, no un modelo de IA remoto).
- **Grabar voz** con el micrófono y colocarla en la línea de tiempo donde está el cursor.
- **Edición por clip**: mover, **arrastrar entre pistas**, recortar por ambos extremos, dividir en el cursor,
  **cortar/copiar/pegar entre pistas** (Ctrl+X / Ctrl+C / Ctrl+V), duplicar, eliminar, ganancia, fundidos de
  entrada/salida y renombrar.
- **Autotune con 3 estilos** (Natural, Pop y Trap): detecta el tono, lo ajusta a la tonalidad y escala elegidas y
  permite regular la intensidad. Se procesa en un **Web Worker** (la interfaz no se congela), muestra el progreso,
  se puede **cancelar** y se puede deshacer. En clips largos el resultado es una corrección por tono aproximada,
  no un afinado de estudio frase por frase.
- **Mezcla en vivo**: volumen, paneo, M/S y efectos (EQ de 3 bandas, compresor, saturación, reverb, delay)
  y volumen master se aplican **mientras suena** la reproducción, con **vúmetros** por pista y master.
- **Reproducción en bucle** del proyecto y **metrónomo** opcional.
- **Pistas ilimitadas**: crea pistas vacías, silencia/solo, o duplica una pista completa con sus clips.
- **Reparto en 3 líneas**: divide un clip (música o voz) en 3 partes iguales y las coloca en 3 pistas consecutivas,
  manteniendo el orden temporal para editar cada tramo por separado.
- **Exportar la mezcla a WAV** con calidad 16 bits, 24 bits o 32 bits float y frecuencia de 44.1 kHz o 48 kHz,
  con efectos, fundidos, paneo y volumen aplicados.
- **Cuentas locales** y **guardado de proyectos** (con su audio) en IndexedDB, con **autoguardado** de los proyectos
  ya guardados, aviso antes de cerrar con cambios sin guardar, **respaldo/importación `.aura`** y petición de
  almacenamiento persistente al navegador.
- **Mis proyectos** separados por cuenta (o invitado), con confirmación antes de eliminar.
- **Planes y administrador**: 3 canciones o bases gratis al día, plan **Premium** ilimitado por **S/ 10 al año**
  y panel de administrador para dar/quitar Premium, reiniciar límites, gestionar solicitudes y enviar mensajes de
  soporte. Todo es una **demostración local**: no hay pasarela de pago ni servidor.
- **PWA**: instalable y utilizable sin conexión tras la primera visita (service worker + caché offline).
- **Accesibilidad y móvil**: inspector en hoja inferior deslizante en pantallas pequeñas, foco visible, modales con
  `role="dialog"`, trampa de foco y cierre con Escape, avisos `aria-live`, etiquetas en botones de icono,
  respeto a `prefers-reduced-motion` y gestos táctiles (toca para seleccionar, arrastra un clip para moverlo,
  arrastra una zona vacía para desplazar la línea de tiempo).
- **Deshacer / rehacer** (incluidos sliders y presets, agrupados por gesto) y atajos de teclado.

> La primera cuenta creada en el navegador se convierte en administradora. Como no hay servidor,
> las cuentas y el panel de administrador gestionan los usuarios guardados en ese mismo navegador.

## Roles

- **Usuario**: 3 canciones o bases gratis al día y puede solicitar el Premium anual.
- **Administrador**: gestiona planes, límites, solicitudes y mensajes de soporte.
- **Super administrador**: todo lo anterior más nombrar/retirar administradores y reiniciar límites globales.

### Cuenta de super administrador

- Usuario: `admin`
- Contraseña por defecto: `Aura-Studio-2026!`

En el código **no se guarda la contraseña en claro**: solo el hash SHA-256 de `(contraseña + pepper)` en
`js/auth.js`. Aun así, ⚠️ **cámbiala antes de usar la app en público** editando el hash de `SUPER` en `js/auth.js`
(por ejemplo con `sha256("tu-nueva-clave::aura-studio")`). Al ser una app 100 % cliente, cualquier comprobación
de credenciales viaja en el código público y **no constituye seguridad real**; para producción haría falta un
backend con autenticación, sesiones y pagos. Las sesiones caducan a los 7 días.

> Nota para instalaciones anteriores: si ya existía la cuenta `admin` en el navegador con la clave antigua,
> esa clave antigua seguirá funcionando contra el hash almacenado localmente hasta que se restablezcan los datos
> del navegador. La clave antigua ya no aparece en el código.

## Cómo abrirla

Opción rápida: abre `index.html` con doble clic en Chrome, Edge o Firefox (el autotune usará el hilo principal
si el navegador bloquea Workers en `file://`).

Opción recomendada (micrófono, PWA, cuentas y guardado sin restricciones):

```bash
# desde esta carpeta
node serve.js
# o
python -m http.server 8080
# o
npx serve .
```

Luego abre <http://localhost:8080>.

> El micrófono, el service worker y algunas APIs necesitan un contexto seguro (`localhost` o HTTPS).

## Atajos

| Tecla | Acción |
| --- | --- |
| Espacio | Reproducir / pausar |
| S | Dividir el clip seleccionado en el cursor |
| Supr / Retroceso | Eliminar clip (o pista si no hay clip) |
| Ctrl + D | Duplicar clip |
| Ctrl + X / C / V | Cortar / copiar / pegar clip en la pista seleccionada |
| Ctrl + Z / Ctrl + Y | Deshacer / rehacer |
| Ctrl + S | Guardar el proyecto |
| Ctrl + rueda | Zoom en la línea de tiempo |
| Inicio | Ir al principio |
| ← / → | Mover el clip seleccionado (Shift = 1 s) |
| Escape | Cerrar el diálogo abierto |

## Estructura

```
index.html              Interfaz principal y metadatos (SEO / Open Graph / PWA)
manifest.webmanifest    Manifiesto de la app instalable
sw.js                   Service Worker (caché offline)
serve.js                Servidor local de desarrollo sin dependencias
assets/                 Iconos e imagen de portada
css/style.css           Tema visual oscuro y estilos responsive
js/util.js              Utilidades: WAV 16/24/32f, peaks, hash, Base64, IndexedDB, toasts
js/auth.js              Registro / inicio de sesión local, sesiones con caducidad
js/generator.js         Motor de síntesis de bases (Web Audio offline)
js/autotune-core.js     Núcleo de afinación (detección de tono + pitch-shift por granos)
js/autotune-worker.js   Web Worker que ejecuta el autotune fuera del hilo principal
js/autotune.js          Fachada del autotune (Worker con respaldo en hilo principal y cancelación)
js/songgen.js           Motor del modo Crear: letras, arreglos, síntesis, voz IA/formantes, mi voz, portadas
js/song-studio.js       Interfaz del modo Crear: compositor, biblioteca, perfiles de voz y reproductor
js/engine.js            Reproducción, mezcla en vivo, vúmetros, exportación y grabación
js/editor.js            Estado del proyecto, lienzo virtualizado, clips, edición y atajos
js/ui.js                Conexión de la interfaz, modales, cuentas, proyectos, respaldos y cambio de modo
```

## Notas y limitaciones

- Cuentas y proyectos se guardan **en este navegador** (localStorage / IndexedDB). No hay nube ni sincronización.
  Exporta un respaldo `.aura` desde «Mis proyectos» si quieres conservarlos.
- El plan Premium y el panel de administrador son una **demo local**: no se cobra ni se verifica ningún pago.
- La «IA» generadora y el modo Crear usan algoritmos de composición, síntesis y procesado locales; no hay backend,
  modelos descargados ni conexión necesaria. Las letras y los arreglos son plantillas generativas, no un modelo de
  lenguaje.
- **«Voz IA»** es un corista sintético por formantes vocales: suena estilizado y robótico a propósito, no pretende
  pasar por una voz humana real. **«Mi voz»** usa tu grabación real como muestra granular afinada a la melodía
  (no hace clonación de timbre ni canta letras nuevas); funciona mejor con una grabación limpia de 5–15 s, sin
  música de fondo.
- Las canciones de la biblioteca (WAV 16 bits, portada JPEG, letra y metadatos) y los perfiles de voz viven solo en
  IndexedDB de este navegador; si borras los datos del sitio o usas otro dispositivo, desaparecen. El WAV de una
  canción de 2 min ocupa ~21 MB, así que el navegador puede quedarse sin cuota de almacenamiento.
- La cuota diaria gratuita (3/día) es compartida entre las canciones del modo Crear y las bases de «Generar base».
- El autotune es una corrección de tono aproximada por clip (no edición nota a nota); en pasajes con mucho ruido
  o varias voces a la vez puede fallar la detección. Aun así, el resultado se puede deshacer.
- La exportación es WAV (16/24/32 bits float); no se exporta MP3/Ogg desde la app.
- Formatos de grabación: los que soporte tu navegador (WebM/Opus en Chrome/Edge/Firefox, MP4 en Safari).
