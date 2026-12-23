/* unicordis · app de formación diaria (PWA estática, sin servidor).
   Contenido: contenido/*.json. Datos de cada persona: solo en su celular (localStorage). */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TZ = 'America/Bogota';

const COLORES = {
  blanco:  { bg: '#F3ECDD', ink: '#1C2B45', acento: '#E0A93B', nombre: 'Blanco' },
  morado:  { bg: '#5E3A82', ink: '#FFFFFF', acento: '#E0A93B', nombre: 'Morado' },
  verde:   { bg: '#2F7A52', ink: '#FFFFFF', acento: '#F2D27A', nombre: 'Verde' },
  rojo:    { bg: '#B3263A', ink: '#FFFFFF', acento: '#F2D27A', nombre: 'Rojo' },
  rosado:  { bg: '#D98BA8', ink: '#1C2B45', acento: '#FFFFFF', nombre: 'Rosado' },
};
const TEMAS = { biblia: { n: 'Biblia', c: '#C8304F' }, doctrina: { n: 'Doctrina', c: '#1C2B45' }, moral: { n: 'Vida cristiana', c: '#E0A93B' } };

const estado = { config: null, indice: [], reto: null, tab: 'hoy', cacheDias: {}, filtro: 'todos', instalar: null };

/* ---------- utilidades de fecha ---------- */
function hoyISO() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return p; // AAAA-MM-DD
}
function fechaActiva() {
  if (estado.config?.modoDemo) {
    const f = sessionStorage.getItem('uc_demo_fecha');
    if (f) return f;
  }
  return hoyISO();
}
function aFecha(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, 12)); }
function sumarDias(iso, n) { const d = aFecha(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function fechaLarga(iso) {
  return new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(aFecha(iso));
}
function fechaCorta(iso) {
  return new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(aFecha(iso));
}

/* ---------- almacenamiento local ---------- */
const guardado = {
  leer(k, def) { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } },
  escribir(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin espacio: se ignora */ } },
};
function registrarVisita() {
  const hoy = hoyISO();
  const v = new Set(guardado.leer('uc_visitas', []));
  if (!v.has(hoy)) { v.add(hoy); guardado.escribir('uc_visitas', [...v].sort().slice(-400)); }
}
function racha() {
  const v = new Set(guardado.leer('uc_visitas', []));
  let d = hoyISO();
  if (!v.has(d)) d = sumarDias(d, -1);
  let n = 0;
  while (v.has(d)) { n++; d = sumarDias(d, -1); }
  return n;
}
function favs() { return new Set(guardado.leer('uc_favs', [])); }
function alternarFav(fecha) {
  const f = favs();
  f.has(fecha) ? f.delete(fecha) : f.add(fecha);
  guardado.escribir('uc_favs', [...f].sort());
  return f.has(fecha);
}

/* ---------- carga de contenido ---------- */
async function json(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return r.json();
}
async function dia(fecha) {
  if (estado.cacheDias[fecha] !== undefined) return estado.cacheDias[fecha];
  try { estado.cacheDias[fecha] = await json(`contenido/dias/${fecha}.json`); }
  catch { estado.cacheDias[fecha] = null; }
  return estado.cacheDias[fecha];
}

/* ---------- interfaz general ---------- */
function toast(t) {
  const el = $('#toast'); el.textContent = t; el.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), 2600);
}
function pintarRacha() { $('#racha-n').textContent = racha(); }
function aplicarColor(color) {
  const c = COLORES[color] || COLORES.blanco;
  document.documentElement.style.setProperty('--lit', c.bg);
  document.documentElement.style.setProperty('--lit-ink', c.ink);
}
function irA(tab) {
  estado.tab = tab;
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  render();
  window.scrollTo({ top: 0 });
}

async function render() {
  const v = $('#vista');
  if (estado.tab === 'hoy') return renderHoy(v, fechaActiva());
  if (estado.tab === 'reto') return renderReto(v);
  if (estado.tab === 'agenda') return renderAgenda(v);
  if (estado.tab === 'archivo') return renderArchivo(v);
}

/* ---------- HOY: tarjeta del día ---------- */
async function renderHoy(v, fecha, desdeArchivo = false) {
  v.innerHTML = '<div class="vacio">Cargando…</div>';
  const d = await dia(fecha);
  if (!d) {
    const ultimo = estado.indice.filter((x) => x.fecha <= fecha).at(-1);
    v.innerHTML = `<div class="vacio"><div class="big">♡</div>
      <p>La tarjeta de ${esc(fechaLarga(fecha))} todavía no está publicada.</p>
      ${ultimo ? `<button class="btn prim" data-ir="${ultimo.fecha}">Ver la última tarjeta</button>` : ''}</div>` + bloqueInstalar();
    $('[data-ir]', v)?.addEventListener('click', (e) => renderHoy(v, e.target.dataset.ir, true));
    conectarInstalar(v);
    return;
  }
  aplicarColor(d.color);
  const esFav = favs().has(fecha);
  const lect = d.lecturas?.items?.length ? `
    <section class="lecturas">
      <h3>Lecturas de la misa</h3>
      <ul class="citas">${d.lecturas.items.map((l) => `<li><span>${esc(l.tipo)}</span> <span class="ref">${esc(l.ref)}</span></li>`).join('')}</ul>
      ${d.lecturas.url ? `<a class="btn prim leer" href="${esc(d.lecturas.url)}" target="_blank" rel="noopener">Leer las lecturas de hoy</a>` : ''}
      ${d.lecturas.fuente ? `<div class="fuente">${esc(d.lecturas.fuente)}</div>` : ''}
    </section>` : '';
  v.innerHTML = `
    <article class="card">
      <div class="card-head">
        <div class="fecha">${esc(fechaLarga(fecha))}</div>
        <div class="celebra">${esc(d.celebracion || '')}</div>
        <div class="tiempo">${esc(d.tiempo || '')}${d.color ? ' · color ' + esc((COLORES[d.color] || {}).nombre || d.color).toLowerCase() : ''}</div>
      </div>
      <div class="card-body">
        ${d.estado !== 'aprobado' ? '<span class="borrador">Borrador · pendiente de aprobación</span>' : ''}
        <h1 class="titulo">${esc(d.titulo)}</h1>
        ${bloqueAudio(d)}
        <blockquote class="cita"><p>«${esc(d.cita?.texto)}»</p><cite>${esc(d.cita?.ref)}${estado.config?.biblia ? ' · ' + esc(estado.config.biblia.split(',')[0]) : ''}</cite></blockquote>
        <div class="bloque"><h3>Para pensar</h3><p>${esc(d.reflexion)}</p></div>
        <div class="bloque"><h3>Pregunta del día</h3><p>${esc(d.pregunta)}</p></div>
        <div class="bloque accion"><h3>Hoy hago esto</h3><p>${esc(d.accion)}</p></div>
        ${d.catecismo ? `<div class="cec">Para profundizar: ${esc(d.catecismo)}</div>` : ''}
        ${lect}
      </div>
      <div class="acciones">
        <button class="btn prim" id="compartir">Compartir</button>
        <button class="btn ${esFav ? 'on' : ''}" id="fav">${esFav ? '♥ Guardada' : '♡ Guardar'}</button>
      </div>
    </article>
    ${desdeArchivo ? '<button class="btn" id="volver" style="margin-top:12px;width:100%">← Volver al archivo</button>' : ''}
    ${bloqueInstalar()}`;
  $('#fav').onclick = (e) => {
    const on = alternarFav(fecha);
    e.target.classList.toggle('on', on);
    e.target.textContent = on ? '♥ Guardada' : '♡ Guardar';
    toast(on ? 'Tarjeta guardada' : 'Quitada de guardadas');
  };
  $('#compartir').onclick = () => compartir(d, fecha);
  $('#volver')?.addEventListener('click', () => irA('archivo'));
  conectarAudio(d, fecha);
  conectarInstalar(v);
}

function bloqueAudio(d) {
  if (!d.audio) return '';
  return `<div class="audio-box"><button class="play" id="play" aria-label="Reproducir">▶</button>
    <div class="audio-info"><div class="t">Escuchar la reflexión</div>
    <div class="s">${esc(estado.config?.vozEtiqueta || 'Voz generada')}</div>
    <div class="barra"><i id="barra"></i></div></div></div>`;
}
function conectarAudio(d, fecha) {
  const btn = $('#play'); if (!btn) return;
  const a = $('#audio');
  const src = new URL(d.audio, location.href).href;
  const sync = () => { btn.textContent = a.paused ? '▶' : '❚❚'; };
  btn.onclick = async () => {
    if (a.src !== src) { a.src = src; }
    if (a.paused) {
      try { await a.play(); } catch { toast('No se pudo reproducir el audio'); }
      if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: d.titulo, artist: estado.config?.vozEtiqueta || 'unicordis', album: 'unicordis · ' + fechaCorta(fecha),
          artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
        });
      }
    } else a.pause();
    sync();
  };
  a.onplay = a.onpause = a.onended = sync;
  a.ontimeupdate = () => { const b = $('#barra'); if (b && a.duration) b.style.width = (100 * a.currentTime / a.duration) + '%'; };
  if (a.src === src) sync();
}

/* ---------- compartir como imagen ---------- */
function partirLineas(ctx, texto, ancho) {
  const palabras = String(texto).split(/\s+/); const lineas = []; let l = '';
  for (const p of palabras) {
    const prueba = l ? l + ' ' + p : p;
    if (ctx.measureText(prueba).width > ancho && l) { lineas.push(l); l = p; } else l = prueba;
  }
  if (l) lineas.push(l);
  return lineas;
}
async function cargarImagen(src) {
  return new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = src; });
}
async function imagenTarjeta(d, fecha) {
  await document.fonts.ready;
  const W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const col = COLORES[d.color] || COLORES.blanco;
  const raya = col.acento === '#FFFFFF' ? '#E0A93B' : col.acento;
  x.fillStyle = col.bg; x.fillRect(0, 0, W, H);
  // encabezado sobre el color del día
  x.fillStyle = col.ink; x.textAlign = 'center';
  x.font = '400 40px Poppins'; x.fillText(fechaLarga(fecha), W / 2, 160);
  x.font = '600 50px Poppins'; x.fillText(d.celebracion || d.tiempo || '', W / 2, 232);
  // hoja blanca con el contenido centrado
  const m = 70, top = 300, bottom = H - 190, ancho = W - 2 * m;
  x.fillStyle = '#FFFFFF'; x.beginPath(); x.roundRect(m, top, ancho, bottom - top, 48); x.fill();
  const bloques = [];
  x.font = '600 66px Poppins';
  partirLineas(x, d.titulo, ancho - 120).slice(0, 3).forEach((l) => bloques.push({ t: l, f: '600 66px Poppins', c: '#1C2B45', h: 82 }));
  bloques.push({ raya: true, h: 110 });
  x.font = '300 54px Poppins';
  partirLineas(x, '«' + (d.cita?.texto || '') + '»', ancho - 140).slice(0, 8).forEach((l) => bloques.push({ t: l, f: '300 54px Poppins', c: '#1C2B45', h: 74 }));
  bloques.push({ t: d.cita?.ref || '', f: '600 40px Poppins', c: '#9B2242', h: 120, antes: 24 });
  if (d.accion) {
    bloques.push({ t: 'HOY HAGO ESTO', f: '600 30px Poppins', c: '#5B6472', h: 60 });
    x.font = '400 40px Poppins';
    partirLineas(x, d.accion, ancho - 160).slice(0, 4).forEach((l) => bloques.push({ t: l, f: '400 40px Poppins', c: '#1C2B45', h: 56 }));
  }
  const logoH = 150;
  const total = bloques.reduce((s, b) => s + b.h + (b.antes || 0), 0);
  let y = top + Math.max(90, (bottom - top - logoH - total) / 2) + 50;
  for (const b of bloques) {
    y += b.antes || 0;
    if (b.raya) { x.fillStyle = raya; x.fillRect(W / 2 - 60, y - 20, 120, 8); }
    else { x.font = b.f; x.fillStyle = b.c; x.fillText(b.t, W / 2, y); }
    y += b.h;
  }
  // logo dentro de la hoja, abajo
  try {
    const logo = await cargarImagen('icons/logo.svg');
    const lw = 420, lh = lw * logo.height / logo.width;
    x.drawImage(logo, (W - lw) / 2, bottom - 70 - lh * 0.75, lw, lh);
  } catch { x.fillStyle = '#1C2B45'; x.font = '600 60px Poppins'; x.fillText('unicordis', W / 2, bottom - 80); }
  // pie sobre el color del día
  x.fillStyle = col.ink; x.font = '400 36px Poppins';
  x.fillText(estado.config?.grupo ? 'unicordis · ' + estado.config.grupo : 'unicordis', W / 2, H - 90);
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
async function compartir(d, fecha) {
  const url = estado.config?.urlPublica || location.href.split('#')[0];
  const texto = `${d.titulo}\n«${d.cita?.texto}» (${d.cita?.ref})\n\nHoy hago esto: ${d.accion}\n\n${url}`;
  try {
    toast('Preparando la imagen…');
    const blob = await imagenTarjeta(d, fecha);
    const archivo = new File([blob], `unicordis-${fecha}.png`, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
      await navigator.share({ files: [archivo], text: texto });
      return;
    }
    // Sin compartir con archivos (computador): se descarga la imagen y se copia el texto.
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = archivo.name; a.click();
    try { await navigator.clipboard.writeText(texto); toast('Imagen descargada y texto copiado'); } catch { toast('Imagen descargada'); }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
    if (navigator.share) { try { await navigator.share({ text: texto }); return; } catch { return; } }
    toast('No se pudo compartir en este navegador');
  }
}

/* ---------- RETO ---------- */
async function renderReto(v) {
  if (!estado.reto) { try { estado.reto = await json('contenido/reto.json'); } catch { estado.reto = null; } }
  const r = estado.reto;
  if (!r) { v.innerHTML = '<div class="vacio">El reto todavía no está publicado.</div>'; return; }
  const hechos = guardado.leer('uc_reto_' + r.id, {});
  const n = r.pasos.filter((p) => hechos[p.n]).length;
  const hoy = fechaActiva();
  v.innerHTML = `
    <h2 class="sec">${esc(r.titulo)}</h2>
    <p class="sub">${esc(r.subtitulo || '')}</p>
    ${r.estado !== 'aprobado' ? '<span class="borrador">Borrador · pendiente de aprobación</span>' : ''}
    <div class="progreso" aria-label="${n} de ${r.pasos.length}"><i style="width:${100 * n / r.pasos.length}%"></i></div>
    <p class="sub">${n} de ${r.pasos.length} pasos hechos</p>
    ${r.pasos.map((p) => {
      const bloqueado = p.fecha > hoy && !estado.config?.modoDemo;
      return `<label class="paso ${p.fecha === hoy ? 'hoy' : ''} ${bloqueado ? 'bloq' : ''}">
        <input type="checkbox" data-n="${p.n}" ${hechos[p.n] ? 'checked' : ''} ${bloqueado ? 'disabled' : ''}>
        <div><div class="d">Paso ${p.n} · ${esc(fechaCorta(p.fecha))}${p.celebracion ? ' · ' + esc(p.celebracion) : ''}</div>
        <div class="t">${esc(p.titulo)}</div><div class="r">${esc(p.ref)}</div>
        <div class="a">${esc(p.accion)}</div></div></label>`;
    }).join('')}`;
  v.querySelectorAll('input[data-n]').forEach((cb) => {
    cb.onchange = () => {
      const h = guardado.leer('uc_reto_' + r.id, {});
      h[cb.dataset.n] = cb.checked; guardado.escribir('uc_reto_' + r.id, h);
      renderReto(v);
      if (cb.checked) toast('¡Paso hecho!');
    };
  });
}

/* ---------- AGENDA ---------- */
function parseCSV(txt) {
  const filas = []; let f = [], c = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { f.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; f.push(c); filas.push(f); f = []; c = ''; }
    else c += ch;
  }
  if (c || f.length) { f.push(c); filas.push(f); }
  const [cab, ...resto] = filas.filter((r) => r.some((x) => x.trim()));
  const k = cab.map((h) => h.trim().toLowerCase());
  return resto.map((r) => Object.fromEntries(k.map((h, i) => [h, (r[i] || '').trim()])));
}
async function cargarAgenda() {
  const url = estado.config?.agendaCsv;
  if (url) {
    try { const r = await fetch(url, { cache: 'no-cache' }); if (r.ok) return { eventos: parseCSV(await r.text()), ejemplo: false }; } catch { /* sin conexión: se usa la copia */ }
  }
  try { return await json('contenido/agenda.json'); } catch { return { eventos: [] }; }
}
async function renderAgenda(v) {
  v.innerHTML = '<div class="vacio">Cargando…</div>';
  const ag = await cargarAgenda();
  const hoy = hoyISO();
  const proximos = (ag.eventos || []).filter((e) => (e.fecha || '') >= hoy).sort((a, b) => (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')));
  v.innerHTML = `<h2 class="sec">Agenda de ${esc(estado.config?.grupo || 'el grupo')}</h2>
    <p class="sub">Próximas actividades.${ag.ejemplo ? ' Estos eventos son de ejemplo.' : ''}</p>
    ${proximos.length ? proximos.map((e) => {
      const d = aFecha(e.fecha);
      const dd = new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', day: 'numeric' }).format(d);
      const mm = new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', month: 'short' }).format(d);
      return `<div class="evento"><div class="cal"><b>${dd}</b><span>${esc(mm)}</span></div>
        <div><div class="t">${esc(e.actividad)}</div>
        <div class="m">${esc(fechaLarga(e.fecha))}${e.hora ? ' · ' + esc(e.hora) : ''}${e.lugar ? ' · ' + esc(e.lugar) : ''}</div>
        ${e.llevar ? `<div class="m">Llevar: ${esc(e.llevar)}</div>` : ''}</div></div>`;
    }).join('') : '<div class="vacio">No hay actividades próximas.</div>'}`;
}

/* ---------- ARCHIVO ---------- */
function renderArchivo(v) {
  const hoy = fechaActiva();
  const f = favs();
  const lista = estado.indice.filter((x) => x.fecha <= hoy || estado.config?.modoDemo).slice().reverse()
    .filter((x) => estado.filtro === 'todos' || (estado.filtro === 'favs' ? f.has(x.fecha) : x.tema === estado.filtro));
  const chip = (k, n) => `<button class="chip ${estado.filtro === k ? 'on' : ''}" data-f="${k}">${n}</button>`;
  v.innerHTML = `<h2 class="sec">Archivo</h2><p class="sub">Tarjetas anteriores por fecha y por tema.</p>
    <div class="chips">${chip('todos', 'Todas')}${Object.entries(TEMAS).map(([k, t]) => chip(k, t.n)).join('')}${chip('favs', '♥ Guardadas')}</div>
    ${lista.length ? lista.map((x) => `<button class="item" data-fecha="${x.fecha}">
      <span class="pt" style="background:${(TEMAS[x.tema] || {}).c || '#999'}"></span>
      <span><span class="t">${esc(x.titulo)}</span><br><span class="d">${esc(fechaLarga(x.fecha))} · ${esc((TEMAS[x.tema] || {}).n || '')}</span></span>
      ${f.has(x.fecha) ? '<span class="fav">♥</span>' : ''}</button>`).join('') : '<div class="vacio">No hay tarjetas en este filtro.</div>'}`;
  v.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { estado.filtro = b.dataset.f; renderArchivo(v); }; });
  v.querySelectorAll('[data-fecha]').forEach((b) => { b.onclick = () => { window.scrollTo({ top: 0 }); renderHoy(v, b.dataset.fecha, true); }; });
}

/* ---------- instalar ---------- */
const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function bloqueInstalar() {
  if (instalada()) return '';
  if (esIOS) return `<div class="aviso instalar"><b>Tenerla en tu iPhone</b>
    En Safari toca Compartir, luego «Agregar a pantalla de inicio» y después «Agregar».</div>`;
  if (estado.instalar) return '<button class="btn prim instalar" id="instalar" style="width:100%">Instalar unicordis en este celular</button>';
  return '';
}
function conectarInstalar(v) {
  const b = $('#instalar', v); if (!b) return;
  b.onclick = async () => { estado.instalar.prompt(); await estado.instalar.userChoice; estado.instalar = null; b.remove(); };
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); estado.instalar = e; if (estado.tab === 'hoy') render(); });

/* ---------- arranque ---------- */
async function iniciar() {
  try { estado.config = await json('contenido/config.json'); } catch { estado.config = {}; }
  try { estado.indice = (await json('contenido/indice.json')).dias || []; } catch { estado.indice = []; }
  $('#grupo').textContent = estado.config.grupo ? '· ' + estado.config.grupo : '';
  document.title = estado.config.grupo ? `unicordis · ${estado.config.grupo}` : 'unicordis';
  if (estado.config.modoDemo) {
    // En la vista previa, si hoy no hay tarjeta, se abre la primera publicada.
    if (!sessionStorage.getItem('uc_demo_fecha') && estado.indice.length && !estado.indice.some((x) => x.fecha === hoyISO())) {
      sessionStorage.setItem('uc_demo_fecha', estado.indice[0].fecha);
    }
    const bar = $('#demo-bar'); bar.hidden = false;
    const inp = $('#demo-fecha'); inp.value = fechaActiva();
    inp.onchange = () => { if (inp.value) { sessionStorage.setItem('uc_demo_fecha', inp.value); render(); } };
    $('#demo-hoy').onclick = () => { sessionStorage.removeItem('uc_demo_fecha'); inp.value = hoyISO(); render(); };
  }
  registrarVisita(); pintarRacha();
  $('#racha').onclick = () => { const n = racha(); toast(n === 1 ? '1 día seguido. ¡Vuelve mañana!' : `${n} días seguidos. ¡Sigue así!`); };
  document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => irA(b.dataset.tab); });
  render();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(() => {
      // Guarda para leer sin conexión las tarjetas de los últimos días y de los próximos ya publicados.
      const hoy = hoyISO();
      const urls = estado.indice.filter((x) => x.fecha >= sumarDias(hoy, -14) && x.fecha <= sumarDias(hoy, 7)).map((x) => `contenido/dias/${x.fecha}.json`);
      navigator.serviceWorker.ready.then((r) => r.active && r.active.postMessage({ tipo: 'precargar', urls: [...urls, 'contenido/reto.json', 'contenido/agenda.json'] }));
    }).catch(() => {});
  }
}
iniciar();
