# unicordis

PWA estática: HTML, CSS y JavaScript sin framework. No necesita servidor propio.

## Probarla en el computador
1. Abre una terminal en esta carpeta (`app`).
2. Corre `python -m http.server 8080`.
3. Abre http://localhost:8080 en Chrome. En el celular, con el PC en la misma red, usa la IP del PC.

## Dónde está cada cosa
- `contenido/config.json`: nombre del grupo, texto de la voz, `modoDemo` (muestra el selector de fecha; ponlo en `false` para el lanzamiento) y `agendaCsv` (enlace CSV de la hoja de Google publicada).
- `contenido/dias/AAAA-MM-DD.json`: una tarjeta por día. `estado` "borrador" muestra la etiqueta de borrador; "aprobado" la quita.
- `contenido/indice.json`: lista de días publicados (fecha, título, tema).
- `contenido/reto.json`: el reto de Navidad (aprobado el 21 dic 2026).
- `contenido/agenda.json`: agenda del grupo, se usa si no hay hoja de Google.
- `audio/AAAA-MM-DD.mp3`: audio de cada día; en la tarjeta va `"audio": "audio/AAAA-MM-DD.mp3"`.

## Agenda desde una hoja de Google
Columnas: fecha (AAAA-MM-DD), hora, actividad, lugar, llevar.
Archivo > Compartir > Publicar en la web > formato CSV, y pega el enlace en `agendaCsv`.

## Publicación
Publicada con GitHub Pages en https://luimanitru.github.io/unicordis/. Cada cambio en la rama `main` se publica solo.
