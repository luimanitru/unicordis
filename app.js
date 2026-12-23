/* unicordis · app para grupos católicos: un rato diario con la Palabra para vivir con un solo corazón (PWA estática, sin servidor).
   El grupo se configura en contenido/config.json.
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
/* Uso de cada color según la Ordenación General del Misal Romano, n. 346. */
const SENTIDO_COLOR = {
  blanco: 'Se usa en los tiempos de Navidad y de Pascua, en las celebraciones del Señor que no son de su Pasión, en las de la Virgen María, de los ángeles y de los santos que no fueron mártires. Expresa alegría y luz.',
  rojo: 'Se usa el Domingo de Ramos, el Viernes Santo, en Pentecostés, en las fiestas de los apóstoles y evangelistas y en las de los mártires. Recuerda la sangre de los mártires y el fuego del Espíritu Santo.',
  morado: 'Se usa en Adviento y en Cuaresma. Invita a preparar el corazón y a la conversión.',
  verde: 'Se usa en el Tiempo Ordinario. Habla de esperanza y del crecimiento de la vida cristiana.',
  rosado: 'Puede usarse el tercer domingo de Adviento y el cuarto domingo de Cuaresma. Anuncia que la alegría de la fiesta está cerca.',
};
const TEMAS = { biblia: { n: 'Biblia', c: '#C8304F' }, doctrina: { n: 'Doctrina', c: '#1C2B45' }, moral: { n: 'Vida cristiana', c: '#E0A93B' } };
const LETRAS = [['A−', 0.9], ['A', 1], ['A+', 1.15], ['A++', 1.3]];
const HORAS = [6, 7, 12, 18, 20, 21];

const estado = { config: null, indice: [], reto: null, tab: 'hoy', cacheDias: {}, filtro: 'todos', instalar: null, reloj: null, grupo: null, avisos: [], nube: null };

/* ---------- utilidades de fecha ---------- */
function hoyISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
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
function diasEntre(a, b) { return Math.round((aFecha(b) - aFecha(a)) / 86400000); }
/* Instante en que empieza un día en Bogotá (UTC-5, sin horario de verano). */
function inicioDia(iso, hora = 0) { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, hora + 5)); }
function fechaLarga(iso) {
  return new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(aFecha(iso));
}
const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);
function fechaCorta(iso) {
  return new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(aFecha(iso));
}
function saludo() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
}

/* ---------- almacenamiento local ---------- */
const guardado = {
  leer(k, def) { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } },
  escribir(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin espacio: se ignora */ }
    if (estado.grupo && (CLAVES_NUBE.has(k) || k.startsWith('uc_reto_'))) programarSubida();
  },
};
function registrarVisita() {
  const hoy = hoyISO();
  const v = new Set(guardado.leer('uc_visitas', []));
  if (v.has(hoy)) return false;
  v.add(hoy); guardado.escribir('uc_visitas', [...v].sort().slice(-400));
  return true;
}
const leidas = () => new Set(guardado.leer('uc_leidas', []));
function marcarLeida(fecha) {
  const l = leidas(); if (l.has(fecha)) return;
  l.add(fecha); guardado.escribir('uc_leidas', [...l].sort());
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
const nombre = () => String(guardado.leer('uc_nombre', '') || '').trim();
const diario = () => guardado.leer('uc_diario', {});

/* "Lo hice": si el día tiene paso del reto, marca ese paso; si no, se guarda aparte. */
function pasoDe(fecha) { return estado.reto?.pasos?.find((p) => p.fecha === fecha) || null; }
function retoHechos() { return estado.reto ? guardado.leer('uc_reto_' + estado.reto.id, {}) : {}; }
function estaHecho(fecha) {
  const p = pasoDe(fecha);
  return p ? !!retoHechos()[p.n] : !!guardado.leer('uc_hechos', {})[fecha];
}
function marcarHecho(fecha, si) {
  const p = pasoDe(fecha);
  if (p) { const h = retoHechos(); h[p.n] = si; guardado.escribir('uc_reto_' + estado.reto.id, h); }
  else { const h = guardado.leer('uc_hechos', {}); h[fecha] = si; guardado.escribir('uc_hechos', h); }
}
function avanceReto() {
  const r = estado.reto; if (!r) return null;
  const h = retoHechos();
  return { n: r.pasos.filter((p) => h[p.n]).length, total: r.pasos.length };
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
const publicada = (fecha) => estado.indice.some((x) => x.fecha === fecha) && (fecha <= hoyISO() || estado.config?.modoDemo);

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
function temaOscuro() {
  const t = guardado.leer('uc_tema', 'auto');
  return t === 'oscuro' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
}
function aplicarTema() {
  const t = guardado.leer('uc_tema', 'auto');
  if (t === 'claro' || t === 'oscuro') document.documentElement.dataset.tema = t; else delete document.documentElement.dataset.tema;
  const logo = temaOscuro() ? 'icons/logo-oscuro.svg' : 'icons/logo.svg';
  document.querySelectorAll('img.logo, img.logo-g').forEach((i) => { i.src = logo; });
  $('meta[name="theme-color"]')?.setAttribute('content', temaOscuro() ? '#0F1520' : '#1C2B45');
}
function animar(v) { v.classList.remove('entra'); void v.offsetWidth; v.classList.add('entra'); }
function irA(tab, extra) {
  estado.tab = tab;
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  window.scrollTo({ top: 0 });
  render(extra);
}
async function render(extra = {}) {
  clearInterval(estado.reloj);
  callar();
  estado.historia?.cerrar(true);
  const v = $('#vista');
  animar(v);
  if (estado.tab === 'hoy') return renderHoy(v, extra.fecha || fechaActiva(), extra.origen, extra.abrir);
  if (estado.tab === 'reto') return renderReto(v, true);
  if (estado.tab === 'agenda') return renderAgenda(v);
  if (estado.tab === 'archivo') return renderArchivo(v);
}

/* Corazones que salen desde un botón para celebrar. */
function celebrar(el, mucho = false) {
  const fx = $('#fx'); if (!fx) return;
  const r = el ? el.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const n = mucho ? 34 : 14;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.textContent = i % 3 === 0 ? '✦' : '♥';
    s.style.color = i % 2 ? '#C8304F' : '#E0A93B';
    s.style.left = cx + 'px'; s.style.top = cy + 'px';
    const ang = Math.random() * Math.PI * 2, dist = (mucho ? 160 : 90) + Math.random() * (mucho ? 160 : 70);
    s.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
    s.style.setProperty('--dy', Math.sin(ang) * dist - 60 + 'px');
    s.style.setProperty('--rot', (Math.random() * 80 - 40) + 'deg');
    s.style.animationDelay = Math.random() * 120 + 'ms';
    fx.appendChild(s);
    setTimeout(() => s.remove(), 1600);
  }
  if (navigator.vibrate) { try { navigator.vibrate(mucho ? [30, 40, 30] : 20); } catch { /* sin vibración */ } }
}

/* ---------- hoja inferior ---------- */
function abrirHoja(html, alCerrar) {
  const h = $('#hoja'), velo = $('#velo');
  h.innerHTML = `<div class="asa"></div><button class="cerrar" type="button" aria-label="Cerrar">✕</button>${html}`;
  h.hidden = false; velo.hidden = false; h.scrollTop = 0;
  const cerrar = () => { h.hidden = true; velo.hidden = true; h.innerHTML = ''; document.removeEventListener('keydown', tecla); if (alCerrar) alCerrar(); };
  const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
  document.addEventListener('keydown', tecla);
  $('.cerrar', h).onclick = cerrar; velo.onclick = cerrar;
  abrirHoja.cerrar = cerrar;
  return h;
}
const SVG_CORAZON = `<svg viewBox="0 0 24 24" class="corazon" aria-hidden="true"><defs>
  <clipPath id="ci"><rect x="0" y="0" width="12" height="24"/></clipPath><clipPath id="cd"><rect x="12" y="0" width="12" height="24"/></clipPath></defs>
  <path clip-path="url(#ci)" fill="#C8304F" d="M12 21.2S3.2 15.9 2.2 10.3C1.5 6.6 4 3.8 7.1 3.8c2 0 3.6 1.1 4.9 2.9 1.3-1.8 2.9-2.9 4.9-2.9 3.1 0 5.6 2.8 4.9 6.5-1 5.6-9.8 10.9-9.8 10.9z"/>
  <path clip-path="url(#cd)" fill="#E0A93B" d="M12 21.2S3.2 15.9 2.2 10.3C1.5 6.6 4 3.8 7.1 3.8c2 0 3.6 1.1 4.9 2.9 1.3-1.8 2.9-2.9 4.9-2.9 3.1 0 5.6 2.8 4.9 6.5-1 5.6-9.8 10.9-9.8 10.9z"/></svg>`;
const COMO = `<ol class="pasos-como">
  <li><span class="n">1</span><div><b>Lee la tarjeta del día</b><span>Una cita de la Biblia, una reflexión corta y las lecturas de la misa.</span></div></li>
  <li><span class="n r">2</span><div><b>Responde y actúa</b><span>Escribe tu respuesta a la pregunta (solo la ves tú) y haz la acción del día.</span></div></li>
  <li><span class="n g">3</span><div><b>Toca «Lo hice»</b><span>Sumas un paso del reto. Tu racha ♥ cuenta los días seguidos que entras.</span></div></li>
</ol>`;

function hojaBienvenida() {
  const h = abrirHoja(`<div class="bienvenida">
    <img class="logo-g" src="${temaOscuro() ? 'icons/logo-oscuro.svg' : 'icons/logo.svg'}" alt="unicordis">
    <h2>Te damos la bienvenida</h2>
    <p class="chica">Una app para grupos católicos: un rato corto cada día con la Palabra para vivir con un solo corazón, en sintonía con tu grupo${nombreGrupo() ? `, <b>${esc(nombreGrupo())}</b>` : ''}.</p>
    ${COMO}
    <label for="bv-nombre">¿Cómo quieres que te salude? (opcional)</label>
    <input type="text" id="bv-nombre" maxlength="30" autocomplete="given-name" placeholder="Tu nombre" value="${esc(nombre())}">
    <button class="btn prim ancho" id="bv-ok" type="button">Ver cómo se usa (1 minuto)</button>
    <button class="btn ancho" id="bv-saltar" type="button">Entrar directo</button>
    <p class="chica" style="margin-top:10px">${conNube() ? 'Lo que escribes se queda solo en este celular.' : 'Lo que escribes y marcas se guarda solo en este celular.'}</p>
  </div>`, () => {
    guardado.escribir('uc_bienvenida', true);
    if (estado.tourPendiente) { estado.tourPendiente = false; iniciarRecorrido(); } else if (estado.tab === 'hoy') render();
  });
  const guardarNombre = () => guardado.escribir('uc_nombre', $('#bv-nombre', h).value.trim());
  $('#bv-ok', h).onclick = () => { guardarNombre(); estado.tourPendiente = true; abrirHoja.cerrar(); };
  $('#bv-saltar', h).onclick = () => { guardarNombre(); abrirHoja.cerrar(); };
}

function hojaColor(color) {
  const c = COLORES[color]; if (!c) return;
  abrirHoja(`<h2>¿Por qué el color ${esc(c.nombre.toLowerCase())}?</h2>
    <p>Cada tiempo y cada fiesta de la Iglesia tiene un color. Lo ves en la ropa del sacerdote y en el altar.</p>
    <p><b>${esc(c.nombre)}.</b> ${esc(SENTIDO_COLOR[color] || '')}</p>
    <p class="chica">Fuente: Ordenación General del Misal Romano, n. 346.</p>`);
}
function hojaCatecismo(ref) {
  abrirHoja(`<h2>Para profundizar</h2>
    <p>El Catecismo de la Iglesia Católica reúne lo que la Iglesia cree, celebra, vive y ora. Está dividido en párrafos numerados.</p>
    <p>Hoy te sugerimos leer: <b>${esc(ref)}</b>.</p>
    <a class="btn prim ancho" href="https://www.vatican.va/archive/catechism_sp/index_sp.html" target="_blank" rel="noopener">Abrir el Catecismo en la página del Vaticano</a>`);
}

function hojaRacha() {
  const v = new Set(guardado.leer('uc_visitas', []));
  const hoy = hoyISO(); const n = racha();
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(hoy, i - 6));
  const ini = (iso) => new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', weekday: 'narrow' }).format(aFecha(iso)).toUpperCase();
  const a = avanceReto();
  abrirHoja(`<h2>Tu racha: ${n} ${n === 1 ? 'día seguido' : 'días seguidos'}</h2>
    <p class="chica">Cuenta los días seguidos que abres unicordis. Si un día no entras, empieza otra vez.</p>
    <div class="puntos">${dias.map((d) => `<div><i class="${v.has(d) ? 'si' : ''}"></i>${d === hoy ? 'Hoy' : ini(d)}</div>`).join('')}</div>
    ${a ? `<p style="text-align:center;margin-top:12px">Pasos del reto hechos: <b>${a.n} de ${a.total}</b></p>` : ''}`);
}

function celebrarRacha() {
  const n = racha(); const hitos = guardado.leer('uc_hitos', []);
  if (![3, 7, 14].includes(n) || hitos.includes(n)) return;
  guardado.escribir('uc_hitos', [...hitos, n]);
  setTimeout(() => { celebrar($('#racha'), n >= 7); toast(n === 14 ? '¡14 días seguidos! Hiciste todo el camino.' : `¡${n} días seguidos! Tu racha crece.`); }, 700);
}
/* ---------- recorrido guiado sobre la app real ---------- */
const PASOS_TOUR = [
  { sel: '.tabs', t: 'Cuatro secciones', x: 'Abajo te mueves entre Hoy, Reto, Agenda y Archivo.', antes: 'hoy' },
  { sel: '.portada', t: 'La tarjeta del día', x: 'Cada día se abre una tarjeta nueva. Toca el botón dorado y la recorres en cinco pantallas, como un estado.' },
  { sel: '.hz-barras', t: 'Avanza con toques', x: 'Toca a la derecha para seguir y a la izquierda para volver. Las barras de arriba te dicen cuánto falta.', antes: 'h0' },
  { sel: '#hz-voz, #hz-play', t: '¿Prefieres escuchar?', x: 'Junto a la Palabra de hoy tienes este botón para oír la tarjeta en voz alta.', antes: 'h1' },
  { sel: '#hz-diario', t: 'Tu respuesta', x: 'Escribe lo que piensas sobre la pregunta del día. Solo tú la ves: queda guardada en tu celular.', antes: 'h3' },
  { sel: '#hz-hecho', t: 'Lo hice', x: 'Cuando cumplas la acción del día, toca este botón. Así sumas un paso del reto.', antes: 'h4' },
  { sel: '#hz-lect', t: 'Lecturas de la misa', x: 'Este botón abre las lecturas completas del día.', antes: 'h4' },
  { sel: '#ver-pagina', t: 'Toda la tarjeta en una página', x: 'Si prefieres leer de corrido, ábrela aquí. También puedes compartirla como imagen o guardarla.' },
  { sel: '#silencio', t: 'Un rato de silencio', x: 'Un temporizador para orar unos minutos sin distracciones.' },
  { sel: '#racha', t: 'Tu racha', x: 'Cuenta los días seguidos que entras. Al llegar a 3, 7 y 14 días hay sorpresa.' },
  { sel: '.mi-camino', t: 'Tu camino de Navidad', x: 'Catorce paradas hasta la Epifanía. Las doradas ya las hiciste; toca cualquiera para abrir su tarjeta.', antes: 'reto' },
  { sel: '#mas', t: 'Menú', x: 'Cambia el tamaño de la letra o el tema oscuro, ponte un recordatorio diario e invita a otros con el código QR.' },
];
async function iniciarRecorrido() {
  const v = $('#vista');
  const fechaTour = (await dia(fechaActiva())) ? fechaActiva() : estado.indice[0]?.fecha;
  let i = 0;
  const capa = document.createElement('div'); capa.className = 'tour';
  capa.innerHTML = `<div class="tour-bloqueo"></div><div class="tour-foco" hidden></div>
    <div class="tour-globo" role="dialog" aria-live="polite"><div class="tour-n"></div><h3></h3><p></p>
    <div class="tour-bt"><button type="button" class="tour-saltar">Saltar</button><span></span>
    <button type="button" class="btn tour-atras">Atrás</button><button type="button" class="btn prim tour-sig">Siguiente</button></div></div>`;
  document.body.appendChild(capa);
  const foco = $('.tour-foco', capa), globo = $('.tour-globo', capa);
  const preparar = async (paso) => {
    const h = /^h(\d)$/.exec(paso.antes || '');
    if (!h) estado.historia?.cerrar(true);
    if (h) {
      if (estado.tab !== 'hoy' || !$('.portada', v)) {
        document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === 'hoy'));
        estado.tab = 'hoy'; clearInterval(estado.reloj); await renderHoy(v, fechaTour, 'tour');
      }
      const dd = await dia(fechaTour);
      if (estado.historia) estado.historia.ir(+h[1]); else abrirHistoria(dd, fechaTour, null, +h[1]);
    } else if (paso.antes === 'hoy' || (!paso.antes && (estado.tab !== 'hoy' || !$('.portada', v)))) {
      document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === 'hoy'));
      estado.tab = 'hoy'; clearInterval(estado.reloj); await renderHoy(v, fechaTour, 'tour');
    } else if (paso.antes === 'reto') {
      document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === 'reto'));
      estado.tab = 'reto'; await renderReto(v);
    }
  };
  const ubicar = () => {
    const paso = PASOS_TOUR[i]; const el = document.querySelector(paso.sel);
    const r = el.getBoundingClientRect(); const m = 6;
    Object.assign(foco.style, { left: r.left - m + 'px', top: r.top - m + 'px', width: r.width + 2 * m + 'px', height: r.height + 2 * m + 'px' });
    foco.hidden = false;
    const gh = globo.offsetHeight, vh = innerHeight;
    const abajo = r.bottom + m + 14 + gh < vh;
    globo.style.top = (abajo ? r.bottom + m + 14 : Math.max(12, r.top - m - 14 - gh)) + 'px';
    globo.style.visibility = 'visible';
  };
  const mostrar = async () => {
    // salta los pasos cuyo elemento no existe (por ejemplo, sin voz en el celular)
    while (i < PASOS_TOUR.length) {
      await preparar(PASOS_TOUR[i]);
      if (document.querySelector(PASOS_TOUR[i].sel)) break;
      i++;
    }
    if (i >= PASOS_TOUR.length) return terminar(true);
    const paso = PASOS_TOUR[i]; const el = document.querySelector(paso.sel);
    if (!el.closest('.top, .tabs')) el.scrollIntoView({ block: 'center' });
    $('.tour-n', globo).textContent = `${i + 1} de ${PASOS_TOUR.length}`;
    $('h3', globo).textContent = paso.t; $('p', globo).textContent = paso.x;
    $('.tour-atras', globo).hidden = i === 0;
    $('.tour-sig', globo).textContent = i === PASOS_TOUR.length - 1 ? '¡Listo!' : 'Siguiente';
    globo.style.visibility = 'hidden';
    setTimeout(ubicar, 320);
  };
  const terminar = (completo) => {
    removeEventListener('resize', ubicar); removeEventListener('scroll', ubicar);
    capa.remove(); guardado.escribir('uc_tour', true);
    estado.historia?.cerrar(true);
    irA('hoy');
    if (completo) { toast('¡Listo! Ya sabes usar unicordis.'); celebrar(null); }
  };
  $('.tour-sig', globo).onclick = () => { if (i === PASOS_TOUR.length - 1) return terminar(true); i++; mostrar(); };
  $('.tour-atras', globo).onclick = async () => {
    let j = i - 1;
    while (j >= 0) { await preparar(PASOS_TOUR[j]); if (document.querySelector(PASOS_TOUR[j].sel)) break; j--; }
    i = Math.max(0, j); mostrar();
  };
  $('.tour-saltar', globo).onclick = () => terminar(false);
  addEventListener('resize', ubicar); addEventListener('scroll', ubicar, { passive: true });
  mostrar();
}

/* Temporizador para un rato de oración en silencio. */
function hojaSilencio() {
  callar();
  let fin = 0, reloj = null, candado = null, total = 0;
  const h = abrirHoja(`<div class="silencio">
    <h2>Un rato de silencio con Dios</h2>
    <p class="chica">Elige cuánto tiempo. Puedes dejar el celular quieto y cerrar los ojos; te aviso al terminar.</p>
    <div class="seg" id="si-min">${[1, 3, 5, 10].map((m) => `<button type="button" data-m="${m}" class="${m === 3 ? 'on' : ''}">${m} min</button>`).join('')}</div>
    <div class="si-reloj"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" class="si-fondo"/><circle cx="60" cy="60" r="52" class="si-av" id="si-av"/></svg><div class="si-t" id="si-t">3:00</div></div>
    <button class="btn prim ancho" type="button" id="si-go">Empezar</button>
  </div>`, () => { clearInterval(reloj); try { candado?.release(); } catch { /* nada */ } });
  let mins = 3; const C = 2 * Math.PI * 52;
  const av = $('#si-av', h); av.style.strokeDasharray = C; av.style.strokeDashoffset = 0;
  const pinta = (ms) => { const sgs = Math.max(0, Math.ceil(ms / 1000)); $('#si-t', h).textContent = `${Math.floor(sgs / 60)}:${String(sgs % 60).padStart(2, '0')}`; av.style.strokeDashoffset = total ? C * (1 - ms / total) : 0; };
  h.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => { if (reloj) return; mins = Number(b.dataset.m); h.querySelectorAll('[data-m]').forEach((x) => x.classList.toggle('on', x === b)); pinta(mins * 60000); }; });
  $('#si-go', h).onclick = async (e) => {
    const btn = e.currentTarget;
    if (reloj) { clearInterval(reloj); reloj = null; btn.textContent = 'Empezar'; total = 0; pinta(mins * 60000); return; }
    total = mins * 60000; fin = Date.now() + total; btn.textContent = 'Terminar antes';
    try { candado = await navigator.wakeLock?.request('screen'); } catch { /* no disponible */ }
    reloj = setInterval(() => {
      const ms = fin - Date.now(); pinta(ms);
      if (ms <= 0) {
        clearInterval(reloj); reloj = null; btn.textContent = 'Otra vez'; total = 0;
        if (navigator.vibrate) { try { navigator.vibrate([200, 120, 200]); } catch { /* nada */ } }
        $('#si-t', h).textContent = '♥';
        toast('Gracias por este rato con Dios');
      }
    }, 250);
  };
}
/* ---------- respaldo del progreso (formato listo para migrar a cuentas) ---------- */
const CLAVES_PROGRESO = ['uc_nombre', 'uc_visitas', 'uc_favs', 'uc_diario', 'uc_hechos', 'uc_leidas', 'uc_hitos', 'uc_tema', 'uc_letra', 'uc_hora'];
function idDispositivo() {
  let id = guardado.leer('uc_id', '');
  if (!id) { id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)); guardado.escribir('uc_id', id); }
  return id;
}
function armarRespaldo() {
  const datos = {};
  CLAVES_PROGRESO.forEach((k) => { const v = guardado.leer(k, null); if (v !== null) datos[k] = v; });
  Object.keys(localStorage).filter((k) => k.startsWith('uc_reto_')).forEach((k) => { datos[k] = guardado.leer(k, {}); });
  return { app: 'unicordis', formato: 1, grupo: nombreGrupo(), dispositivo: idDispositivo(), creado: new Date().toISOString(), datos };
}
const aCodigo = (obj) => btoa(unescape(encodeURIComponent(JSON.stringify(obj))));
const deCodigo = (txt) => JSON.parse(decodeURIComponent(escape(atob(txt.trim().replace(/\s+/g, '')))));
function unirListas(a, b) { return [...new Set([...(a || []), ...(b || [])])].sort(); }
function restaurarRespaldo(r) {
  if (!r || r.app !== 'unicordis' || !r.datos) throw new Error('formato');
  const d = r.datos;
  ['uc_visitas', 'uc_favs', 'uc_leidas', 'uc_hitos'].forEach((k) => { if (d[k]) guardado.escribir(k, unirListas(guardado.leer(k, []), d[k])); });
  ['uc_hechos'].concat(Object.keys(d).filter((k) => k.startsWith('uc_reto_'))).forEach((k) => {
    if (!d[k]) return; const act = guardado.leer(k, {}); Object.entries(d[k]).forEach(([n, v]) => { if (v) act[n] = true; }); guardado.escribir(k, act);
  });
  if (d.uc_diario) {
    const act = diario();
    Object.entries(d.uc_diario).forEach(([f, t]) => { if (!act[f]) act[f] = t; else if (act[f] !== t && !act[f].includes(t)) act[f] = act[f] + '\n\n' + t; });
    guardado.escribir('uc_diario', act);
  }
  ['uc_nombre', 'uc_tema', 'uc_letra', 'uc_hora'].forEach((k) => { if (d[k] !== undefined && guardado.leer(k, null) === null) guardado.escribir(k, d[k]); });
}
async function pedirPersistencia() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* no disponible */ }
}
function hojaProgreso() {
  const r = armarRespaldo();
  const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  const resumen = `${pl((r.datos.uc_visitas || []).length, 'día de visita', 'días de visita')}, ${pl(Object.keys(r.datos.uc_diario || {}).length, 'respuesta', 'respuestas')} y ${pl(Object.values(r.datos['uc_reto_' + (estado.reto?.id || '')] || {}).filter(Boolean).length, 'paso hecho', 'pasos hechos')}`;
  const h = abrirHoja(`<h2>Tu progreso</h2>
    <p class="chica">Todo se guarda en este celular: ${esc(resumen)}. Si cambias de celular o borras los datos del navegador, se pierde. Guarda una copia y podrás recuperarlo.</p>
    <div class="fila"><button class="btn prim" id="pg-archivo" type="button">Guardar copia</button><button class="btn" id="pg-copiar" type="button">Copiar código</button></div>
    <h3>Recuperar en otro celular</h3>
    <p class="chica">Abre el archivo de copia o pega el código. Lo que ya tengas en este celular se conserva y se suma.</p>
    <textarea class="pg-codigo" id="pg-codigo" placeholder="Pega aquí el código"></textarea>
    <div class="fila" style="margin-top:10px"><button class="btn prim" id="pg-pegar" type="button">Recuperar con el código</button>
      <label class="btn" style="text-align:center">Abrir archivo<input type="file" id="pg-file" accept=".json,application/json" hidden></label></div>
    <p class="chica" style="margin-top:12px">${estado.grupo ? 'Como estás en un grupo, tu avance ya se guarda en la nube. Esta copia sirve además para tus respuestas escritas, que no se suben.' : conNube() ? 'Si te unes a tu grupo, tu avance se guarda también en la nube.' : 'Cuando unicordis tenga cuentas, esta misma copia servirá para pasar tu progreso a tu cuenta.'}</p>`, () => { if (estado.tab !== 'agenda') render(); });
  $('#pg-archivo', h).onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(armarRespaldo(), null, 1)], { type: 'application/json' }));
    a.download = `unicordis-progreso-${hoyISO()}.json`; a.click();
    guardado.escribir('uc_ultimo_respaldo', hoyISO()); toast('Copia guardada en tus descargas');
  };
  $('#pg-copiar', h).onclick = async () => {
    const c = aCodigo(armarRespaldo());
    try { await navigator.clipboard.writeText(c); toast('Código copiado. Guárdalo en tus notas o envíatelo.'); }
    catch { $('#pg-codigo', h).value = c; toast('Copia el código que apareció abajo'); }
    guardado.escribir('uc_ultimo_respaldo', hoyISO());
  };
  const aplicar = (obj) => { try { restaurarRespaldo(obj); pintarRacha(); toast('¡Progreso recuperado!'); celebrar(null); } catch { toast('Ese código o archivo no es una copia de unicordis'); } };
  $('#pg-pegar', h).onclick = () => { try { aplicar(deCodigo($('#pg-codigo', h).value)); } catch { toast('Ese código no es válido'); } };
  $('#pg-file', h).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { aplicar(JSON.parse(await f.text())); } catch { toast('Ese archivo no es una copia de unicordis'); } };
}
function urlApp() { return estado.config?.urlPublica || location.href.split('#')[0].split('?')[0]; }
function finReto() { return estado.reto?.pasos?.at(-1)?.fecha || estado.indice.at(-1)?.fecha || null; }
function inicioRecordatorio() {
  const ini = estado.reto?.pasos?.[0]?.fecha || hoyISO();
  return ini > hoyISO() ? ini : hoyISO();
}
function compacto(d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); }
function enlaceGoogle(hora) {
  const ini = inicioRecordatorio(), fin = finReto();
  const a = compacto(inicioDia(ini, hora)), b = compacto(new Date(inicioDia(ini, hora).getTime() + 10 * 60000));
  const p = new URLSearchParams({
    action: 'TEMPLATE', text: 'unicordis: la tarjeta del día', dates: `${a}/${b}`, ctz: TZ,
    details: 'Abre unicordis y lee la tarjeta de hoy: ' + urlApp(),
    recur: 'RRULE:FREQ=DAILY;UNTIL=' + compacto(new Date(inicioDia(sumarDias(fin, 1)).getTime() - 1000)),
  });
  return 'https://calendar.google.com/calendar/render?' + p.toString();
}
function descargarIcs(hora) {
  const ini = inicioRecordatorio(), fin = finReto();
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//unicordis//ES', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    'UID:unicordis-' + Date.now() + '@unicordis', 'DTSTAMP:' + compacto(new Date()),
    'DTSTART:' + compacto(inicioDia(ini, hora)), 'DURATION:PT10M',
    'RRULE:FREQ=DAILY;UNTIL=' + compacto(new Date(inicioDia(sumarDias(fin, 1)).getTime() - 1000)),
    'SUMMARY:unicordis: la tarjeta del día', 'DESCRIPTION:Abre unicordis y lee la tarjeta de hoy.', 'URL:' + urlApp(),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:unicordis', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([L.join('\r\n') + '\r\n'], { type: 'text/calendar' }));
  a.download = 'unicordis-recordatorio.ics'; a.click();
  toast('Abre el archivo descargado para agregarlo a tu calendario');
}
function bloqueRecordatorio() {
  const fin = finReto();
  if (!fin || hoyISO() > fin) return '';
  const hora = guardado.leer('uc_hora', 20);
  return `<h3>Recordatorio diario</h3>
    <p class="chica">Pon un aviso en tu calendario para leer la tarjeta cada día hasta el ${esc(fechaLarga(fin))}.</p>
    <select id="rc-hora" aria-label="Hora del recordatorio">${HORAS.map((h) => `<option value="${h}" ${h === hora ? 'selected' : ''}>A las ${h <= 12 ? h + ':00 ' + (h < 12 ? 'a. m.' : 'm.') : (h - 12) + ':00 p. m.'}</option>`).join('')}</select>
    <div class="fila" style="margin-top:10px">
      <a class="btn prim" id="rc-google" href="${esc(enlaceGoogle(hora))}" target="_blank" rel="noopener" style="text-align:center;text-decoration:none">Google Calendar</a>
      <button class="btn" id="rc-ics" type="button">Otro calendario</button>
    </div>`;
}
function conectarRecordatorio(h) {
  const sel = $('#rc-hora', h); if (!sel) return;
  sel.onchange = () => { const v = Number(sel.value); guardado.escribir('uc_hora', v); $('#rc-google', h).href = enlaceGoogle(v); };
  $('#rc-ics', h).onclick = () => descargarIcs(Number(sel.value));
}
function hojaRecordatorio() { const h = abrirHoja(bloqueRecordatorio().replace('<h3>', '<h2>').replace('</h3>', '</h2>')); conectarRecordatorio(h); }

async function compartirApp() {
  const cod = estado.grupo?.codigo;
  const url = cod ? linkInvitacion(cod) : urlApp();
  const texto = `Te invito a unicordis. ${nombreGrupo() ? 'En ' + nombreGrupo() : 'En el grupo'} la usamos para vivir cada día en sintonía, con un solo corazón: ${url}${cod ? ` (código del grupo: ${cod})` : ''}`;
  if (navigator.share) { try { await navigator.share({ text: texto }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(texto); toast('Enlace copiado. Pégalo en el chat del grupo.'); } catch { toast(url); }
}

function hojaMas() {
  const tema = guardado.leer('uc_tema', 'auto');
  const zoom = guardado.leer('uc_letra', 1);
  const fuente = estado.config?.biblia || 'Biblia de Jerusalén';
  const g = estado.grupo;
  const h = abrirHoja(`<h2>Más</h2>
    ${conNube() ? `<h3>Mi grupo</h3>
    ${g ? `<button class="btn ancho g-mio" id="mn-grupo" type="button" style="margin-top:0"><b>${esc(g.nombre)}</b><small>${g.rol === 'encargado' ? 'Panel de encargados' : 'Estás como ' + esc(g.apodo || '')}</small></button>`
      : `<p class="chica">Únete a tu grupo con su código para ver sus avisos y su agenda y guardar tu avance.</p>
    <button class="btn ancho prim" id="mn-grupo" type="button" style="margin-top:0">Unirme a mi grupo</button>
    <button class="btn ancho" id="mn-enc" type="button">Soy encargado de un grupo</button>`}
    ${estado.esAdmin ? '<button class="btn ancho" id="mn-admin" type="button">Administrar unicordis</button>' : ''}` : ''}
    <h3>Tu nombre</h3>
    <input type="text" id="mn-nombre" maxlength="30" placeholder="Para saludarte en la tarjeta del día" value="${esc(nombre())}">
    <h3>Tamaño de la letra</h3>
    <div class="seg" id="mn-letra">${LETRAS.map(([t, z]) => `<button type="button" data-z="${z}" class="${z === zoom ? 'on' : ''}">${t}</button>`).join('')}</div>
    <h3>Apariencia</h3>
    <div class="seg" id="mn-tema">${[['auto', 'Automática'], ['claro', 'Clara'], ['oscuro', 'Oscura']].map(([k, t]) => `<button type="button" data-t="${k}" class="${k === tema ? 'on' : ''}">${t}</button>`).join('')}</div>
    ${bloqueRecordatorio()}
    <h3>Tu progreso</h3>
    <p class="chica">Guarda una copia de tu avance para no perderlo si cambias de celular.</p>
    <button class="btn ancho" id="mn-progreso" type="button" style="margin-top:0">Guardar o recuperar mi progreso</button>
    <h3>Invita a alguien del grupo</h3>
    <img class="qr" src="icons/qr.svg" alt="Código QR con el enlace de unicordis">
    <p class="chica" style="text-align:center">Que lo escaneen con la cámara del celular.</p>
    <button class="btn ancho" id="mn-compartir" type="button">Compartir el enlace</button>
    <h3>Ayuda</h3>
    <button class="btn ancho" id="mn-como" type="button" style="margin-top:0">Repetir el recorrido guiado</button>
    <p class="chica" style="margin-top:10px">Dentro de la tarjeta, toca a la derecha para avanzar y a la izquierda para volver. En la portada, desliza hacia los lados para cambiar de día. En el reto, toca una parada del camino para abrir su tarjeta.</p>
    <h3>Acerca de unicordis</h3>
    <p class="chica">unicordis es una app para grupos católicos: cada día una tarjeta con la Palabra, una pregunta y una acción, para que el grupo permanezca en sintonía, con un solo corazón. Cada grupo puede tener su propio reto, su agenda y sus tarjetas.</p>
    <p class="chica">Las citas bíblicas de las tarjetas son de la ${esc(fuente)}. El botón de lecturas abre las lecturas del día en la página en español de la Conferencia de Obispos Católicos de Estados Unidos, que siguen el mismo calendario que Colombia en estas fechas.</p>
    <p class="chica">${g ? 'Tus respuestas escritas se quedan solo en este celular: nadie más las ve. Tu avance se guarda también en la nube, unido a tu cuenta, y solo tú lo ves.' : 'Tus respuestas, tu racha y lo que marcas se guardan solo en este celular. Nadie más los ve. Si borras los datos del navegador, se pierden.'}</p>
    ${conNube() ? '<p class="chica"><a href="privacidad.html" target="_blank" rel="noopener">Aviso de privacidad</a></p>' : ''}
    ${nombreGrupo() ? `<p class="chica">Tu grupo en unicordis: <b>${esc(nombreGrupo())}</b></p>` : ''}`, () => { if (estado.sinRender) { estado.sinRender = false; return; } if (estado.tab === 'hoy') render(); });
  $('#mn-nombre', h).oninput = (e) => guardado.escribir('uc_nombre', e.target.value.trim());
  h.querySelectorAll('[data-z]').forEach((b) => { b.onclick = () => {
    const z = Number(b.dataset.z); guardado.escribir('uc_letra', z);
    document.documentElement.style.setProperty('--zoom', z);
    h.querySelectorAll('[data-z]').forEach((x) => x.classList.toggle('on', x === b));
  }; });
  h.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => {
    guardado.escribir('uc_tema', b.dataset.t); aplicarTema();
    h.querySelectorAll('[data-t]').forEach((x) => x.classList.toggle('on', x === b));
  }; });
  conectarRecordatorio(h);
  $('#mn-compartir', h).onclick = compartirApp;
  $('#mn-progreso', h).onclick = () => { estado.sinRender = true; abrirHoja.cerrar(); hojaProgreso(); };
  $('#mn-grupo', h)?.addEventListener('click', () => { estado.sinRender = true; abrirHoja.cerrar(); hojaMiGrupo(); });
  $('#mn-enc', h)?.addEventListener('click', () => { estado.sinRender = true; abrirHoja.cerrar(); hojaSoyEncargado(); });
  $('#mn-admin', h)?.addEventListener('click', () => { estado.sinRender = true; abrirHoja.cerrar(); hojaAdmin(); });
  $('#mn-como', h).onclick = () => { estado.sinRender = true; abrirHoja.cerrar(); iniciarRecorrido(); };
}

/* ---------- GRUPO: espacio propio de cada grupo (solo si config.json trae "firebase") ---------- */
const conNube = () => !!estado.config?.firebase?.apiKey;
const nombreGrupo = () => estado.grupo?.nombre || estado.config?.grupo || '';
const CLAVES_NUBE = new Set(['uc_visitas', 'uc_favs', 'uc_hechos', 'uc_leidas', 'uc_hitos', 'uc_tema', 'uc_letra', 'uc_hora']);
const AVISO_VERSION = '2026-12';
function ponerGrupo(g) {
  estado.grupo = g || null;
  guardado.escribir('uc_grupo', estado.grupo);
  if (!g) { estado.avisos = []; guardado.escribir('uc_avisos', []); guardado.escribir('uc_agenda_grupo', []); }
}
async function cargarNube() {
  if (!conNube()) return null;
  if (estado.nube) return estado.nube;
  if (!estado.cargandoNube) {
    estado.cargandoNube = (async () => {
      const prueba = window.__ucPrueba; // solo en las pruebas automáticas
      const m = prueba ? prueba.modulo : await import('./nube.js');
      const kit = prueba ? prueba.kit : await m.cargarKit(estado.config.firebase.sdk);
      estado.nubeMod = m;
      estado.nube = m.crearNube(estado.config.firebase, kit, prueba ? prueba.opciones : {});
      return estado.nube;
    })().catch((e) => { estado.cargandoNube = null; throw e; });
  }
  return estado.cargandoNube;
}
// Lo que se guarda en la nube: el avance, nunca las respuestas escritas ni el nombre.
function datosNube() {
  const d = armarRespaldo().datos;
  return Object.fromEntries(Object.entries(d).filter(([k]) => CLAVES_NUBE.has(k) || k.startsWith('uc_reto_')));
}
function programarSubida() {
  if (!estado.grupo || !estado.nube) return;
  clearTimeout(estado.subida);
  estado.subida = setTimeout(() => { estado.subida = null; estado.nube.subirProgreso(datosNube()).catch(() => {}); }, 2500);
}
function subirYa() { if (estado.subida) { clearTimeout(estado.subida); estado.subida = null; estado.nube?.subirProgreso(datosNube()).catch(() => {}); } }
// Une el progreso de la nube con el del celular y deja ambos iguales.
async function unirProgreso(n) {
  const p = await n.bajarPerfil();
  if (p?.progreso) restaurarRespaldo({ app: 'unicordis', datos: p.progreso });
  await n.subirProgreso(datosNube());
  pintarRacha();
  return p;
}
async function refrescarGrupo(n = estado.nube) {
  if (!n || !estado.grupo) return;
  const [av, ag] = await Promise.all([n.avisos(estado.grupo.id).catch(() => null), n.agenda(estado.grupo.id).catch(() => null)]);
  if (av) { estado.avisos = av; guardado.escribir('uc_avisos', av); }
  if (ag) guardado.escribir('uc_agenda_grupo', ag);
}
async function sincronizar() {
  if (!conNube() || !estado.grupo) return;
  try {
    const n = await cargarNube();
    const g = await n.comprobarGrupo(estado.grupo);
    if (!g) { ponerGrupo(null); toast('Ya no estás en tu grupo. Puedes volver a entrar con su código.'); render(); return; }
    ponerGrupo({ ...estado.grupo, ...g });
    await unirProgreso(n);
    await refrescarGrupo(n);
    if (!$('#hoja') || $('#hoja').hidden) { if (estado.tab === 'hoy' || estado.tab === 'agenda') render(); }
  } catch { /* sin conexión: se usa lo guardado */ }
}
function avisoVisto(a) { return guardado.leer('uc_avisos_vistos', []).includes(a.id); }
function bloqueGrupo() {
  if (!conNube()) return '';
  if (!estado.grupo) {
    const pend = guardado.leer('uc_codigo_pendiente', '');
    if (!pend && guardado.leer('uc_grupo_luego', false)) return '';
    return `<div class="g-invita"><div><b>${pend ? 'Te invitaron a un grupo' : '¿Tu grupo ya está en unicordis?'}</b>
      <span>${pend ? 'Entra con tu apodo para ver sus avisos y su agenda.' : 'Únete con el código que te dieron los encargados.'}</span></div>
      <div class="fila"><button class="btn prim" type="button" data-g="unirme">Unirme</button>${pend ? '' : '<button class="btn" type="button" data-g="luego">Ahora no</button>'}</div></div>`;
  }
  const av = (estado.avisos || []).filter((a) => !avisoVisto(a)).slice(0, 3);
  if (!av.length) return '';
  return av.map((a) => `<div class="g-aviso" role="note"><span class="g-aviso-t">Aviso de ${esc(estado.grupo.nombre)}</span>
    <p>${esc(a.texto)}</p><button type="button" class="g-aviso-x" data-g="visto" data-id="${esc(a.id)}" aria-label="Ocultar aviso">✕</button></div>`).join('');
}
function errorNube(e) {
  const c = e?.code || '';
  if (c === 'codigo') return e.message;
  if (c.includes('popup-closed') || c.includes('cancelled-popup')) return 'Cerraste la ventana de Google antes de terminar';
  if (c.includes('popup-blocked')) return 'El celular bloqueó la ventana de Google. Inténtalo de nuevo';
  if (c.includes('network') || c === 'unavailable' || navigator.onLine === false) return 'Necesitas conexión a internet para esto';
  if (c.includes('permission')) return 'No tienes permiso para hacer eso';
  return 'No se pudo completar. Inténtalo de nuevo en un momento';
}
async function conCarga(btn, fn) {
  const t = btn.textContent; btn.disabled = true; btn.textContent = 'Un momento…';
  try { return await fn(); } catch (e) { toast(errorNube(e)); return null; } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = t; } }
}
function hojaUnirme(codigoInicial = '') {
  const cod = codigoInicial || guardado.leer('uc_codigo_pendiente', '');
  const h = abrirHoja(`<h2>Unirme a mi grupo</h2>
    <p class="chica">Con el código de tu grupo verás sus avisos y su agenda, y tu avance quedará guardado. No necesitas correo.</p>
    <label for="gu-codigo">Código del grupo</label>
    <input type="text" id="gu-codigo" maxlength="12" autocapitalize="characters" autocomplete="off" placeholder="Ej.: K7M2QP" value="${esc(cod)}">
    <label for="gu-apodo">Tu apodo en el grupo</label>
    <input type="text" id="gu-apodo" maxlength="30" placeholder="Como te conocen en el grupo" value="${esc(nombre())}">
    <label class="g-acepto"><input type="checkbox" id="gu-acepto"> <span>Leí el <a href="privacidad.html" target="_blank" rel="noopener">aviso de privacidad</a> y lo acepto. Si soy menor de edad, mi mamá, papá o acudiente está de acuerdo.</span></label>
    <button class="btn prim ancho" id="gu-ok" type="button">Unirme</button>
    <p class="chica" style="margin-top:14px">¿Ya habías guardado tu progreso con Google en otro celular?</p>
    <button class="btn ancho" id="gu-google" type="button" style="margin-top:0">Recuperarlo con Google</button>
    <p class="chica" style="margin-top:14px">¿Eres encargado de un grupo? <button class="enlace" id="gu-enc" type="button">Entra aquí</button></p>`,
  () => { if (estado.sinRender) { estado.sinRender = false; return; } if (estado.tab === 'hoy') render(); });
  $('#gu-ok', h).onclick = (ev) => conCarga(ev.target, async () => {
    const c = $('#gu-codigo', h).value, a = $('#gu-apodo', h).value.trim();
    if (!c.trim()) { toast('Escribe el código del grupo'); return; }
    if (!a) { toast('Escribe tu apodo'); return; }
    if (!$('#gu-acepto', h).checked) { toast('Para unirte, marca que aceptas el aviso de privacidad'); return; }
    const n = await cargarNube();
    const g = await n.unirme(c, a, AVISO_VERSION);
    if (!nombre()) guardado.escribir('uc_nombre', a);
    ponerGrupo({ ...g, codigo: estado.nubeMod.limpiarCodigo(c) });
    guardado.escribir('uc_codigo_pendiente', '');
    await unirProgreso(n).catch(() => {});
    await refrescarGrupo(n);
    abrirHoja.cerrar(); celebrar(null); toast(`¡Bienvenido a ${g.nombre}!`);
  });
  $('#gu-google', h).onclick = (ev) => conCarga(ev.target, async () => {
    const n = await cargarNube();
    await n.entrarConGoogle();
    const p = await unirProgreso(n);
    const g = p?.grupo ? await n.comprobarGrupo(p.grupo).catch(() => null) : null;
    if (g) { ponerGrupo(g); await refrescarGrupo(n); abrirHoja.cerrar(); toast('¡Progreso recuperado!'); celebrar(null); }
    else toast('Recuperé tu progreso. Ahora únete a tu grupo con su código.');
  });
  $('#gu-enc', h).onclick = () => { estado.sinRender = true; abrirHoja.cerrar(); hojaSoyEncargado(); };
}
function hojaSoyEncargado() {
  const h = abrirHoja(`<h2>Encargados del grupo</h2>
    <p class="chica">Entra con tu cuenta de Google y el código de encargado que te dieron. Desde aquí publicas avisos, llevas la agenda y compartes el código para que los demás se unan.</p>
    <label for="ge-codigo">Código de encargado</label>
    <input type="text" id="ge-codigo" maxlength="14" autocapitalize="characters" autocomplete="off" placeholder="Empieza por E">
    <label for="ge-nombre">Tu nombre</label>
    <input type="text" id="ge-nombre" maxlength="60" placeholder="Como te verán los demás encargados" value="${esc(nombre())}">
    <label class="g-acepto"><input type="checkbox" id="ge-acepto"> <span>Leí el <a href="privacidad.html" target="_blank" rel="noopener">aviso de privacidad</a> y lo acepto.</span></label>
    <button class="btn prim ancho" id="ge-ok" type="button">Entrar con Google</button>
    <p class="chica" style="margin-top:14px">¿Administras unicordis? <button class="enlace" id="ge-admin" type="button">Entra solo con Google</button></p>`,
  () => { if (estado.sinRender) { estado.sinRender = false; return; } if (estado.tab === 'hoy') render(); });
  $('#ge-ok', h).onclick = (ev) => conCarga(ev.target, async () => {
    const c = $('#ge-codigo', h).value;
    if (!c.trim()) { toast('Escribe el código de encargado'); return; }
    if (!$('#ge-acepto', h).checked) { toast('Para entrar, marca que aceptas el aviso de privacidad'); return; }
    const n = await cargarNube();
    const g = await n.serEncargado(c, $('#ge-nombre', h).value, AVISO_VERSION);
    ponerGrupo(g);
    await unirProgreso(n).catch(() => {});
    await refrescarGrupo(n);
    estado.sinRender = true; abrirHoja.cerrar(); toast(`Ya eres encargado de ${g.nombre}`); hojaPanelGrupo();
  });
  $('#ge-admin', h).onclick = (ev) => conCarga(ev.target, async () => {
    const n = await cargarNube();
    await n.entrarConGoogle();
    if (await n.soyAdmin()) { estado.esAdmin = true; estado.sinRender = true; abrirHoja.cerrar(); hojaAdmin(); }
    else toast('Esta cuenta de Google no administra unicordis');
  });
}
function hojaMiGrupo() {
  const g = estado.grupo; if (!g) return hojaUnirme();
  if (g.rol === 'encargado') return hojaPanelGrupo();
  const anonimo = estado.nube?.yo()?.isAnonymous !== false;
  const h = abrirHoja(`<h2>${esc(g.nombre)}</h2>
    <p class="chica">Estás en el grupo como <b>${esc(g.apodo || '')}</b>. Tu avance (días, pasos del reto y favoritas) se guarda en la nube. Tus respuestas escritas se quedan solo en este celular.</p>
    ${anonimo ? `<h3>No pierdas tu avance</h3><p class="chica">Si cambias de celular, podrás recuperarlo entrando con Google. Tu correo no se muestra al grupo.</p>
      <button class="btn ancho" id="gm-google" type="button" style="margin-top:0">Guardar mi avance con Google</button>` : '<p class="chica">Tu avance está unido a tu cuenta de Google.</p>'}
    <h3>Tu apodo</h3>
    <div class="fila"><input type="text" id="gm-apodo" maxlength="30" value="${esc(g.apodo || '')}"><button class="btn" id="gm-apodo-ok" type="button">Cambiar</button></div>
    <button class="btn ancho" id="gm-invitar" type="button">Invitar a alguien al grupo</button>
    <button class="btn ancho g-salir" id="gm-salir" type="button">Salir del grupo</button>`);
  $('#gm-google', h)?.addEventListener('click', (ev) => conCarga(ev.target, async () => {
    const n = await cargarNube(); const r = await n.entrarConGoogle();
    if (r.cambio) { // esa cuenta de Google ya existía: se une el avance y se vuelve a entrar al grupo
      await unirProgreso(n);
      const p = await n.bajarPerfil();
      if (!(p?.grupo && await n.comprobarGrupo(p.grupo))) { const g2 = await n.unirme(g.codigo, g.apodo, AVISO_VERSION).catch(() => null); if (g2) ponerGrupo({ ...g2, codigo: g.codigo }); }
    } else await n.subirProgreso(datosNube());
    abrirHoja.cerrar(); toast('Listo: tu avance queda guardado con Google');
  }));
  $('#gm-apodo-ok', h).onclick = (ev) => conCarga(ev.target, async () => {
    const a = $('#gm-apodo', h).value.trim(); if (!a) return;
    const n = await cargarNube(); await n.cambiarApodo(g.id, a);
    ponerGrupo({ ...g, apodo: a }); toast('Apodo cambiado');
  });
  $('#gm-invitar', h).onclick = compartirApp;
  $('#gm-salir', h).onclick = (ev) => {
    if (ev.target.dataset.seguro !== '1') { ev.target.dataset.seguro = '1'; ev.target.textContent = 'Toca otra vez para salir del grupo'; return; }
    conCarga(ev.target, async () => { const n = await cargarNube(); subirYa(); await n.salirDelGrupo(g); ponerGrupo(null); abrirHoja.cerrar(); toast('Saliste del grupo. Tu avance sigue en este celular.'); });
  };
}
function linkInvitacion(codigo) { return `${urlApp()}?g=${encodeURIComponent(codigo)}`; }
async function compartirTexto(texto, aviso = 'Copiado. Pégalo en el chat del grupo.') {
  if (navigator.share) { try { await navigator.share({ text: texto }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(texto); toast(aviso); } catch { toast(texto); }
}
async function hojaPanelGrupo() {
  const g = estado.grupo; if (!g || g.rol !== 'encargado') return;
  const h = abrirHoja(`<h2>${esc(g.nombre)}</h2><p class="chica">Panel de encargados</p><div class="vacio">Cargando…</div>`);
  let n, datos;
  try { n = await cargarNube(); const g2 = await n.comprobarGrupo(g); if (g2) ponerGrupo({ ...g, ...g2 }); datos = await Promise.all([n.avisos(g.id), n.agenda(g.id), n.integrantes(g.id)]); }
  catch (e) { if (h.isConnected && !h.hidden) $('.vacio', h).textContent = errorNube(e); return; }
  if (h.hidden) return;
  const [av, ag, gente] = datos;
  const hoy = hoyISO();
  const gg = estado.grupo;
  h.innerHTML = `<div class="asa"></div><button class="cerrar" type="button" aria-label="Cerrar">✕</button>
    <h2>${esc(gg.nombre)}</h2><p class="chica">Panel de encargados</p>
    <h3>Para que se unan</h3>
    <div class="g-codigo"><span>Código del grupo</span><b>${esc(gg.codigo || '')}</b></div>
    <button class="btn prim ancho" id="gp-invitar" type="button">Compartir la invitación</button>
    <h3>Avisos</h3>
    <textarea id="gp-aviso" maxlength="500" placeholder="Escribe un aviso para el grupo"></textarea>
    <label for="gp-hasta">Se muestra hasta (opcional)</label>
    <input type="date" id="gp-hasta" min="${hoy}">
    <button class="btn prim ancho" id="gp-publicar" type="button">Publicar aviso</button>
    ${av.length ? av.map((a) => `<div class="g-item"><div><p>${esc(a.texto)}</p><small>${esc(fechaCorta(a.fecha.slice(0, 10)))}${a.hasta ? ' · hasta ' + esc(fechaCorta(a.hasta)) : ''}${a.autor ? ' · ' + esc(a.autor) : ''}</small></div><button class="btn" type="button" data-borrar-aviso="${esc(a.id)}">Quitar</button></div>`).join('') : '<p class="chica">No hay avisos publicados.</p>'}
    <h3>Agenda</h3>
    <input type="text" id="gp-ev-t" maxlength="80" placeholder="Actividad (ej.: Novena de Navidad)">
    <div class="fila"><input type="date" id="gp-ev-f" min="${hoy}"><input type="time" id="gp-ev-h"></div>
    <input type="text" id="gp-ev-l" maxlength="120" placeholder="Lugar (opcional)">
    <input type="text" id="gp-ev-d" maxlength="200" placeholder="Qué llevar u otra nota (opcional)">
    <button class="btn prim ancho" id="gp-ev-ok" type="button">Agregar a la agenda</button>
    ${ag.filter((e) => e.fecha >= hoy).map((e) => `<div class="g-item"><div><p><b>${esc(e.titulo)}</b></p><small>${esc(fechaCorta(e.fecha))}${e.hora ? ' · ' + esc(e.hora) : ''}${e.lugar ? ' · ' + esc(e.lugar) : ''}</small></div><button class="btn" type="button" data-borrar-ev="${esc(e.id)}">Quitar</button></div>`).join('')}
    <h3>Quiénes están (${gente.miembros.length})</h3>
    <p class="chica">${gente.miembros.length ? gente.miembros.map(esc).join(', ') : 'Todavía nadie se ha unido con el código.'}</p>
    <p class="chica">Encargados: ${gente.encargados.map(esc).join(', ')}</p>
    <h3>Ajustes del grupo</h3>
    <label for="gp-nombre">Nombre del grupo</label>
    <div class="fila"><input type="text" id="gp-nombre" maxlength="60" value="${esc(gg.nombre)}"><button class="btn" id="gp-nombre-ok" type="button">Guardar</button></div>
    <p class="chica">Si el código circuló donde no debía, cámbialo: quienes ya están siguen dentro y el código anterior deja de servir.</p>
    <button class="btn ancho" id="gp-codigo" type="button">Cambiar el código del grupo</button>
    <button class="btn ancho g-salir" id="gp-salir" type="button">Dejar de ser encargado</button>`;
  $('.cerrar', h).onclick = () => abrirHoja.cerrar();
  const otraVez = () => { estado.sinRender = true; abrirHoja.cerrar(); hojaPanelGrupo(); };
  $('#gp-invitar', h).onclick = () => compartirTexto(`Te invito a unicordis, la app de ${gg.nombre} para vivir cada día con la Palabra, con un solo corazón. Ábrela aquí y únete con el código ${gg.codigo}: ${linkInvitacion(gg.codigo)}`);
  $('#gp-publicar', h).onclick = (ev) => conCarga(ev.target, async () => {
    const t = $('#gp-aviso', h).value.trim(); if (!t) { toast('Escribe el aviso'); return; }
    await n.publicarAviso(gg.id, t, $('#gp-hasta', h).value, gg.apodo); await refrescarGrupo(n); toast('Aviso publicado'); otraVez();
  });
  h.querySelectorAll('[data-borrar-aviso]').forEach((b) => { b.onclick = () => conCarga(b, async () => { await n.borrarAviso(gg.id, b.dataset.borrarAviso); await refrescarGrupo(n); otraVez(); }); });
  $('#gp-ev-ok', h).onclick = (ev) => conCarga(ev.target, async () => {
    const titulo = $('#gp-ev-t', h).value.trim(), fecha = $('#gp-ev-f', h).value;
    if (!titulo || !fecha) { toast('Escribe la actividad y la fecha'); return; }
    const hr = $('#gp-ev-h', h).value;
    await n.guardarEvento(gg.id, { titulo, fecha, hora: hr ? horaBonita(hr) : '', lugar: $('#gp-ev-l', h).value, detalle: $('#gp-ev-d', h).value });
    await refrescarGrupo(n); toast('Agregado a la agenda'); otraVez();
  });
  h.querySelectorAll('[data-borrar-ev]').forEach((b) => { b.onclick = () => conCarga(b, async () => { await n.borrarEvento(gg.id, b.dataset.borrarEv); await refrescarGrupo(n); otraVez(); }); });
  $('#gp-nombre-ok', h).onclick = (ev) => conCarga(ev.target, async () => {
    const nn = $('#gp-nombre', h).value.trim(); if (!nn) return;
    await n.cambiarNombre(gg.id, nn); ponerGrupo({ ...gg, nombre: nn }); toast('Nombre guardado'); otraVez();
  });
  $('#gp-codigo', h).onclick = (ev) => {
    if (ev.target.dataset.seguro !== '1') { ev.target.dataset.seguro = '1'; ev.target.textContent = 'Toca otra vez para cambiar el código'; return; }
    conCarga(ev.target, async () => { const c = await n.cambiarCodigo(gg.id); ponerGrupo({ ...gg, codigo: c }); toast('Código cambiado'); otraVez(); });
  };
  $('#gp-salir', h).onclick = (ev) => {
    if (ev.target.dataset.seguro !== '1') { ev.target.dataset.seguro = '1'; ev.target.textContent = 'Toca otra vez para confirmar'; return; }
    conCarga(ev.target, async () => { await n.salirDelGrupo(gg); ponerGrupo(null); abrirHoja.cerrar(); toast('Ya no eres encargado de este grupo'); });
  };
}
function horaBonita(hhmm) {
  const [hh, mm] = hhmm.split(':').map(Number);
  const s = hh < 12 ? 'a. m.' : 'p. m.'; const h12 = ((hh + 11) % 12) + 1;
  return `${h12}:${String(mm).padStart(2, '0')} ${s}`;
}
async function hojaAdmin() {
  const h = abrirHoja('<h2>Administrar unicordis</h2><div class="vacio">Cargando…</div>');
  let n, grupos;
  try { n = await cargarNube(); grupos = await n.listarGrupos(); } catch (e) { $('.vacio', h).textContent = errorNube(e); return; }
  if (h.hidden) return;
  h.innerHTML = `<div class="asa"></div><button class="cerrar" type="button" aria-label="Cerrar">✕</button>
    <h2>Administrar unicordis</h2>
    <h3>Crear un grupo</h3>
    <div class="fila"><input type="text" id="ga-nombre" maxlength="60" placeholder="Nombre del grupo"><button class="btn prim" id="ga-crear" type="button">Crear</button></div>
    <div id="ga-nuevo"></div>
    <h3>Grupos (${grupos.length})</h3>
    ${grupos.map((g) => `<div class="g-item"><div><p><b>${esc(g.nombre)}</b></p><small>Código de integrantes: ${esc(g.codigo || '')}</small></div>
      <button class="btn" type="button" data-cod-enc="${esc(g.id)}" data-nombre="${esc(g.nombre)}">Código de encargado</button></div>`).join('') || '<p class="chica">Aún no hay grupos.</p>'}
    <p class="chica" style="margin-top:12px">Cada código de encargado sirve para que una persona entre como encargada con su Google. Envíalo solo a quien vaya a administrar el grupo.</p>`;
  $('.cerrar', h).onclick = () => abrirHoja.cerrar();
  const mostrar = (nombreG, enc, codigo) => {
    const texto = `Hola. Te comparto el acceso de encargado de ${nombreG} en unicordis. Abre ${urlApp()} , toca el menú, entra en «Mi grupo», luego en «Soy encargado», y usa este código con tu cuenta de Google: ${enc}`;
    $('#ga-nuevo', h).innerHTML = `<div class="g-codigo"><span>${esc(nombreG)}${codigo ? ' · integrantes: ' + esc(codigo) : ''}</span><b>${esc(enc)}</b></div>
      <button class="btn prim ancho" id="ga-enviar" type="button">Enviar el código de encargado</button>`;
    $('#ga-enviar', h).onclick = () => compartirTexto(texto, 'Mensaje copiado');
  };
  $('#ga-crear', h).onclick = (ev) => conCarga(ev.target, async () => {
    const nom = $('#ga-nombre', h).value.trim(); if (!nom) { toast('Escribe el nombre del grupo'); return; }
    const g = await n.crearGrupo(nom); toast('Grupo creado'); mostrar(g.nombre, g.codigoEncargado, g.codigo);
  });
  h.querySelectorAll('[data-cod-enc]').forEach((b) => { b.onclick = () => conCarga(b, async () => { const enc = await n.nuevoCodigoEncargado(b.dataset.codEnc); mostrar(b.dataset.nombre, enc); }); });
}

/* ---------- HOY: tarjeta del día ---------- */
function cabeceraSaludo() {
  const n = nombre(); const a = avanceReto();
  return `<div class="saludo"><div class="hola">${saludo()}${n ? `, <b>${esc(n)}</b>` : ''}</div>
    ${a ? `<button class="pill" type="button" data-ir-reto>Reto ${a.n}/${a.total} <span class="mini"><i style="width:${100 * a.n / a.total}%"></i></span></button>` : ''}</div>${bloqueGrupo()}`;
}
function renderEspera(v, fecha, primera) {
  const r = estado.reto;
  v.innerHTML = `${nombre() ? `<div class="saludo"><div class="hola">${saludo()}, <b>${esc(nombre())}</b></div></div>` : ''}${bloqueGrupo()}<div class="espera">
      ${SVG_CORAZON}
      <div class="falta">${diasEntre(fecha, primera) === 1 ? 'Empieza mañana' : 'Falta poco'}</div>
      <h1>${esc(r?.titulo || 'El reto empieza pronto')}</h1>
      <div class="cuenta" aria-live="off"><div><b id="cu-d">0</b><span>días</span></div><div><b id="cu-h">0</b><span>horas</span></div><div><b id="cu-m">0</b><span>min</span></div></div>
      <p>Del ${esc(fechaLarga(primera))} al ${esc(fechaLarga(finReto() || primera))}, cada día encuentras aquí una tarjeta con la Palabra de Dios, una pregunta para pensar y una acción sencilla para vivir.</p>
      ${COMO}
      <button class="btn prim ancho" type="button" data-ir-reto>Ver los ${r?.pasos?.length || ''} pasos del reto</button>
      ${bloqueRecordatorio() ? '<button class="btn ancho" type="button" id="es-rec">Ponerme un recordatorio diario</button>' : ''}
    </div>${bloqueInstalar()}`;
  const meta = inicioDia(primera);
  const tic = () => {
    const ms = meta - Date.now();
    if (ms <= 0 && !estado.config?.modoDemo) { clearInterval(estado.reloj); render(); return; }
    const m = Math.max(0, Math.floor(ms / 60000));
    const d = $('#cu-d'); if (!d) { clearInterval(estado.reloj); return; }
    d.textContent = Math.floor(m / 1440); $('#cu-h').textContent = Math.floor((m % 1440) / 60); $('#cu-m').textContent = m % 60;
  };
  tic(); clearInterval(estado.reloj); estado.reloj = setInterval(tic, 20000);
  v.querySelector('[data-ir-reto]').onclick = () => irA('reto');
  $('#es-rec', v)?.addEventListener('click', hojaRecordatorio);
  conectarInstalar(v);
}

async function renderHoy(v, fecha, origen = null, abrir = false) {
  const d = await dia(fecha);
  if (!d) {
    const primera = estado.indice[0]?.fecha;
    if (primera && fecha < primera) return renderEspera(v, fecha, primera);
    const ultimo = estado.indice.filter((x) => x.fecha <= fecha).at(-1);
    v.innerHTML = cabeceraSaludo() + `<div class="vacio"><div class="big">♡</div>
      <p>La tarjeta de ${esc(fechaLarga(fecha))} llega pronto.</p>
      ${ultimo ? `<button class="btn prim" data-ir="${ultimo.fecha}">Ver la última tarjeta</button>` : ''}</div>` + bloqueInstalar();
    $('[data-ir]', v)?.addEventListener('click', (e) => { window.scrollTo({ top: 0 }); animar(v); renderHoy(v, e.target.dataset.ir, origen); });
    v.querySelector('[data-ir-reto]')?.addEventListener('click', () => irA('reto'));
    conectarInstalar(v);
    return;
  }
  aplicarColor(d.color);
  const esFav = favs().has(fecha);
  const hecho = estaHecho(fecha);
  const paso = pasoDe(fecha);
  const resp = diario()[fecha] || '';
  const tema = TEMAS[d.tema];
  const i = estado.indice.findIndex((x) => x.fecha === fecha);
  const ant = i > 0 ? estado.indice[i - 1] : null;
  const sig = i >= 0 && estado.indice[i + 1] && publicada(estado.indice[i + 1].fecha) ? estado.indice[i + 1] : null;
  const lect = d.lecturas?.items?.length ? `
    <section class="lecturas">
      <h3>Lecturas de la misa</h3>
      <ul class="citas">${d.lecturas.items.map((l) => `<li><span>${esc(l.tipo)}</span> <span class="ref">${esc(l.ref)}</span></li>`).join('')}</ul>
      ${d.lecturas.url ? `<a class="btn prim leer" href="${esc(d.lecturas.url)}" target="_blank" rel="noopener">Leer las lecturas de hoy</a>` : ''}
      ${d.lecturas.fuente ? `<div class="fuente">${esc(d.lecturas.fuente)}</div>` : ''}
    </section>` : '';
  const navHtml = origen === 'tour' ? '' : origen ? `<button class="btn ancho" id="volver">← Volver ${origen === 'reto' ? 'al reto' : 'al archivo'}</button>` : `<div class="nav-dias">
      ${ant ? `<button class="btn" data-ir="${ant.fecha}">← Día anterior</button>` : ''}
      ${sig ? `<button class="btn" data-ir="${sig.fecha}">Día siguiente →</button>` : ''}</div>`;
  const enPagina = origen !== 'tour' && guardado.leer('uc_vista', 'historia') === 'pagina';
  if (!enPagina) {
    const visto = leidas().has(fecha);
    v.innerHTML = `${origen ? '' : cabeceraSaludo()}
    <article class="portada">
      <div class="po-fecha">${esc(mayus(fechaLarga(fecha)))}</div>
      ${d.celebracion ? `<div class="po-celebra">${esc(d.celebracion)}</div>` : ''}
      <h1 class="po-titulo">${esc(d.titulo)}</h1>
      <div class="po-meta">${tema ? `<span class="po-tema"><i style="background:${tema.c}"></i>${esc(tema.n)}</span>` : ''}${hecho ? '<span class="po-ok">✓ Hecha</span>' : ''}
        ${d.estado !== 'aprobado' ? '<span class="po-ok">Borrador</span>' : ''}</div>
      <div class="po-barras" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
      <button class="po-empezar" type="button" id="empezar">${visto ? 'Ver de nuevo' : 'Empezar'}<small>5 pantallas · unos 2 minutos</small></button>
    </article>
    <div class="po-opciones">
      <button class="btn" type="button" id="ver-pagina">Ver todo en una página</button>
      ${COLORES[d.color] ? `<button class="btn" type="button" id="color">Color ${esc(COLORES[d.color].nombre.toLowerCase())} ⓘ</button>` : ''}
    </div>
    <button class="silencio-btn" type="button" id="silencio">⏱ Un rato de silencio con Dios</button>
    ${navHtml}
    ${bloqueInstalar()}`;
    const abrirAqui = () => abrirHistoria(d, fecha, () => { if (origen !== 'tour' && estado.tab === 'hoy' && v.isConnected) renderHoy(v, fecha, origen); });
    $('#empezar').onclick = abrirAqui;
    $('#ver-pagina').onclick = () => { guardado.escribir('uc_vista', 'pagina'); window.scrollTo({ top: 0 }); animar(v); renderHoy(v, fecha, origen); };
    $('#color')?.addEventListener('click', () => hojaColor(d.color));
    $('#silencio')?.addEventListener('click', hojaSilencio);
    $('#volver')?.addEventListener('click', () => irA(origen));
    v.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => { window.scrollTo({ top: 0 }); animar(v); renderHoy(v, b.dataset.ir); }));
    v.querySelector('[data-ir-reto]')?.addEventListener('click', () => irA('reto'));
    conectarDeslizar(v, ant, sig, origen);
    conectarProxima(v, fecha, sig || (i >= 0 ? estado.indice[i + 1] : null));
    conectarInstalar(v);
    if (abrir) abrirAqui();
    return;
  }
  v.innerHTML = `${origen ? '' : cabeceraSaludo()}
    <button class="btn ancho ver-historia" type="button" id="ver-historia">▶ Ver como historia</button>
    <article class="card">
      <div class="card-head">
        <div class="fecha">${esc(mayus(fechaLarga(fecha)))}</div>
        <div class="celebra">${esc(d.celebracion || '')}</div>
        <div class="tiempo">${esc(d.tiempo || '')}
          ${COLORES[d.color] ? `<button class="color-lit" type="button" id="color">Color ${esc(COLORES[d.color].nombre.toLowerCase())} <span class="i">ⓘ</span></button>` : ''}</div>
      </div>
      <div class="card-body">
        ${d.estado !== 'aprobado' ? '<span class="borrador">Borrador · pendiente de aprobación</span>' : ''}
        ${tema ? `<div class="tema"><i style="background:${tema.c}"></i>${esc(tema.n)}</div>` : ''}
        <h1 class="titulo">${esc(d.titulo)}</h1>
        ${bloqueAudio(d)}
        <blockquote class="cita"><p>«${esc(d.cita?.texto)}»</p><cite>${esc(d.cita?.ref)}${estado.config?.biblia ? ' · ' + esc(estado.config.biblia.split(',')[0]) : ''}</cite></blockquote>
        <div class="bloque"><h3><span class="ic">✎</span>Para pensar</h3><p>${esc(d.reflexion)}</p></div>
        <div class="bloque"><h3><span class="ic">?</span>Pregunta del día</h3><p>${esc(d.pregunta)}</p>
          <div class="diario"><textarea id="diario" placeholder="Escribe aquí tu respuesta…" aria-label="Tu respuesta a la pregunta del día">${esc(resp)}</textarea>
          <div class="nota" id="diario-nota">${resp ? 'Guardado en tu celular ✓' : 'Solo la ves tú: se guarda en este celular.'}</div></div></div>
        <div class="bloque accion"><h3><span class="ic">★</span>Hoy hago esto</h3><p>${esc(d.accion)}</p>
          <button class="hecho-btn ${hecho ? 'on' : ''}" type="button" id="hecho">${hecho ? '✓ ¡Lo hice!' : 'Lo hice'}
            <span class="s">${paso ? `Marca el paso ${paso.n} del reto` : 'Marca la acción de hoy'}</span></button></div>
        ${d.catecismo ? `<div class="cec">Para profundizar: <button type="button" id="cec">${esc(d.catecismo)}</button></div>` : ''}
        ${lect}
      </div>
      <div class="acciones">
        <button class="btn prim" id="compartir">Compartir</button>
        <button class="btn ${esFav ? 'on' : ''}" id="fav">${esFav ? '♥ Guardada' : '♡ Guardar'}</button>
      </div>
    </article>
    <button class="silencio-btn" type="button" id="silencio">⏱ Un rato de silencio con Dios</button>
    ${navHtml}
    ${bloqueInstalar()}`;
  $('#ver-historia').onclick = () => { guardado.escribir('uc_vista', 'historia'); window.scrollTo({ top: 0 }); animar(v); renderHoy(v, fecha, origen, true); };
  $('#fav').onclick = (e) => {
    const on = alternarFav(fecha);
    e.currentTarget.classList.toggle('on', on);
    e.currentTarget.textContent = on ? '♥ Guardada' : '♡ Guardar';
    toast(on ? 'Tarjeta guardada en el archivo' : 'Quitada de guardadas');
  };
  $('#hecho').onclick = (e) => {
    const btn = e.currentTarget; const si = !estaHecho(fecha);
    marcarHecho(fecha, si);
    btn.classList.toggle('on', si);
    btn.firstChild.textContent = si ? '✓ ¡Lo hice! ' : 'Lo hice ';
    const a = avanceReto();
    if (si) {
      const completo = a && a.n === a.total;
      celebrar(btn, completo);
      toast(completo ? '¡Completaste el reto! Dios te bendiga.' : paso ? `¡Paso ${paso.n} hecho! Llevas ${a.n} de ${a.total}.` : '¡Bien hecho!');
    }
    const pill = $('.pill', v);
    if (pill && a) pill.innerHTML = `Reto ${a.n}/${a.total} <span class="mini"><i style="width:${100 * a.n / a.total}%"></i></span>`;
  };
  const ta = $('#diario'); let t;
  ta.oninput = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      const dd = diario(); const val = ta.value.trim();
      if (val) dd[fecha] = ta.value; else delete dd[fecha];
      guardado.escribir('uc_diario', dd);
      $('#diario-nota').textContent = val ? 'Guardado en tu celular ✓' : 'Solo la ves tú: se guarda en este celular.';
    }, 400);
  };
  $('#color')?.addEventListener('click', () => hojaColor(d.color));
  $('#silencio')?.addEventListener('click', hojaSilencio);
  $('#cec')?.addEventListener('click', () => hojaCatecismo(d.catecismo));
  $('#compartir').onclick = () => compartir(d, fecha);
  $('#volver')?.addEventListener('click', () => irA(origen));
  v.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => { window.scrollTo({ top: 0 }); animar(v); renderHoy(v, b.dataset.ir); }));
  v.querySelector('[data-ir-reto]')?.addEventListener('click', () => irA('reto'));
  conectarAudio(d, fecha);
  conectarVoz(d);
  conectarDeslizar(v, ant, sig, origen);
  conectarProxima(v, fecha, sig || (i >= 0 ? estado.indice[i + 1] : null));
  conectarInstalar(v);
  if (fecha <= fechaActiva()) marcarLeida(fecha);
}

/* ---------- la tarjeta como historia: cinco pantallas a toque ---------- */
const HZ_NOMBRES = ['Portada', 'La Palabra', 'Para pensar', 'Tu respuesta', 'Para hoy'];
function abrirHistoria(d, fecha, alCerrar, inicio = 0) {
  estado.historia?.cerrar(true);
  callar();
  if (fecha <= fechaActiva()) marcarLeida(fecha);
  const paso = pasoDe(fecha);
  const tema = TEMAS[d.tema];
  const biblia = estado.config?.biblia ? ' · ' + esc(estado.config.biblia.split(',')[0]) : '';
  const capa = document.createElement('div');
  capa.className = 'historia';
  capa.setAttribute('role', 'dialog'); capa.setAttribute('aria-modal', 'true'); capa.setAttribute('aria-label', 'Tarjeta: ' + d.titulo);
  capa.innerHTML = `<div class="hz-barras" aria-hidden="true">${HZ_NOMBRES.map(() => '<i></i>').join('')}</div>
    <div class="hz-top"><span class="hz-nom"></span><button type="button" class="hz-x" aria-label="Cerrar la tarjeta">✕</button></div>
    <div class="hz-capa"></div>
    <div class="hz-pie"><button type="button" class="hz-ant">‹ Atrás</button><span class="hz-n" aria-live="polite"></span><button type="button" class="hz-sig">Siguiente ›</button></div>`;
  document.body.appendChild(capa);
  document.body.classList.add('con-historia');
  const zona = $('.hz-capa', capa);
  let k = Math.max(0, Math.min(4, inicio));
  const pantallas = [
    () => `<div class="hz-centro"><p class="hz-eti">${esc(mayus(fechaLarga(fecha)))}</p>
      <h2 class="hz-titulo">${esc(d.titulo)}</h2>
      ${d.celebracion ? `<p class="hz-sub">${esc(d.celebracion)}</p>` : ''}
      ${tema ? `<p class="hz-tema"><i style="background:${tema.c}"></i>${esc(tema.n)}</p>` : ''}
      <p class="hz-pista">Toca a la derecha para seguir →</p></div>`,
    () => `<div class="hz-centro"><p class="hz-eti">La Palabra</p>
      <blockquote class="hz-cita">«${esc(d.cita?.texto)}»</blockquote>
      <p class="hz-ref">${esc(d.cita?.ref)}${biblia}</p>
      ${d.audio ? '<button type="button" class="hz-boton" id="hz-play">▶ Escuchar la reflexión</button>' : VOZ_OK ? '<button type="button" class="hz-boton" id="hz-voz">🔊 Escuchar la tarjeta</button>' : ''}</div>`,
    () => `<div class="hz-centro"><p class="hz-eti">Para pensar</p>
      <p class="hz-texto">${esc(d.reflexion)}</p>
      ${d.catecismo ? `<button type="button" class="hz-enlace" id="hz-cec">Para profundizar: ${esc(d.catecismo)}</button>` : ''}</div>`,
    () => {
      const resp = diario()[fecha] || '';
      return `<div class="hz-centro"><p class="hz-eti">Tu respuesta</p>
      <label class="hz-preg" for="hz-diario">${esc(d.pregunta)}</label>
      <textarea id="hz-diario" rows="4" placeholder="Escribe aquí. Solo tú lo ves.">${esc(resp)}</textarea>
      <p class="hz-nota" id="hz-nota">${resp ? 'Guardado en tu celular ✓' : 'Se guarda solo en este celular.'}</p></div>`;
    },
    () => {
      const hecho = estaHecho(fecha); const esFav = favs().has(fecha);
      const refs = (d.lecturas?.items || []).map((x) => esc(x.ref)).join(' · ');
      return `<div class="hz-centro"><p class="hz-eti">Para hoy</p>
      <p class="hz-accion">${esc(d.accion)}</p>
      <button type="button" class="hz-hecho ${hecho ? 'on' : ''}" id="hz-hecho">${hecho ? '✓ ¡Lo hice!' : 'Lo hice'}<small>${paso ? `Marca el paso ${paso.n} del reto` : 'Marca la acción de hoy'}</small></button>
      ${d.lecturas?.url ? `<a class="hz-boton" id="hz-lect" href="${esc(d.lecturas.url)}" target="_blank" rel="noopener">Leer las lecturas de hoy</a>${refs ? `<p class="hz-refs">${refs}</p>` : ''}` : ''}
      <div class="hz-fila"><button type="button" class="hz-boton" id="hz-comp">Compartir</button><button type="button" class="hz-boton" id="hz-fav">${esFav ? '♥ Guardada' : '♡ Guardar'}</button></div></div>`;
    },
  ];
  const conectar = () => {
    const voz = $('#hz-voz', capa); if (voz) conectarVoz(d, voz);
    $('#hz-play', capa)?.addEventListener('click', async (e) => {
      const a = $('#audio'); const src = new URL(d.audio, location.href).href;
      if (a.src !== src) a.src = src;
      if (a.paused) { try { await a.play(); } catch { toast('No se pudo reproducir el audio'); } } else a.pause();
      e.currentTarget.textContent = a.paused ? '▶ Escuchar la reflexión' : '❚❚ Pausar';
    });
    $('#hz-cec', capa)?.addEventListener('click', () => hojaCatecismo(d.catecismo));
    const ta = $('#hz-diario', capa);
    if (ta) {
      let t;
      ta.oninput = () => {
        clearTimeout(t);
        t = setTimeout(() => {
          const dd = diario(); const val = ta.value.trim();
          if (val) dd[fecha] = ta.value; else delete dd[fecha];
          guardado.escribir('uc_diario', dd);
          $('#hz-nota', capa).textContent = val ? 'Guardado en tu celular ✓' : 'Se guarda solo en este celular.';
        }, 400);
      };
    }
    $('#hz-hecho', capa)?.addEventListener('click', (e) => {
      const btn = e.currentTarget; const si = !estaHecho(fecha);
      marcarHecho(fecha, si);
      btn.classList.toggle('on', si);
      btn.firstChild.textContent = si ? '✓ ¡Lo hice!' : 'Lo hice';
      if (si) {
        const a = avanceReto(); const completo = a && a.n === a.total;
        celebrar(btn, completo);
        toast(completo ? '¡Completaste el reto! Dios te bendiga.' : paso && a ? `¡Paso ${paso.n} hecho! Llevas ${a.n} de ${a.total}.` : '¡Bien hecho!');
      }
    });
    $('#hz-comp', capa)?.addEventListener('click', () => compartir(d, fecha));
    $('#hz-fav', capa)?.addEventListener('click', (e) => {
      const on = alternarFav(fecha);
      e.currentTarget.textContent = on ? '♥ Guardada' : '♡ Guardar';
      toast(on ? 'Tarjeta guardada en el archivo' : 'Quitada de guardadas');
    });
  };
  const pintar = () => {
    capa.dataset.k = k;
    capa.querySelectorAll('.hz-barras i').forEach((b, j) => b.classList.toggle('on', j <= k));
    $('.hz-nom', capa).textContent = 'unicordis · ' + HZ_NOMBRES[k];
    $('.hz-n', capa).textContent = `${k + 1} de 5`;
    $('.hz-ant', capa).disabled = k === 0;
    $('.hz-sig', capa).textContent = k === 4 ? 'Terminar ✓' : 'Siguiente ›';
    zona.innerHTML = pantallas[k]();
    zona.scrollTop = 0;
    zona.classList.remove('entra'); void zona.offsetWidth; zona.classList.add('entra');
    conectar();
  };
  const ir = (n) => { if (n < 0) return; if (n > 4) { cerrar(); if (n === 5) toast('Tarjeta terminada. ¡Hasta mañana!'); return; } k = n; pintar(); };
  const tecla = (e) => {
    if (e.target.closest && e.target.closest('textarea, input')) return;
    if (e.key === 'ArrowRight') ir(k + 1);
    else if (e.key === 'ArrowLeft') ir(k - 1);
    else if (e.key === 'Escape' && $('#hoja').hidden) cerrar();
  };
  function cerrar(silencio = false) {
    if (!capa.isConnected) return;
    capa.remove(); document.body.classList.remove('con-historia');
    document.removeEventListener('keydown', tecla);
    callar();
    if (estado.historia === control) estado.historia = null;
    if (!silencio && alCerrar) alCerrar();
  }
  zona.addEventListener('click', (e) => {
    if (e.target.closest('button, a, textarea, input, label, select')) return;
    if (String(window.getSelection?.() || '')) return;
    if (e.clientX < innerWidth * 0.3) ir(k - 1); else ir(k + 1);
  });
  $('.hz-ant', capa).onclick = () => ir(k - 1);
  $('.hz-sig', capa).onclick = () => ir(k + 1);
  $('.hz-x', capa).onclick = () => cerrar();
  document.addEventListener('keydown', tecla);
  const control = { ir, cerrar, capa, get k() { return k; } };
  estado.historia = control;
  pintar();
  $('.hz-sig', capa).focus({ preventScroll: true });
  return control;
}

/* Deslizar a los lados en la tarjeta para pasar de día. */
function conectarDeslizar(v, ant, sig, origen) {
  const card = $('.card, .portada', v); if (!card || origen) return;
  let x0 = null, y0 = null;
  card.addEventListener('touchstart', (e) => { const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; }, { passive: true });
  card.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const t = e.changedTouches[0]; const dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const destino = dx < 0 ? sig : ant; if (!destino) return;
    window.scrollTo({ top: 0 }); animar(v); callar(); renderHoy(v, destino.fecha);
  }, { passive: true });
}
/* En la tarjeta de hoy: cuánto falta para la próxima. */
function conectarProxima(v, fecha, prox) {
  if (fecha !== hoyISO() || !prox) return;
  const caja = document.createElement('p'); caja.className = 'proxima'; caja.setAttribute('aria-live', 'off');
  const nav = $('.nav-dias', v); if (!nav) return;
  nav.after(caja);
  const meta = inicioDia(prox.fecha);
  const tic = () => {
    const m = Math.max(0, Math.ceil((meta - Date.now()) / 60000));
    if (!caja.isConnected) { clearInterval(estado.reloj); return; }
    caja.textContent = m <= 0 ? 'La próxima tarjeta ya está lista.' : `La próxima tarjeta se abre en ${m >= 60 ? Math.floor(m / 60) + ' h ' : ''}${m % 60} min.`;
  };
  tic(); clearInterval(estado.reloj); estado.reloj = setInterval(tic, 30000);
}

const VOZ_OK = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
function callar() { if (VOZ_OK) { try { speechSynthesis.cancel(); } catch { /* nada */ } } }
function vozEspanol() {
  if (!VOZ_OK) return null;
  const vs = speechSynthesis.getVoices().filter((x) => /^es/i.test(x.lang));
  return vs.find((x) => /CO/i.test(x.lang)) || vs.find((x) => /(MX|US|419)/i.test(x.lang)) || vs[0] || null;
}
function bloqueVoz(d) {
  if (d.audio || !VOZ_OK) return '';
  return `<button class="voz-btn" type="button" id="voz" aria-label="Escuchar la tarjeta"><span class="ico">🔊</span><span><b>Escuchar la tarjeta</b><small>Con la voz de tu celular</small></span></button>`;
}
function conectarVoz(d, b = $('#voz')) {
  if (!b) return;
  b.onclick = () => {
    if (speechSynthesis.speaking) { callar(); b.classList.remove('on'); return; }
    const punto = (t) => { t = String(t || '').trim(); return !t ? '' : /[.?!…]$/.test(t) ? t : t + '.'; };
    const texto = [punto(d.titulo), punto(d.cita?.texto), punto(d.cita?.ref), 'Para pensar.', punto(d.reflexion), 'Pregunta del día.', punto(d.pregunta), 'Hoy hago esto.', punto(d.accion)]
      .filter(Boolean).join(' ').replace(/(\d+),(\d+)/g, '$1, $2');
    const u = new SpeechSynthesisUtterance(texto);
    u.lang = 'es-CO'; u.rate = 0.95;
    const voz = vozEspanol(); if (voz) u.voice = voz;
    u.onend = u.onerror = () => b.classList.remove('on');
    b.classList.add('on');
    speechSynthesis.speak(u);
  };
}
function bloqueAudio(d) {
  if (!d.audio) return bloqueVoz(d);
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
  x.fillStyle = col.ink; x.textAlign = 'center';
  x.font = '400 40px Poppins'; x.fillText(fechaLarga(fecha), W / 2, 160);
  x.font = '600 50px Poppins'; x.fillText(d.celebracion || d.tiempo || '', W / 2, 232);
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
  try {
    const logo = await cargarImagen('icons/logo.svg');
    const lw = 420, lh = lw * logo.height / logo.width;
    x.drawImage(logo, (W - lw) / 2, bottom - 70 - lh * 0.75, lw, lh);
  } catch { x.fillStyle = '#1C2B45'; x.font = '600 60px Poppins'; x.fillText('unicordis', W / 2, bottom - 80); }
  x.fillStyle = col.ink; x.font = '400 36px Poppins';
  x.fillText('unicordis', W / 2, H - 90);
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
async function compartir(d, fecha) {
  const url = urlApp();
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
async function renderReto(v, irAHoy = false, listaAbierta = false) {
  if (!estado.reto) { try { estado.reto = await json('contenido/reto.json'); } catch { estado.reto = null; } }
  const r = estado.reto;
  if (!r) { v.innerHTML = '<div class="vacio">El reto todavía no está publicado.</div>'; return; }
  const hechos = retoHechos();
  const n = r.pasos.filter((p) => hechos[p.n]).length, total = r.pasos.length;
  const hoy = fechaActiva();
  const C = 2 * Math.PI * 32;
  v.innerHTML = `
    <div class="reto-top">
      <div class="anillo"><svg viewBox="0 0 76 76" aria-hidden="true">
        <defs><linearGradient id="gr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C8304F"/><stop offset="1" stop-color="#E0A93B"/></linearGradient></defs>
        <circle cx="38" cy="38" r="32" fill="none" stroke="var(--track)" stroke-width="8"/>
        <circle cx="38" cy="38" r="32" fill="none" stroke="url(#gr)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - n / total)}"/></svg>
        <div class="num"><b>${n}</b><span>de ${total}</span></div></div>
      <div><h2>${esc(r.titulo)}</h2><p>${esc(r.subtitulo || '')}</p></div>
    </div>
    ${r.estado !== 'aprobado' ? '<span class="borrador">Borrador · pendiente de aprobación</span>' : ''}
    ${caminoReto(r, hechos, hoy)}
    ${n === total ? `<div class="logro"><b>¡Completaste el reto!</b>Hiciste los ${total} pasos. Que esta Navidad te deje un solo corazón con tu grupo.
      <button class="btn prim ancho" type="button" id="logro">Compartir mi logro</button></div>` : ''}
    <details class="lista-pasos" ${listaAbierta ? 'open' : ''}><summary>Ver los ${total} pasos en lista</summary>
    ${r.pasos.map((p) => {
      const bloqueado = p.fecha > hoy && !estado.config?.modoDemo;
      const ok = !!hechos[p.n];
      return `<div class="paso ${p.fecha === hoy ? 'hoy' : ''} ${bloqueado ? 'bloq' : ''} ${ok ? 'ok' : ''}" id="paso-${p.n}">
        <input type="checkbox" id="cb-${p.n}" data-n="${p.n}" ${ok ? 'checked' : ''} ${bloqueado ? 'disabled' : ''} aria-label="Paso ${p.n} hecho">
        <div class="cuerpo"><label for="cb-${p.n}"><div class="d">Paso ${p.n} · ${esc(fechaCorta(p.fecha))}${p.celebracion ? ' · ' + esc(p.celebracion) : ''}${p.fecha === hoy ? '<span class="hoy-tag">Hoy</span>' : ''}</div>
        <div class="t">${esc(p.titulo)}</div></label><div class="r">${esc(p.ref)}</div>
        <div class="a">${esc(p.accion)}</div>
        ${publicada(p.fecha) ? `<button class="ver" type="button" data-ver="${p.fecha}">Ver la tarjeta de este día →</button>` : ''}</div></div>`;
    }).join('')}
    <p class="sub" style="text-align:center;margin-top:6px">${bloqueadoTexto(r, hoy)}</p></details>`;
  v.querySelectorAll('input[data-n]').forEach((cb) => {
    cb.onchange = () => {
      const h = retoHechos();
      h[cb.dataset.n] = cb.checked; guardado.escribir('uc_reto_' + r.id, h);
      const nuevo = r.pasos.filter((p) => h[p.n]).length;
      if (cb.checked) { celebrar(cb, nuevo === total); toast(nuevo === total ? '¡Completaste el reto! Dios te bendiga.' : `¡Paso hecho! Llevas ${nuevo} de ${total}.`); }
      renderReto(v, false, true);
    };
  });
  v.querySelectorAll('[data-parada]').forEach((b) => {
    b.onclick = () => {
      if (b.hasAttribute('data-cerrada')) { toast(`Esta parada se abre el ${fechaLarga(b.dataset.parada)}.`); return; }
      irA('hoy', { fecha: b.dataset.parada, origen: 'reto', abrir: true });
    };
  });
  v.querySelectorAll('[data-ver]').forEach((b) => { b.onclick = () => irA('hoy', { fecha: b.dataset.ver, origen: 'reto', abrir: true }); });
  $('#logro', v)?.addEventListener('click', async () => {
    const texto = `¡Terminé el ${r.titulo} en unicordis! ${urlApp()}`;
    if (navigator.share) { try { await navigator.share({ text: texto }); } catch { /* cancelado */ } }
    else { try { await navigator.clipboard.writeText(texto); toast('Texto copiado'); } catch { toast(texto); } }
  });
  if (irAHoy) { const el = v.querySelector('.parada.es-hoy'); if (el && !el.matches(':first-child')) el.scrollIntoView({ block: 'center' }); }
}
function caminoReto(r, hechos, hoy) {
  const l = leidas(); const dr = diario();
  const ZIG = ['z0', 'z1', 'z2', 'z1'];
  const NOMBRE = { hecho: 'hecha', hoy: 'hoy', leida: 'leída', pendiente: 'sin hacer', futuro: 'todavía no se abre' };
  const paradas = r.pasos.map((p, k) => {
    const futuro = p.fecha > hoy && !estado.config?.modoDemo;
    const est = hechos[p.n] ? 'hecho' : p.fecha === hoy ? 'hoy' : futuro ? 'futuro' : l.has(p.fecha) ? 'leida' : 'pendiente';
    const abierta = publicada(p.fecha) && !futuro;
    return `<li class="parada ${ZIG[k % 4]} ${est}${p.fecha === hoy ? ' es-hoy' : ''}">
      <button type="button" class="pa-circ" data-parada="${p.fecha}" ${abierta ? '' : 'data-cerrada'} aria-label="Paso ${p.n}, ${esc(fechaLarga(p.fecha))}, ${NOMBRE[est]}">${hechos[p.n] ? '✓' : p.n}</button>
      <div class="pa-txt"><span class="pa-f">${esc(fechaCorta(p.fecha))}${p.fecha === hoy ? ' · Hoy' : ''}</span><span class="pa-t">${esc(p.titulo)}</span>${dr[p.fecha] ? '<span class="pa-r">✎ Respondida</span>' : ''}</div></li>`;
  }).join('');
  const fin = finReto();
  return `<div class="mi-camino"><div class="mc-tit">Mi camino de Navidad</div>
    <ol class="sendero">${paradas}</ol>
    ${fin ? `<div class="pa-meta">★ Meta: ${esc(fechaLarga(fin))}</div>` : ''}
    <div class="mc-ley"><span><i class="hecho"></i>Hecha</span><span><i class="hoy"></i>Hoy</span><span><i class="leida"></i>Leída</span><span><i class="futuro"></i>Próxima</span></div></div>`;
}
function bloqueadoTexto(r, hoy) {
  const prox = r.pasos.find((p) => p.fecha > hoy);
  if (estado.config?.modoDemo || !prox) return '';
  return 'Cada paso se puede marcar desde su día.';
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
  const ag = estado.grupo
    ? { eventos: guardado.leer('uc_agenda_grupo', []).map((e) => ({ actividad: e.titulo, fecha: e.fecha, hora: e.hora, lugar: e.lugar, llevar: e.detalle })) }
    : await cargarAgenda();
  const hoy = hoyISO();
  const proximos = (ag.eventos || []).filter((e) => (e.fecha || '') >= hoy).sort((a, b) => (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')));
  v.innerHTML = `<h2 class="sec">Agenda de ${esc(nombreGrupo() || 'el grupo')}</h2>
    <p class="sub">Próximas actividades del grupo.${ag.ejemplo ? ' Estos eventos son de ejemplo.' : ''}</p>
    ${estado.grupo?.rol === 'encargado' ? '<button class="btn ancho" type="button" data-g="panel">Agregar o quitar actividades</button>' : ''}
    ${conNube() && !estado.grupo ? '<button class="btn ancho" type="button" data-g="unirme">Unirme a mi grupo para ver su agenda</button>' : ''}
    ${proximos.length ? proximos.map((e) => {
      const d = aFecha(e.fecha);
      const dd = new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', day: 'numeric' }).format(d);
      const mm = new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', month: 'short' }).format(d);
      return `<div class="evento"><div class="cal"><b>${dd}</b><span>${esc(mm)}</span></div>
        <div><div class="t">${esc(e.actividad)}</div>
        <div class="m">${esc(fechaLarga(e.fecha))}${e.hora ? ' · ' + esc(e.hora) : ''}${e.lugar ? ' · ' + esc(e.lugar) : ''}</div>
        ${e.llevar ? `<div class="m">${estado.grupo ? '' : 'Llevar: '}${esc(e.llevar)}</div>` : ''}</div></div>`;
    }).join('') : `<div class="vacio"><div class="big">▦</div><p>Por ahora no hay actividades anunciadas.<br>Cuando el grupo programe una, aparece aquí.</p></div>`}`;
}

/* ---------- ARCHIVO ---------- */
function renderArchivo(v) {
  const hoy = fechaActiva();
  const f = favs(); const dr = diario();
  const q = (estado.busca || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const plano = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const lista = estado.indice.filter((x) => x.fecha <= hoy || estado.config?.modoDemo).slice().reverse()
    .filter((x) => estado.filtro === 'todos' || (estado.filtro === 'favs' ? f.has(x.fecha) : estado.filtro === 'diario' ? !!dr[x.fecha] : x.tema === estado.filtro))
    .filter((x) => !q || plano(x.titulo + ' ' + fechaLarga(x.fecha) + ' ' + (dr[x.fecha] || '')).includes(q));
  const chip = (k, n) => `<button class="chip ${estado.filtro === k ? 'on' : ''}" data-f="${k}">${n}</button>`;
  const vacio = estado.filtro === 'favs' ? 'Todavía no has guardado tarjetas. Toca ♡ Guardar en una tarjeta.'
    : estado.filtro === 'diario' ? 'Aquí verás las tarjetas en las que escribiste tu respuesta.'
    : estado.indice.length && estado.indice[0].fecha > hoy ? 'Las tarjetas aparecen aquí desde el primer día del reto.' : 'No hay tarjetas en este filtro.';
  v.innerHTML = `<h2 class="sec">Archivo</h2><p class="sub">Vuelve a las tarjetas anteriores, a las que guardaste y a tus respuestas.</p>
    <input type="search" class="busca" id="busca" placeholder="Buscar por título, fecha o lo que escribiste" value="${esc(estado.busca || '')}" aria-label="Buscar en el archivo">
    <div class="chips">${chip('todos', 'Todas')}${chip('favs', '♥ Guardadas')}${chip('diario', '✎ Mis respuestas')}${Object.entries(TEMAS).map(([k, t]) => chip(k, t.n)).join('')}</div>
    ${lista.length ? lista.map((x) => `<button class="item" data-fecha="${x.fecha}">
      <span class="pt" style="background:${(TEMAS[x.tema] || {}).c || '#999'}"></span>
      <span><span class="t">${esc(x.titulo)}</span><br><span class="d">${esc(fechaLarga(x.fecha))} · ${esc((TEMAS[x.tema] || {}).n || '')}</span></span>
      <span class="marcas">${estaHecho(x.fecha) ? '<span title="Lo hiciste">✓</span>' : ''}${dr[x.fecha] ? '<span title="Escribiste tu respuesta">✎</span>' : ''}${f.has(x.fecha) ? '<span title="Guardada">♥</span>' : ''}</span></button>`).join('')
    : `<div class="vacio">${vacio}</div>`}`;
  v.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { estado.filtro = b.dataset.f; renderArchivo(v); }; });
  const bx = $('#busca', v);
  bx.oninput = () => { estado.busca = bx.value; const pos = bx.selectionStart; renderArchivo(v); const nb = $('#busca', v); nb.focus(); try { nb.setSelectionRange(pos, pos); } catch { /* nada */ } };
  v.querySelectorAll('[data-fecha]').forEach((b) => { b.onclick = () => irA('hoy', { fecha: b.dataset.fecha, origen: 'archivo' }); });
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
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); estado.instalar = e;
  if (estado.tab === 'hoy' && !$('#instalar')) { const v = $('#vista'); v.insertAdjacentHTML('beforeend', bloqueInstalar()); conectarInstalar(v); }
});

/* ---------- arranque ---------- */
async function iniciar() {
  aplicarTema();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', aplicarTema);
  try { estado.config = await json('contenido/config.json'); } catch { estado.config = {}; }
  try { estado.indice = (await json('contenido/indice.json')).dias || []; } catch { estado.indice = []; }
  try { estado.reto = await json('contenido/reto.json'); } catch { estado.reto = null; }
  $('#grupo').textContent = '';
  document.title = 'unicordis';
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
  estado.grupo = conNube() ? guardado.leer('uc_grupo', null) : null;
  estado.avisos = estado.grupo ? guardado.leer('uc_avisos', []) : [];
  const params = new URLSearchParams(location.search);
  if (conNube() && params.get('g') && !estado.grupo) guardado.escribir('uc_codigo_pendiente', params.get('g').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12));
  const nuevoDia = registrarVisita(); pintarRacha(); idDispositivo(); pedirPersistencia();
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-g]'); if (!b) return;
    const acc = b.dataset.g;
    if (acc === 'unirme') hojaUnirme();
    else if (acc === 'panel') hojaPanelGrupo();
    else if (acc === 'luego') { guardado.escribir('uc_grupo_luego', true); b.closest('.g-invita')?.remove(); toast('Cuando quieras, entra desde el menú, en «Mi grupo»'); }
    else if (acc === 'visto') { guardado.escribir('uc_avisos_vistos', [...guardado.leer('uc_avisos_vistos', []), b.dataset.id].slice(-100)); b.closest('.g-aviso')?.remove(); }
  });
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') subirYa(); });
  $('#racha').onclick = hojaRacha;
  $('#mas').onclick = hojaMas;
  document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => irA(b.dataset.tab); });
  const red = () => { $('#sin-red').hidden = navigator.onLine !== false; };
  addEventListener('online', red); addEventListener('offline', red); red();
  render();
  if (!guardado.leer('uc_bienvenida', false)) hojaBienvenida();
  else if (conNube() && params.get('admin') !== null) hojaSoyEncargado();
  else if (conNube() && guardado.leer('uc_codigo_pendiente', '') && !estado.grupo) hojaUnirme();
  else if (nuevoDia) celebrarRacha();
  sincronizar();
  if ('serviceWorker' in navigator) {
    const habia = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!habia) return;
      $('#nueva').hidden = false;
      $('#nueva-btn').onclick = () => location.reload();
    });
    navigator.serviceWorker.register('sw.js').then(() => {
      // Guarda para leer sin conexión las tarjetas de los últimos días y de los próximos ya publicados.
      const hoy = hoyISO();
      const urls = estado.indice.filter((x) => x.fecha >= sumarDias(hoy, -14) && x.fecha <= sumarDias(hoy, 7)).map((x) => `contenido/dias/${x.fecha}.json`);
      navigator.serviceWorker.ready.then((r) => r.active && r.active.postMessage({ tipo: 'precargar', urls: [...urls, 'contenido/reto.json', 'contenido/agenda.json'] }));
    }).catch(() => {});
  }
}
iniciar();
