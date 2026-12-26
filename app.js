/* unicordis · app para comunidades católicas: un rato diario con la Palabra para vivir con un solo corazón (PWA estática, sin servidor).
   La comunidad se configura en contenido/config.json.
   Contenido: contenido/*.json. Datos de cada persona: solo en su celular (localStorage). */
'use strict';
if (window.__ucViejo) throw new Error('Navegador muy antiguo para unicordis');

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

const estado = { config: null, indice: [], reto: null, tab: 'hoy', cacheDias: {}, filtro: 'todos', instalar: null, reloj: null };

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
  escribir(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin espacio: se ignora */ } },
};
function registrarVisita() {
  const hoy = hoyISO();
  const v = new Set(guardado.leer('uc_visitas', []));
  if (v.has(hoy)) return false;
  v.add(hoy); guardado.escribir('uc_visitas', [...v].sort().slice(-400));
  return true;
}
/* Reportes de errores e ideas: abre el formulario de Google de config.json ("reportes", enlace prellenado). */
const APP_VERSION = '49';
const TIPOS_REPORTE = ['Algo no funciona', 'Hay un error en una tarjeta', 'Tengo una idea o recomendación'];
function enlaceReporte(tipo, extra = '') {
  const base = estado.config?.reportes; if (!base) return '';
  let u; try { u = new URL(base); } catch { return ''; }
  const datos = [new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC', 'app v' + APP_VERSION, extra,
    'pantalla ' + screen.width + 'x' + screen.height, instalada() ? 'instalada' : 'en navegador', navigator.userAgent].filter(Boolean).join(' · ');
  for (const [k, val] of [...u.searchParams]) {
    if (val === TIPOS_REPORTE[0]) u.searchParams.set(k, TIPOS_REPORTE[tipo]);
    else if (val === 'DATOS') u.searchParams.set(k, datos);
  }
  return u.toString();
}
function abrirReporte(tipo, extra) {
  const url = enlaceReporte(tipo, extra); if (!url) return;
  contar(['reporte-error', 'reporte-tarjeta', 'reporte-idea'][tipo]);
  window.open(url, '_blank', 'noopener');
}

/* Contador de uso anónimo (GoatCounter): sin cookies ni datos personales. Solo si config.json trae "contador". */
function contar(ruta, evento = true) {
  const base = estado.config?.contador;
  if (!base || estado.config?.modoDemo || /^(localhost|127\.)/.test(location.hostname)) return;
  try {
    const u = new URL(base);
    u.searchParams.set('p', ruta);
    if (evento) u.searchParams.set('e', 'true');
    else if (document.referrer) u.searchParams.set('r', document.referrer);
    u.searchParams.set('s', `${screen.width},${screen.height},${devicePixelRatio || 1}`);
    u.searchParams.set('rnd', Math.random().toString(36).slice(2));
    new Image().src = u.href;
  } catch { /* sin contador */ }
}
const leidas = () => new Set(guardado.leer('uc_leidas', []));
function marcarLeida(fecha) {
  const l = leidas(); if (l.has(fecha)) return;
  l.add(fecha); guardado.escribir('uc_leidas', [...l].sort());
  contar('tarjeta-abierta'); contar('tarjeta-' + fecha);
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
  if (si && !estaHecho(fecha)) contar('lo-hice');
  if (si) sumarCuenta(fecha);
  setTimeout(() => pintarCuenta(fecha, si), 0);
  if (p) { const h = retoHechos(); h[p.n] = si; guardado.escribir('uc_reto_' + estado.reto.id, h); }
  else { const h = guardado.leer('uc_hechos', {}); h[fecha] = si; guardado.escribir('uc_hechos', h); }
  if (si) setTimeout(ofrecerAviso, 2200);
}
/* ---------- En comunidad: hora común, intención del Papa y contador anónimo del día ---------- */
const NOMBRE_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function horaComun() { const h = estado.config?.horaComun; return HORAS.includes(h) ? h : null; }
async function intencionDe(fecha) {
  if (estado.intenciones === undefined) { try { estado.intenciones = await json('contenido/intenciones.json'); } catch { estado.intenciones = null; } }
  const m = estado.intenciones?.meses?.[fecha.slice(0, 7)];
  return m ? { ...m, mes: NOMBRE_MES[Number(fecha.slice(5, 7)) - 1] } : null;
}
function urlContador() {
  const f = estado.config?.avisos?.firebase;
  if (!estado.config?.contadorComunidad || !f?.projectId || !f?.apiKey || estado.config?.modoDemo) return null;
  return { base: `https://firestore.googleapis.com/v1/projects/${f.projectId}/databases/(default)/documents`, doc: `projects/${f.projectId}/databases/(default)/documents/hechos/`, key: f.apiKey };
}
async function leerCuenta(fecha) {
  const u = urlContador(); if (!u) return null;
  try {
    const r = await fetch(`${u.base}/hechos/${fecha}?key=${u.key}`);
    if (r.status === 404) return 0;
    if (!r.ok) return null;
    return Number((await r.json()).fields?.n?.integerValue || 0);
  } catch { return null; }
}
async function sumarCuenta(fecha) {
  const u = urlContador(); if (!u || fecha !== hoyISO()) return;
  const ya = guardado.leer('uc_contado', {}); if (ya[fecha]) return;
  try {
    const r = await fetch(`${u.base}:commit?key=${u.key}`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ writes: [{ transform: { document: u.doc + fecha, fieldTransforms: [{ fieldPath: 'n', increment: { integerValue: '1' } }] } }] }) });
    if (r.ok) { ya[fecha] = true; guardado.escribir('uc_contado', ya); pintarCuenta(fecha, true); }
  } catch { /* sin conexión: se intenta la próxima vez que marque */ }
}
/* «Hoy alguien rezó por ti»: cada «Amén» de la oración de la comunidad suma 1 al día (una vez por celular). */
async function leerRezos(fecha) {
  const u = urlContador(); if (!u) return null;
  try { const r = await fetch(`${u.base}/rezos/${fecha}?key=${u.key}`); if (r.status === 404) return 0; if (!r.ok) return null; return Number((await r.json()).fields?.n?.integerValue || 0); } catch { return null; }
}
async function sumarRezo() {
  const u = urlContador(); const fecha = hoyISO(); if (!u) return;
  const ya = guardado.leer('uc_rezado', {}); if (ya[fecha]) return;
  try {
    const r = await fetch(`${u.base}:commit?key=${u.key}`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ writes: [{ transform: { document: u.doc.replace('/hechos/', '/rezos/') + fecha, fieldTransforms: [{ fieldPath: 'n', increment: { integerValue: '1' } }] } }] }) });
    if (r.ok) { guardado.escribir('uc_rezado', { [fecha]: true }); pintarRezos(fecha); }
  } catch { /* sin conexión */ }
}
async function pintarRezos(fecha) {
  const el = document.getElementById('co-rezos'); if (!el || el.dataset.fecha !== fecha) return;
  const n = await leerRezos(fecha);
  if (!n) { el.hidden = true; return; }
  el.innerHTML = ico('manos') + (n === 1 ? ' Hoy alguien de la comunidad rezó por todos, también por ti.' : ` Hoy ${n} personas de la comunidad rezaron por todos, también por ti.`);
  el.hidden = false;
}
const MINIMO_CUENTA = 3; // con menos personas el contador no se muestra
function textoCuenta(n) { return `${n} personas de la comunidad ya hicieron el paso de hoy`; }
/* La vela de la comunidad: cada «Lo hice» de hoy enciende una vela. Sin nombres.
   Con menos de 3 personas solo se ve tu vela, para que nadie sepa quién hizo el paso. */
const VELA = (on, nueva) => `<svg class="vela${on ? ' on' : ''}${nueva ? ' nueva' : ''}" viewBox="0 0 20 40" aria-hidden="true">
  <path class="llama" d="M10 3c3 4 4.5 6.5 4.5 9a4.5 4.5 0 0 1-9 0C5.5 9.5 7 7 10 3z"/>
  <path class="mecha" d="M10 15.5v3"/><rect class="cuerpo" x="5" y="18.5" width="10" height="19" rx="2"/></svg>`;
async function pintarCuenta(fecha, recien = false) {
  const el = document.getElementById('co-cuenta'); if (!el || el.dataset.fecha !== fecha) return;
  const yo = estaHecho(fecha);
  const n = await leerCuenta(fecha);
  const total = Math.max(n || 0, yo ? 1 : 0);
  let velas, texto;
  if (total < MINIMO_CUENTA) {
    velas = VELA(yo, yo && recien);
    texto = yo ? 'Tu vela está encendida hoy. Cuando más personas de la comunidad hagan el paso, verás sus velas aquí.' : 'Enciende tu vela: haz el paso de hoy y toca «Lo hice».';
  } else {
    const max = 21, ver = Math.min(total, max);
    velas = Array.from({ length: ver }, (_, i) => VELA(true, recien && i === ver - 1)).join('') + (total > max ? `<span class="mas-velas">+${total - max}</span>` : '');
    texto = `<b>${total} velas encendidas hoy</b> en la comunidad.${yo ? ' Una es la tuya.' : ' Enciende la tuya con «Lo hice».'}`;
  }
  el.innerHTML = `<div class="velas${total < MINIMO_CUENTA ? ' una' : ''}">${velas}</div><p>${texto}</p>${yo ? '<button type="button" class="co-invitar" id="co-invitar">Invita a alguien a encender su vela</button>' : ''}`;
  $('#co-invitar', el)?.addEventListener('click', compartirApp);
  el.setAttribute('aria-label', total < MINIMO_CUENTA ? (yo ? 'Tu vela está encendida' : 'Tu vela está apagada') : `${total} velas encendidas hoy en la comunidad`);
  el.hidden = false;
}
function horaBogota() { const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).split(':').map(Number); return p[0] + p[1] / 60; }
/* «hoy» si el aviso de esa hora todavía sale hoy (la hora no ha pasado en Bogotá y hay tarjeta de hoy); si no, «mañana».
   El de las 8 p. m. sale desde las 7:45 (avisos/enviar.mjs), así que para esa hora el límite es 7:45. */
function cuandoAviso(hora) { return horaBogota() < (hora === 20 ? hora - 0.25 : hora) && estado.indice?.some((x) => x.fecha === hoyISO()) ? 'hoy' : 'mañana'; }
function ahoraRezamos() { const h = horaComun(); if (h == null) return false; const a = horaBogota(); return a >= h - 1 / 6 && a < h + 0.75; }
const AVE_MARIA = 'Dios te salve, María, llena eres de gracia, el Señor es contigo; bendita tú eres entre todas las mujeres, y bendito es el fruto de tu vientre, Jesús. Santa María, Madre de Dios, ruega por nosotros, pecadores, ahora y en la hora de nuestra muerte. Amén.';
const GLORIA = 'Gloria al Padre, y al Hijo, y al Espíritu Santo. Como era en el principio, ahora y siempre, por los siglos de los siglos. Amén.';
const PADRE_NUESTRO = 'Padre nuestro, que estás en el cielo, santificado sea tu Nombre; venga a nosotros tu reino; hágase tu voluntad en la tierra como en el cielo. Danos hoy nuestro pan de cada día; perdona nuestras ofensas, como también nosotros perdonamos a los que nos ofenden; no nos dejes caer en la tentación, y líbranos del mal. Amén.';
async function hojaOracion() {
  callar();
  const it = await intencionDe(hoyISO());
  let reloj = null;
  const h = abrirHoja(`<div class="oracion">
    <h2>Rezamos juntos</h2>
    <p class="chica">${ahoraRezamos() ? 'Ahora mismo' : 'Cada día a las ' + esc(textoHora(horaComun() ?? 20))}, cada uno desde donde esté, la comunidad reza con un solo corazón. Son unos 5 minutos.</p>
    <ol class="or-pasos">
      <li><b>Ponte en presencia de Dios.</b> Haz la señal de la cruz y respira despacio.</li>
      ${it ? `<li><b>Por la intención del Papa: ${esc(it.titulo)}.</b> ${esc(it.texto)}</li>` : ''}
      <li><b>Padre nuestro.</b><span class="or-texto">${esc(PADRE_NUESTRO)}</span></li>
      <li><b>Ave María.</b><span class="or-texto">${esc(AVE_MARIA)}</span></li>
      <li><b>Gloria.</b><span class="or-texto">${esc(GLORIA)}</span></li>
      <li><b>Encomienda en silencio a alguien de la comunidad.</b> Piensa en una persona y pon su nombre en las manos de Dios.</li>
      <li><b>Ofrecemos juntos.</b><span class="or-texto">Señor, te ofrecemos esta oración por toda nuestra comunidad: que tengamos un solo corazón y una sola alma. Amén.</span></li>
    </ol>
    <button class="btn ancho" id="or-silencio" type="button">Un minuto de silencio</button>
    <button class="btn prim ancho" id="or-fin" type="button">Amén</button>
  </div>`, () => clearInterval(reloj));
  sonar('campana');
  $('#or-silencio', h).onclick = (e) => {
    const b = e.currentTarget; if (reloj) return; let s = 60; b.disabled = true; sonar('campana');
    reloj = setInterval(() => { s--; b.textContent = `Silencio… ${s} s`; if (s <= 0) { clearInterval(reloj); reloj = null; b.textContent = 'Un minuto de silencio'; b.disabled = false; sonar('campana', 2); } }, 1000);
  };
  $('#or-fin', h).onclick = () => { contar('oracion-8'); sumarRezo(); abrirHoja.cerrar(); celebrar(null); toast('Amén. Gracias por rezar con la comunidad.'); };
}
/* Pesebre que se arma: una figura por cada día del reto de Navidad; los Reyes llegan el 6 de enero. */
const FIGURAS = ['el Niño Jesús en el pesebre', 'María', 'José', 'el buey', 'la mula', 'un pastor', 'una oveja', 'el ángel', 'la estrella', 'una pastora', 'un corderito', 'el camino de los Reyes', 'los Reyes Magos'];
function figurasHasta(fecha) {
  const p = estado.reto?.pasos; if (!p?.length || !/^navidad/.test(estado.reto.id || '')) return -1;
  if (estado.config?.modoDemo && fecha >= p[0].fecha) return Math.min(FIGURAS.length - 1, p.filter((x) => x.fecha <= fecha).length - 1);
  return Math.min(FIGURAS.length - 1, p.filter((x) => x.fecha <= fecha).length - 1);
}
function persona(x, y, alto, manto, piel = '#E8C39E', extra = '') {
  const t = y - alto;
  return `<g>${extra}<path d="M${x - 11} ${y}L${x + 11} ${y}L${x + 6} ${t + 13}L${x - 6} ${t + 13}Z" fill="${manto}"/><circle cx="${x}" cy="${t + 7}" r="6.5" fill="${piel}"/></g>`;
}
function svgPesebre(k) {
  const fig = [
    `<defs><radialGradient id="luz-nino"><stop offset="0" stop-color="#FFE9A8" stop-opacity=".75"/><stop offset="1" stop-color="#FFE9A8" stop-opacity="0"/></radialGradient></defs>
     <circle cx="160" cy="132" r="48" fill="url(#luz-nino)"/>
     <path d="M95 70L160 30L225 70" fill="none" stroke="#C99A62" stroke-width="7" stroke-linejoin="round"/><rect x="103" y="68" width="6" height="88" fill="#C99A62"/><rect x="211" y="68" width="6" height="88" fill="#C99A62"/>
     <path d="M146 140L174 140L170 156L150 156Z" fill="#B07A45"/><path d="M144 140L176 140" stroke="#E0A93B" stroke-width="3"/><ellipse cx="160" cy="137" rx="10" ry="5" fill="#FFF6E0"/><circle cx="153" cy="134" r="4" fill="#E8C39E"/><circle cx="153" cy="134" r="7" fill="none" stroke="#E0A93B" stroke-width="1.5"/>`,
    persona(136, 156, 40, '#3D6FB6', '#E8C39E', '<circle cx="136" cy="123" r="9" fill="#3D6FB6"/>'),
    persona(186, 156, 46, '#8A5A2B'),
    `<ellipse cx="118" cy="146" rx="15" ry="9" fill="#8B5E3C"/><circle cx="104" cy="139" r="6" fill="#8B5E3C"/><path d="M100 133l-4-4M106 133l3-5" stroke="#F3E3BE" stroke-width="2"/>`,
    `<ellipse cx="203" cy="146" rx="14" ry="8" fill="#9A9A9A"/><circle cx="216" cy="138" r="5.5" fill="#9A9A9A"/><path d="M215 132l1-7M219 133l3-6" stroke="#9A9A9A" stroke-width="2.5"/>`,
    persona(58, 156, 44, '#6B8E4E', '#E8C39E', '<path d="M70 112L70 156" stroke="#7A4E2D" stroke-width="2.5"/><path d="M70 112c5 0 5 7 0 7" fill="none" stroke="#7A4E2D" stroke-width="2.5"/>'),
    `<g fill="#F7F3EA" stroke="#CFC6B4"><circle cx="78" cy="150" r="6"/><circle cx="85" cy="147" r="6"/><circle cx="91" cy="151" r="5"/></g><circle cx="94" cy="146" r="3.5" fill="#5B5B5B"/>`,
    `<g><ellipse cx="58" cy="52" rx="13" ry="6" fill="#FFFFFF" stroke="#E0A93B" transform="rotate(-25 58 52)"/><ellipse cx="82" cy="52" rx="13" ry="6" fill="#FFFFFF" stroke="#E0A93B" transform="rotate(25 82 52)"/></g>` + persona(70, 78, 34, '#FFFFFF', '#E8C39E', '') + '<circle cx="70" cy="45" r="8" fill="none" stroke="#E0A93B" stroke-width="1.5"/>',
    `<path d="M160 4l4 10 11 1-8 7 3 11-10-6-10 6 3-11-8-7 11-1z" fill="#E0A93B"/><path d="M160 30L160 52" stroke="#E0A93B" stroke-width="1.5" stroke-dasharray="2 3"/>`,
    persona(28, 156, 38, '#C8304F', '#E8C39E', '<circle cx="28" cy="125" r="8" fill="#C8304F"/>'),
    `<g fill="#F7F3EA" stroke="#CFC6B4"><circle cx="44" cy="152" r="4.5"/><circle cx="49" cy="150" r="4.5"/></g><circle cx="53" cy="149" r="2.8" fill="#5B5B5B"/>`,
    `<path d="M236 156C250 140 270 132 320 128" fill="none" stroke="#D8C7A3" stroke-width="6" stroke-linecap="round"/><rect x="300" y="88" width="4" height="40" fill="#7A4E2D"/><path d="M302 88c-10-6-18-2-22 4M302 88c10-6 18-2 22 4M302 88c-4-8-2-14 0-16M302 88c4-8 2-14 0-16" stroke="#4F7A3A" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
    [[244, '#6A3D8F'], [266, '#C8304F'], [288, '#2F7A52']].map(([x, c]) => persona(x, 156, 44, c, x === 288 ? '#8D5A3B' : '#E8C39E', `<path d="M${x - 6} ${118}l2 -7 4 5 4 -5 2 7z" fill="#E0A93B"/>`)).join('') + '<rect x="234" y="136" width="8" height="7" rx="1" fill="#E0A93B"/>',
  ];
  const orden = [11, 0, 3, 4, 5, 6, 9, 10, 1, 2, 7, 8, 12];
  return `<svg class="pesebre" viewBox="0 0 320 166" role="img" aria-label="Pesebre con ${k + 1} de ${FIGURAS.length} figuras">
    <rect x="0" y="156" width="320" height="10" rx="3" fill="#C9B48A"/>
    ${orden.filter((i) => i <= k).map((i) => `<g class="fig${i === k ? ' nueva' : ''}">${fig[i]}</g>`).join('')}</svg>`;
}
const VILLANCICOS = { '2026-12-25': 'Noche de paz', '2026-12-26': 'Los peces en el río', '2026-12-27': 'Campana sobre campana', '2026-12-28': 'El tamborilero', '2026-12-29': 'Adeste fideles (Venid, fieles)', '2026-12-30': 'Ya viene el niñito', '2026-12-31': 'Mi burrito sabanero', '2027-01-01': 'Dime, niño, ¿de quién eres?', '2027-01-02': 'Los pastores a Belén', '2027-01-03': 'Hacia Belén va una burra', '2027-01-04': 'Ángeles cantando están', '2027-01-05': 'Vamos, pastores, vamos', '2027-01-06': 'Ya vienen los Reyes Magos' };
function angelusOn() { return guardado.leer('uc_angelus', true) !== false; }
function horaAngelus() { const a = horaBogota(); return a >= 11.75 && a < 13; }
function bloqueDia(fecha, d, conPregunta) {
  const esHoy = fecha === hoyISO();
  const k = figurasHasta(fecha);
  const vil = VILLANCICOS[fecha];
  const partes = [];
  if (esHoy && angelusOn() && horaAngelus()) partes.push(`<button type="button" class="dia-item angelus" id="co-angelus"><span class="di-ico">${ico('campana')}</span><span><b>Es mediodía: rezamos el Ángelus</b><small>Un minuto con María. Tócalo para rezarlo.</small></span></button>`);
  if (conPregunta && d?.pregunta) partes.push(`<div class="dia-item"><span class="di-ico">${ico('pensar')}</span><span><b>Para llevar hoy contigo</b><small>${esc(d.pregunta)}</small></span></div>`);
  const fila = [];
  if (k >= 0 && fecha <= finReto()) fila.push(`<button type="button" class="dia-mini" id="co-pesebre" aria-label="Nuestro pesebre: hoy ${k === FIGURAS.length - 1 ? 'llegan' : 'llega'} ${esc(FIGURAS[k])}. Míralo en Reto."><span class="di-ico">${ico('estrella')}</span><span><b>Pesebre</b><small>Hoy ${k === FIGURAS.length - 1 ? 'llegan' : 'llega'} ${esc(FIGURAS[k])}</small></span></button>`);
  if (vil) fila.push(`<a class="dia-mini" href="https://www.youtube.com/results?search_query=${encodeURIComponent('villancico ' + vil)}" target="_blank" rel="noopener" aria-label="Villancico del día: ${esc(vil)}. Se abre en YouTube."><span class="di-ico">${ico('musica')}</span><span><b>Villancico</b><small>${esc(vil)}</small></span></a>`);
  if (fila.length) partes.push(`<div class="dia-fila">${fila.join('')}</div>`);
  return partes.length ? `<section class="dia-extra">${partes.join('')}</section>` : '';
}
const ANGELUS = [
  ['℣.', 'El Ángel del Señor anunció a María.'], ['℟.', 'Y concibió por obra y gracia del Espíritu Santo.'], ['', 'Dios te salve, María…'],
  ['℣.', 'He aquí la esclava del Señor.'], ['℟.', 'Hágase en mí según tu palabra.'], ['', 'Dios te salve, María…'],
  ['℣.', 'Y el Verbo se hizo carne.'], ['℟.', 'Y habitó entre nosotros.'], ['', 'Dios te salve, María…'],
  ['℣.', 'Ruega por nosotros, santa Madre de Dios.'], ['℟.', 'Para que seamos dignos de alcanzar las promesas de nuestro Señor Jesucristo.'],
  ['', 'Oremos. Derrama, Señor, tu gracia en nuestros corazones, para que, habiendo conocido por el anuncio del Ángel la encarnación de tu Hijo, lleguemos por su pasión y su cruz a la gloria de la resurrección. Por Jesucristo, nuestro Señor. Amén.'],
];
function hojaAngelus() {
  callar(); sonar('campana', 3);
  const h = abrirHoja(`<div class="oracion"><h2>El Ángelus</h2>
    <p class="chica">Al mediodía, la Iglesia recuerda que Dios se hizo hombre en el seno de María. En cada «Dios te salve, María…» se reza el Ave María completo.</p>
    <div class="angelus-texto">${ANGELUS.map(([v, t]) => `<p>${v ? `<b>${v}</b> ` : ''}${esc(t)}</p>`).join('')}</div>
    <details class="chica"><summary>Ver el Ave María completo</summary><p>${esc(AVE_MARIA)}</p></details>
    <button class="btn prim ancho" id="an-fin" type="button">Amén</button>
    <p class="chica" style="text-align:center;margin-top:8px">Puedes quitar este recordatorio en el menú ☰.</p></div>`);
  $('#an-fin', h).onclick = () => { contar('angelus'); abrirHoja.cerrar(); toast('Amén. Que María te acompañe hoy.'); };
}
function bloqueComunidad(fecha) {
  const h = horaComun(); const esHoy = fecha === hoyISO();
  return `<section class="comunidad" id="comunidad" data-fecha="${fecha}">
    ${esHoy && urlContador() ? `<div class="co-cuenta" id="co-cuenta" data-fecha="${fecha}" hidden></div><div class="co-rezos" id="co-rezos" data-fecha="${fecha}" hidden></div>` : ''}
    <div class="co-intencion" id="co-intencion" hidden></div>
    ${h != null ? `<div class="co-hora${esHoy && ahoraRezamos() ? ' ahora' : ''}">${esHoy && ahoraRezamos() ? '<b>♥ Ahora estamos rezando juntos.</b>' : `A las <b>${esc(textoHora(h))}</b> rezamos todos juntos.`}${estadoAviso() === 'listo' && !(esHoy && modoTarjetaAviso()) && !avisoDescartadoHoy() ? ` <button type="button" class="co-avisar" id="co-avisar">Avisarme a esa hora</button>` : ''}
      <button type="button" class="btn ${esHoy && ahoraRezamos() ? 'prim' : ''} ancho co-rezar" id="co-rezar">Rezar la oración de la comunidad</button></div>` : ''}
  </section>`;
}
async function conectarComunidad(v, fecha) {
  const sec = $('#comunidad', v); if (!sec) return;
  $('#co-avisar', v)?.addEventListener('click', () => activarAviso(horaComun(), () => { if (estado.tab === 'hoy' && v.isConnected) renderHoy(v, fecha); }));
  $('#co-rezar', v)?.addEventListener('click', hojaOracion);
  $('#co-angelus', v)?.addEventListener('click', hojaAngelus);
  $('#co-pesebre', v)?.addEventListener('click', () => irA('reto'));
  pintarCuenta(fecha); pintarRezos(fecha);
  const it = await intencionDe(fecha); const el = $('#co-intencion', v);
  if (it && el) {
    el.innerHTML = `<div class="co-eti">Intención del Papa para ${esc(it.mes)}</div><b>${esc(it.titulo)}</b><p>${esc(it.texto)}</p>`;
    el.hidden = false;
  }
}
function avanceReto() {
  const r = estado.reto; if (!r) return null;
  if (finReto() < fechaActiva() && !estado.config?.modoDemo) return null;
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

/* Hay algo en curso que no conviene interrumpir: una hoja (oración, silencio, menú), la tarjeta, el recorrido,
   un texto a medio escribir o la voz leyendo. */
function appOcupada() {
  const a = $('#audio');
  return !$('#hoja').hidden || !!estado.historia || !!document.querySelector('.tour')
    || /^(TEXTAREA|INPUT|SELECT)$/.test(document.activeElement?.tagName || '')
    || (typeof lector !== 'undefined' && lector.activo) || (a && !a.paused);
}
/* La app puede quedar abierta de un día para otro. Al volver (o cada minuto), si cambió el día y no hay nada
   en curso, se pinta el día nuevo y se suma la visita a la racha. */
function revisarCambioDia() {
  if (estado.config?.modoDemo || document.hidden || !estado.diaApp) return;
  const hoy = hoyISO();
  if (estado.diaApp === hoy || appOcupada()) return;
  estado.diaApp = hoy;
  const nuevo = registrarVisita(); pintarRacha();
  if (estado.tab === 'agenda') revisarAgenda(); else render();
  if (nuevo) celebrarRacha();
}
/* Botón «atrás» del celular: cierra primero lo que esté encima (hoja, tarjeta, recorrido). Mientras haya algo
   abierto hay una sola entrada extra en el historial; sin nada abierto, «atrás» sale de la app como siempre. */
const atras = { guardia: false, ignorar: false };
function capaAbierta() { return !$('#hoja').hidden || !!estado.historia || !!document.querySelector('.tour'); }
function sincronizarAtras() {
  if (atras.ignorar) return;
  const abierta = capaAbierta();
  if (abierta && !atras.guardia) { try { history.pushState({ uc: 1 }, ''); atras.guardia = true; } catch { /* sin historial */ } }
  else if (!abierta && atras.guardia) { atras.guardia = false; atras.ignorar = true; history.back(); }
}
function cerrarCapaSuperior() {
  if (!$('#hoja').hidden) { abrirHoja.cerrar?.(); return; }
  const tour = document.querySelector('.tour'); if (tour) { $('.tour-saltar', tour)?.click(); return; }
  estado.historia?.cerrar();
}
function vigilarAtras() {
  addEventListener('popstate', () => {
    if (atras.ignorar) { atras.ignorar = false; sincronizarAtras(); return; }
    if (!atras.guardia) return;
    atras.guardia = false;
    cerrarCapaSuperior();
    sincronizarAtras();
  });
  // Si la app se recargó con la entrada extra puesta (por ejemplo, al actualizarse), se quita.
  if (history.state?.uc) { atras.ignorar = true; history.back(); }
  const obs = new MutationObserver(sincronizarAtras);
  obs.observe(document.body, { childList: true });
  obs.observe($('#hoja'), { attributes: true, attributeFilter: ['hidden'] });
}

/* Íconos de línea, todos con el mismo trazo. */
const ICONOS = {
  campana: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  pensar: '<path d="M4 12a8 7 0 1 1 3.5 5.8L4 19l1-3.4A6.8 6.8 0 0 1 4 12z"/><path d="M9 11h.01M12 11h.01M15 11h.01"/>',
  estrella: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
  musica: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  reloj: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 3h5"/>',
  voz: '<path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>',
  manos: '<path d="M12 21c-3-2-6-5-6-9l2-6 2 1-1 5M12 21c3-2 6-5 6-9l-2-6-2 1 1 5M12 21V9"/>',
};
const ico = (n, cls = 'ic-l') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONOS[n]}</svg>`;

/* Opciones de vista: contraste alto, colores para daltonismo, modo para mayores, ligero en celulares sencillos. */
function aplicarVista() {
  const de = document.documentElement;
  de.dataset.contraste = guardado.leer('uc_contraste', false) ? 'alto' : '';
  de.dataset.dalton = guardado.leer('uc_dalton', false) ? '1' : '';
  de.dataset.mayores = guardado.leer('uc_mayores', false) ? '1' : '';
  const poca = navigator.deviceMemory && navigator.deviceMemory <= 2;
  de.dataset.ligero = poca ? '1' : '';
}

/* Sonidos suaves, hechos en el celular (sin archivos ni música con derechos). Se apagan en el menú. */
let ctxAudio = null;
const sonidoOn = () => guardado.leer('uc_sonido', true) !== false;
function tono(c, f, t0, vol, dur) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = 'sine'; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.05);
}
function sonar(tipo, veces = 1) {
  if (!sonidoOn()) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctxAudio = ctxAudio || new AC(); const c = ctxAudio; c.resume?.();
    const t = c.currentTime + 0.03;
    if (tipo === 'campana') {
      for (let i = 0; i < veces; i++) [[523, 0.16], [784, 0.07], [1046, 0.05], [1568, 0.02]].forEach(([f, v]) => tono(c, f, t + i * 1.8, v, 3.4));
    } else { tono(c, 659, t, 0.09, 0.6); tono(c, 988, t + 0.12, 0.08, 0.9); if (veces > 1) tono(c, 1319, t + 0.26, 0.07, 1.2); }
  } catch { /* sin sonido */ }
}

/* Sonido de fondo para el silencio, generado en el celular: lluvia suave o un tono tranquilo. */
let ambiente = null;
function ambienteOn(tipo) {
  ambienteOff();
  if (!tipo || tipo === 'ninguno') return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctxAudio = ctxAudio || new AC(); const c = ctxAudio; c.resume?.();
    const salida = c.createGain(); salida.gain.setValueAtTime(0.0001, c.currentTime); salida.gain.exponentialRampToValueAtTime(tipo === 'lluvia' ? 0.35 : 0.05, c.currentTime + 2); salida.connect(c.destination);
    const nodos = [salida];
    if (tipo === 'lluvia') {
      const n = c.sampleRate * 3, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0); let ult = 0;
      for (let i = 0; i < n; i++) { const b = Math.random() * 2 - 1; ult = (ult + 0.02 * b) / 1.02; d[i] = ult * 3.5; }
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1200;
      src.connect(f).connect(salida); src.start(); nodos.push(src);
    } else {
      [[196, 0.6], [294, 0.35], [392, 0.15]].forEach(([fr, v]) => {
        const o = c.createOscillator(), g2 = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
        o.type = 'sine'; o.frequency.value = fr; g2.gain.value = v;
        lfo.frequency.value = 0.07 + fr / 5000; lg.gain.value = v * 0.4; lfo.connect(lg).connect(g2.gain);
        o.connect(g2).connect(salida); o.start(); lfo.start(); nodos.push(o, lfo);
      });
    }
    ambiente = { c, salida, nodos };
  } catch { ambiente = null; }
}
function ambienteOff() {
  if (!ambiente) return;
  const { c, salida, nodos } = ambiente; ambiente = null;
  try { salida.gain.cancelScheduledValues(c.currentTime); salida.gain.setValueAtTime(salida.gain.value || 0.05, c.currentTime); salida.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 1.2); } catch { /* nada */ }
  setTimeout(() => nodos.forEach((x) => { try { x.stop?.(); x.disconnect(); } catch { /* nada */ } }), 1400);
}

/* Corazones que salen desde un botón para celebrar. */
function celebrar(el, mucho = false) {
  sonar('hecho', mucho ? 2 : 1);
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
  <li><span class="n">1</span><div><b>Lee la tarjeta del día</b><span>Una cita de la Biblia y una reflexión corta.</span></div></li>
  <li><span class="n r">2</span><div><b>Responde y actúa</b><span>Tu respuesta solo la ves tú. Luego haz la acción del día.</span></div></li>
  <li><span class="n g">3</span><div><b>Toca «Lo hice»</b><span>Cada «Lo hice» suma un paso del reto.</span></div></li>
</ol>`;

function nombreInicio(r) { return r?.inicioNombre || r?.pasos?.[0]?.celebracion || ''; }
function textoRetoBienvenida() {
  const r = estado.reto; const p = r?.pasos;
  if (!p?.length || finReto() < hoyISO()) return '<p class="chica">Cada día hay una tarjeta nueva en «Hoy». Así se usa:</p>';
  const ini = p[0], fin = p.at(-1);
  return `<p class="chica"><b>Empezamos con un reto de ${p.length} días:</b> del ${esc(fechaLarga(ini.fecha))}${nombreInicio(r) ? ` (${esc(nombreInicio(r))})` : ''} al ${esc(fechaLarga(fin.fecha))}${r.finNombre ? ` (${esc(r.finNombre)})` : ''}. Así se usa:</p>`;
}
function hojaBienvenida() {
  const h = abrirHoja(`<div class="bienvenida">
    <img class="logo-g" src="${temaOscuro() ? 'icons/logo-oscuro.svg' : 'icons/logo.svg'}" alt="unicordis">
    <h2>Te damos la bienvenida</h2>
    <p class="chica">Una app para que tu comunidad${estado.config?.grupo ? `, <b>${esc(estado.config.grupo)}</b>,` : ''} viva cada día con la Palabra y con un solo corazón: todos abren la misma tarjeta y a las ${esc(textoHora(horaComun() ?? 20))} rezan juntos.</p>
    <button class="mas-info" id="bv-mas" type="button">¿Quieres saber más? Lee el sentido de unicordis</button>
    ${textoRetoBienvenida()}
    ${COMO}
    <label for="bv-nombre">¿Cómo quieres que te salude? (opcional)</label>
    <input type="text" id="bv-nombre" maxlength="30" autocomplete="given-name" placeholder="Tu nombre" value="${esc(nombre())}">
    <button class="btn prim ancho" id="bv-ok" type="button">Ver cómo se usa (1 minuto)</button>
    <button class="btn ancho" id="bv-saltar" type="button">Entrar directo</button>
    <p class="chica" style="margin-top:10px">En el menú ☰ de arriba cambias el tamaño de la letra, activas el aviso diario, guardas una copia de tu progreso${estado.config?.reportes ? ' y nos cuentas si algo falla o tienes una idea' : ''}. Lo que escribes se guarda solo en este celular.</p>
  </div>`, () => {
    if (estado.aAcerca) { estado.aAcerca = false; hojaSentido(true); return; }
    guardado.escribir('uc_bienvenida', true);
    guardado.escribir('uc_aviso_reportes', true);
    if (estado.tourPendiente) { estado.tourPendiente = false; iniciarRecorrido(); } else if (estado.tab === 'hoy') render();
  });
  const guardarNombre = () => guardado.escribir('uc_nombre', $('#bv-nombre', h).value.trim());
  $('#bv-ok', h).onclick = () => { guardarNombre(); estado.tourPendiente = true; abrirHoja.cerrar(); };
  $('#bv-saltar', h).onclick = () => { guardarNombre(); abrirHoja.cerrar(); };
  $('#bv-mas', h).onclick = () => { guardarNombre(); estado.aAcerca = true; abrirHoja.cerrar(); };
}

/* El sentido de unicordis. Desde la bienvenida, al cerrar se vuelve a ella. */
// Autoría: rótulo, nombre, títulos en letra más pequeña y ©. Va solo en «Acerca de».
const AUTORIA = `<div class="autoria"><span class="au-pre">Idea, desarrollo y contenidos</span><b class="au-nom">Luis Manuel Niño Trujillo</b><span class="au-tit"><span class="nw">Magíster en Teología de la Biblia</span> <span class="nw">y Doctor en Filosofía</span></span><span class="au-c">© 2026</span></div>`;

function hojaSentido(desdeBienvenida) {
  const h = abrirHoja(`<h2>Un solo corazón</h2>
    <p>unicordis es una app para comunidades católicas. Su sentido está en su nombre: <b>un solo corazón</b>. Los Hechos de los Apóstoles cuentan que los primeros creyentes tenían un solo corazón y una sola alma (Hch 4,32). Eso buscamos: estar en sintonía con Dios y entre nosotros, aunque cada uno esté en su casa, en el trabajo o en sus actividades de cada día.</p>
    <p>Por eso en la app todo es común:</p>
    <ul class="sentido">
      <li><b>La misma tarjeta para todos:</b> cada día abrimos la misma cita de la Biblia, con una reflexión corta, una pregunta y una acción.</li>
      <li><b>La misma hora:</b> a las ${esc(textoHora(horaComun() ?? 20))} rezamos juntos por la intención del Papa del mes.</li>
      <li><b>Sin nombres:</b> un contador muestra cuántos de la comunidad ya hicieron el paso de hoy.</li>
      <li><b>Un reto con fecha:</b> caminamos juntos un tiempo de la Iglesia, paso a paso.</li>
    </ul>
    <p class="chica">Lo que escribes es tuyo: tus respuestas se guardan solo en este celular y nadie más las ve.</p>
    ${desdeBienvenida ? '<button class="btn prim ancho" id="sn-volver" type="button">Volver a la bienvenida</button>' : ''}`,
  () => { if (desdeBienvenida) hojaBienvenida(); else if (estado.tab === 'hoy') render(); });
  $('#sn-volver', h)?.addEventListener('click', () => abrirHoja.cerrar());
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
  setTimeout(() => { celebrar($('#racha'), n >= 7); toast(`¡${n} días seguidos! Tu racha crece.`); }, 700);
}
/* ---------- recorrido guiado sobre la app real ---------- */
const PASOS_TOUR = [
  { sel: '.tabs', t: 'Las secciones', x: 'Abajo te mueves entre Hoy, Reto, Agenda y Archivo.', antes: 'hoy' },
  { sel: '.portada', t: 'La tarjeta del día', x: 'Cada día se abre una tarjeta nueva. Toca el botón dorado y la recorres en cinco pantallas, como un estado.' },
  { sel: '.hz-barras', t: 'Avanza con toques', x: 'Toca a la derecha para seguir y a la izquierda para volver. Las barras de arriba te dicen cuánto falta.', antes: 'h0' },
  { sel: '#hz-voz, #hz-play', t: '¿Prefieres escuchar?', x: 'Junto a la Palabra de hoy tienes este botón para oír la tarjeta en voz alta.', antes: 'h1' },
  { sel: '#hz-diario', t: 'Tu respuesta', x: 'Escribe lo que piensas sobre la pregunta del día. Solo tú la ves: queda guardada en tu celular.', antes: 'h3' },
  { sel: '#hz-hecho', t: 'Lo hice', x: 'Cuando cumplas la acción del día, toca este botón. Así sumas un paso del reto.', antes: 'h4' },
  { sel: '#hz-lect', t: 'Lecturas de la misa', x: 'Este botón abre las lecturas completas del día.', antes: 'h4' },
  { sel: '#ver-pagina', t: 'Toda la tarjeta en una página', x: 'Si prefieres leer de corrido, ábrela aquí. También puedes compartirla como imagen o guardarla.' },
  { sel: '#comunidad', t: 'En comunidad', x: 'Aquí está la vela de la comunidad: cada «Lo hice» de hoy enciende una. También ves la intención del Papa para este mes y la hora en que rezamos todos juntos.' },
  { sel: '#silencio', t: 'Un rato de silencio', x: 'Un temporizador para orar unos minutos sin distracciones.' },
  { sel: '#racha', t: 'Tu racha', x: 'Cuenta los días seguidos que entras. Al llegar a 3, 7 y 14 días hay sorpresa.' },
  { sel: '.mi-camino', t: 'Tu camino de Navidad', x: 'Una parada por cada día del reto. Las doradas ya las hiciste; toca cualquiera para abrir su tarjeta.', antes: 'reto' },
  { sel: '#mas', t: 'Menú', x: 'Tiene dos partes. En «Ajustes» cambias la letra, los colores, los sonidos y la hora del aviso diario. En «Ayuda» instalas la app, guardas tu progreso e invitas a otros con el código QR.' },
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
    $('h3', globo).textContent = paso.t; $('p', globo).textContent = (paso.sel === '.tabs' && estado.hayAgenda === false ? 'Abajo te mueves entre Hoy, Reto y Archivo.' : paso.x) + (paso.sel === '#mas' && estado.config?.reportes ? ' En «Ayuda» también puedes avisarnos de un error o darnos una sugerencia.' : '');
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
    <p class="chica" style="margin:10px 0 4px">Sonido de fondo</p>
    <div class="seg" id="si-fondo">${[['ninguno', 'Silencio'], ['lluvia', 'Lluvia suave'], ['tono', 'Tono suave']].map(([k, t]) => `<button type="button" data-f="${k}" class="${guardado.leer('uc_ambiente', 'ninguno') === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div class="si-reloj"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" class="si-fondo"/><circle cx="60" cy="60" r="52" class="si-av" id="si-av"/></svg><div class="si-t" id="si-t">3:00</div></div>
    <button class="btn prim ancho" type="button" id="si-go">Empezar</button>
  </div>`, () => { clearInterval(reloj); ambienteOff(); try { candado?.release(); } catch { /* nada */ } });
  h.querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => {
    guardado.escribir('uc_ambiente', b.dataset.f); h.querySelectorAll('[data-f]').forEach((x) => x.classList.toggle('on', x === b));
    if (reloj) ambienteOn(b.dataset.f);
  }; });
  let mins = 3; const C = 2 * Math.PI * 52;
  const av = $('#si-av', h); av.style.strokeDasharray = C; av.style.strokeDashoffset = 0;
  const pinta = (ms) => { const sgs = Math.max(0, Math.ceil(ms / 1000)); $('#si-t', h).textContent = `${Math.floor(sgs / 60)}:${String(sgs % 60).padStart(2, '0')}`; av.style.strokeDashoffset = total ? C * (1 - ms / total) : 0; };
  h.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => { if (reloj) return; mins = Number(b.dataset.m); h.querySelectorAll('[data-m]').forEach((x) => x.classList.toggle('on', x === b)); pinta(mins * 60000); }; });
  $('#si-go', h).onclick = async (e) => {
    const btn = e.currentTarget;
    if (reloj) { clearInterval(reloj); reloj = null; ambienteOff(); btn.textContent = 'Empezar'; total = 0; pinta(mins * 60000); return; }
    total = mins * 60000; fin = Date.now() + total; btn.textContent = 'Terminar antes'; sonar('campana'); ambienteOn(guardado.leer('uc_ambiente', 'ninguno'));
    try { candado = await navigator.wakeLock?.request('screen'); } catch { /* no disponible */ }
    reloj = setInterval(() => {
      const ms = fin - Date.now(); pinta(ms);
      if (ms <= 0) {
        clearInterval(reloj); reloj = null; ambienteOff(); btn.textContent = 'Otra vez'; total = 0;
        if (navigator.vibrate) { try { navigator.vibrate([200, 120, 200]); } catch { /* nada */ } }
        $('#si-t', h).textContent = '♥'; sonar('campana', 3);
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
  return { app: 'unicordis', formato: 1, grupo: estado.config?.grupo || '', dispositivo: idDispositivo(), creado: new Date().toISOString(), datos };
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
    <p class="chica" style="margin-top:12px">Cuando unicordis tenga cuentas, esta misma copia servirá para pasar tu progreso a tu cuenta.</p>`, () => { if (estado.tab !== 'agenda') render(); });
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
  const ini = inicioRecordatorio();
  const a = compacto(inicioDia(ini, hora)), b = compacto(new Date(inicioDia(ini, hora).getTime() + 10 * 60000));
  const p = new URLSearchParams({
    action: 'TEMPLATE', text: 'unicordis: la tarjeta del día', dates: `${a}/${b}`, ctz: TZ,
    details: 'Abre unicordis y lee la tarjeta de hoy: ' + urlApp(),
    recur: 'RRULE:FREQ=DAILY',
  });
  return 'https://calendar.google.com/calendar/render?' + p.toString();
}
function descargarIcs(hora) {
  const ini = inicioRecordatorio();
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//unicordis//ES', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    'UID:unicordis-' + Date.now() + '@unicordis', 'DTSTAMP:' + compacto(new Date()),
    'DTSTART:' + compacto(inicioDia(ini, hora)), 'DURATION:PT10M',
    'RRULE:FREQ=DAILY',
    'SUMMARY:unicordis: la tarjeta del día', 'DESCRIPTION:Abre unicordis y lee la tarjeta de hoy.', 'URL:' + urlApp(),
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:unicordis', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([L.join('\r\n') + '\r\n'], { type: 'text/calendar' }));
  a.download = 'unicordis-recordatorio.ics'; a.click();
  toast('Abre el archivo descargado para agregarlo a tu calendario');
}
const textoHora = (h) => (h <= 12 ? h + ':00 ' + (h < 12 ? 'a. m.' : 'm.') : (h - 12) + ':00 p. m.');
function selectorHora(id, hora) {
  return `<select id="${id}" aria-label="Hora del recordatorio">${HORAS.map((h) => `<option value="${h}" ${h === hora ? 'selected' : ''}>A las ${textoHora(h)}${h === horaComun() ? ' (comunidad)' : ''}</option>`).join('')}</select>`;
}
function bloqueRecordatorio() {
  const hora = guardado.leer('uc_hora', horaComun() ?? 20);
  const conAviso = avisosDisponibles();
  return `<h3>Recordatorio diario</h3>
    ${horaComun() != null ? `<p class="chica">La comunidad reza junta a las <b>${esc(textoHora(horaComun()))}</b>, y te sugerimos esa hora.</p>` : ''}
    <p class="chica">${conAviso ? 'Elige la hora y toca «Avisarme en el celular». El navegador te preguntará si permites notificaciones: toca «Permitir». Desde ahí te llega un aviso cada día a esa hora.' : 'Pon un aviso en tu calendario para leer la tarjeta cada día.'}</p>
    ${selectorHora('rc-hora', hora)}
    ${conAviso ? '<div id="rc-aviso" class="rc-aviso"></div><p class="chica" style="margin-top:12px">O ponlo en tu calendario:</p>' : ''}
    <div class="fila" style="margin-top:10px">
      <a class="btn ${conAviso ? '' : 'prim'}" id="rc-google" href="${esc(enlaceGoogle(hora))}" target="_blank" rel="noopener" style="text-align:center;text-decoration:none">Google Calendar</a>
      <button class="btn" id="rc-ics" type="button">Otro calendario</button>
    </div>`;
}
function conectarRecordatorio(h) {
  const sel = $('#rc-hora', h); if (!sel) return;
  sel.onchange = async () => {
    const v = Number(sel.value);
    if (avisoActivo()) {
      // La hora nueva se guarda solo si Firebase confirma el cambio; si no, el selector vuelve a la hora real del aviso.
      const antes = guardado.leer('uc_aviso_hora', guardado.leer('uc_hora', 20));
      let ok = false;
      try { ok = await (await avisos()).cambiarHora(v); } catch { ok = false; }
      if (ok) { guardado.escribir('uc_hora', v); toast(`Listo: te aviso ${cuandoAviso(v)} a las ${textoHora(v)}`); }
      else { sel.value = String(antes); toast('No se pudo cambiar la hora. Revisa tu conexión e inténtalo de nuevo.'); }
      $('#rc-google', h).href = enlaceGoogle(Number(sel.value));
      pintarAviso(h);
      return;
    }
    guardado.escribir('uc_hora', v); $('#rc-google', h).href = enlaceGoogle(v);
  };
  $('#rc-ics', h).onclick = () => descargarIcs(Number(sel.value));
  pintarAviso(h);
}

/* ---------- Aviso diario en el celular (solo si config.json trae "avisos") ---------- */
const avisosDisponibles = () => !!estado.config?.avisos?.vapidKey;
const pushPosible = () => typeof Notification !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window;
const avisoActivo = () => !!guardado.leer('uc_aviso_token', '');
let promesaAvisos = null;
function avisos() {
  if (!promesaAvisos) promesaAvisos = (async () => {
    const m = window.__ucAvisosMod || await import('./avisos.js');
    const k = window.__ucKitAvisos || await m.cargarKit();
    return m.crearAvisos(estado.config.avisos, k, {
      registro: () => navigator.serviceWorker.ready,
      guardar: (a, b) => guardado.escribir(a, b), leer: (a, b) => guardado.leer(a, b),
      ultimoAviso, hayTarjeta: (f) => !!estado.indice?.some((x) => x.fecha === f), enLinea: () => navigator.onLine !== false,
    });
  })().catch((e) => { promesaAvisos = null; throw e; });
  return promesaAvisos;
}
/* Cuándo llegó el último aviso: lo anota el service worker al recibirlo. null si no ha llegado ninguno. */
async function ultimoAviso() {
  try { const r = await (await caches.open('uc-estado')).match('./estado/ultimo-aviso.json'); return r ? await r.json() : null; } catch { return null; }
}
const fechaHoraBogota = (ms) => new Intl.DateTimeFormat('es-CO', { timeZone: TZ, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(ms);
// Minutos de retraso del último aviso, si llegó más de 10 minutos después de enviado.
const retrasoAviso = (u) => (u?.enviado && u.recibido - u.enviado > 10 * 60e3 ? Math.round((u.recibido - u.enviado) / 60e3) : 0);
function estadoAviso() {
  if (!avisosDisponibles()) return 'apagado';
  if (esIOS && !instalada()) return 'instalar';
  if (!pushPosible()) return 'no-soportado';
  if (avisoActivo()) return 'activo';
  if (Notification.permission === 'denied') return 'bloqueado';
  if (guardado.leer('uc_aviso_silenciado', null) != null) return 'silenciado';
  return 'listo';
}
function pintarAviso(h) {
  const c = $('#rc-aviso', h); if (!c) return;
  const e = estadoAviso();
  const hora = e === 'activo' ? guardado.leer('uc_aviso_hora', guardado.leer('uc_hora', 20)) : guardado.leer('uc_hora', 20);
  // En Android sin instalar, lo más fácil suele ser instalar la app: ahí sí aparece el permiso.
  const inst = esAndroid && !instalada() ? '<p class="chica aviso-inst"><b>Lo más fácil: instala unicordis y actívalo desde ahí. Suele solucionarlo.</b></p><button class="btn prim ancho" id="rc-instalar" type="button">Instalar la app</button><p class="chica" style="margin-top:12px">Si prefieres no instalarla:</p>' : '';
  c.innerHTML = {
    instalar: '<p class="chica"><b>Aviso en el iPhone:</b> primero instala la app (en Safari toca Compartir, luego «Agregar a pantalla de inicio») y ábrela desde el ícono. Ahí podrás activar el aviso.</p>',
    'no-soportado': '<p class="chica">Este navegador no permite avisos. Usa el calendario.</p>',
    bloqueado: esIOS
      ? '<p class="chica"><b>El iPhone está bloqueando los avisos.</b> Ve a Ajustes &gt; Notificaciones &gt; unicordis y activa «Permitir notificaciones». Luego vuelve aquí.</p><button class="btn ancho" id="rc-on" type="button">Intentar de nuevo</button>'
      : `${inst}<p class="chica"><b>El celular está bloqueando los avisos de unicordis.</b> Así se desbloquean en Android:</p>
        <ol class="chica pasos-aviso">
          <li>Ajustes &gt; Aplicaciones &gt; Chrome &gt; Notificaciones: deben estar activadas, y si en la lista aparece luimanitru.github.io, actívalo.</li>
          <li>En Chrome: ⋮ &gt; Configuración &gt; Configuración de sitios &gt; Notificaciones. Si luimanitru.github.io está en «Bloqueado», ponlo en «Permitir».</li>
          <li>Cierra unicordis, ábrela otra vez y toca «Intentar de nuevo».</li>
        </ol><p class="chica">Si no funciona, prueba con otro navegador (por ejemplo Edge): abre unicordis allí y activa el aviso.</p><button class="btn ancho" id="rc-on" type="button">Intentar de nuevo</button>`,
    silenciado: `${inst}<p class="chica"><b>Chrome no mostró la pregunta del aviso.</b> Puedes intentar permitirlo así:</p>
        <ol class="chica pasos-aviso">
          <li>Toca el ícono a la izquierda de la dirección, arriba. Si en ese panel aparece «Notificaciones», actívalas.</li>
          <li>Si no aparece: en Chrome, ⋮ &gt; Configuración &gt; Configuración de sitios &gt; Notificaciones. Si ves luimanitru.github.io, ponlo en «Permitir».</li>
          <li>Vuelve a unicordis: el aviso se termina de activar solo.</li>
        </ol>
        <p class="chica">Si no funciona, prueba con otro navegador (por ejemplo Edge): abre unicordis allí y activa el aviso.</p>
        <p class="chica">También puedes usar el recordatorio de calendario de abajo.</p>
        <button class="btn ancho" id="rc-on" type="button">Intentar de nuevo</button>`,
    activo: `<p class="aviso-ok">✓ Te aviso cada día a las ${esc(textoHora(hora))}</p><div id="rc-tarde"></div><button class="btn ancho" id="rc-off" type="button">Dejar de recibir el aviso</button>`,
    listo: '<button class="btn prim ancho" id="rc-on" type="button">Avisarme en el celular</button>',
  }[e] || '';
  // Solo si el último aviso llegó tarde: la explicación del ahorro de batería, sin asustar a quien no le pasa.
  if (e === 'activo') ultimoAviso().then((u) => { const m = retrasoAviso(u), t = $('#rc-tarde', c); if (m && t) t.innerHTML = `<p class="chica aviso-tarde">Tu último aviso llegó ${m} minutos tarde. Algunos celulares (como Honor, Huawei o Xiaomi) frenan el navegador para ahorrar batería y entregan el aviso cuando lo abres. Para que llegue a tiempo, busca «batería» en los Ajustes del celular y deja a ${esc(navegadorCorto())} sin restricciones en segundo plano.</p>`; });
  if (avisosDisponibles()) {
    c.insertAdjacentHTML('beforeend', '<details class="diag"><summary>Diagnóstico del aviso</summary><pre id="rc-diag">…</pre><p class="chica">Si el aviso no funciona, toma una captura de esto y mándasela a Luis.</p></details>');
    diagnosticoAviso().then((t) => { const d = $('#rc-diag', c); if (d) d.textContent = t; });
  }
  $('#rc-on', c)?.addEventListener('click', () => activarAviso(Number($('#rc-hora', h)?.value || hora), () => pintarAviso(h)));
  $('#rc-instalar', c)?.addEventListener('click', hojaInstalar);
  $('#rc-off', c)?.addEventListener('click', async (ev) => {
    ev.currentTarget.disabled = true;
    try { await (await avisos()).desactivar(); toast('Listo: ya no te llegará el aviso'); contar('avisos-desactivados'); } catch { toast('No se pudo desactivar. Revisa tu conexión.'); }
    pintarAviso(h);
  });
}
// Si la persona quería el aviso y luego lo permite desde los controles del sitio de Chrome, se termina de activar solo.
async function completarAvisoPendiente() {
  const hora = guardado.leer('uc_aviso_pendiente', null);
  if (hora == null || avisoActivo() || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    const r = await (await avisos()).activar(hora);
    if (r.ok) { guardado.escribir('uc_aviso_pendiente', null); guardado.escribir('uc_aviso_silenciado', null); toast(`Listo: te aviso cada día a las ${textoHora(hora)}`); contar('avisos-activados'); const h = $('#hoja:not([hidden])'); if (h) pintarAviso(h); }
  } catch { /* se intenta de nuevo la próxima vez */ }
}
function vigilarPermisoAviso() {
  if (!avisosDisponibles() || !pushPosible()) return;
  completarAvisoPendiente();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) completarAvisoPendiente(); });
  try { navigator.permissions?.query({ name: 'notifications' }).then((st) => { st.onchange = () => { if (st.state === 'granted') completarAvisoPendiente(); }; }).catch(() => {}); } catch { /* sin API */ }
}
function navegadorCorto() {
  const ua = navigator.userAgent;
  return /EdgA\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox\//.test(ua) ? 'Firefox' : /OPR\//.test(ua) ? 'Opera' : 'Chrome';
}
async function diagnosticoAviso() {
  const ua = navigator.userAgent;
  const nav = (ua.match(/(SamsungBrowser|EdgA|OPR|Firefox|CriOS|Chrome|Version)\/[\d.]+/) || ['?'])[0].replace('Version', 'Safari');
  let permisoApi = '?';
  try { permisoApi = (await navigator.permissions.query({ name: 'notifications' })).state; } catch { permisoApi = 'sin dato'; }
  let sw = 'no';
  try { sw = navigator.serviceWorker?.controller ? 'activo' : ((await navigator.serviceWorker?.getRegistration?.()) ? 'registrado' : 'no'); } catch { sw = 'error'; }
  const sis = (ua.match(/Android [\d.]+|iPhone OS [\d_]+|Windows NT [\d.]+|Mac OS X [\d_]+/) || ['?'])[0];
  const u = await ultimoAviso();
  return [
    'Permiso: ' + (typeof Notification === 'undefined' ? 'no existe' : Notification.permission) + ' (' + permisoApi + ')',
    'Abierta como: ' + (instalada() ? 'app instalada' : 'pestaña del navegador'),
    'Navegador: ' + nav + ' · ' + sis,
    'Avisos push: ' + ('PushManager' in window ? 'sí' : 'no') + ' · Service worker: ' + sw,
    'Pregunta callada por Chrome: ' + (guardado.leer('uc_aviso_silenciado', null) != null ? 'sí (' + guardado.leer('uc_aviso_silenciado', 0) + ' ms)' : 'no'),
    'Aviso activo: ' + (avisoActivo() ? 'sí, ' + textoHora(guardado.leer('uc_aviso_hora', 20)) + ' · inscripción …' + String(guardado.leer('uc_aviso_token', '')).slice(-6) : 'no'),
    'Último aviso recibido: ' + (u ? fechaHoraBogota(u.recibido) + (u.enviado ? ' (salió ' + fechaHoraBogota(u.enviado) + ')' : '') : 'ninguno en este celular'),
    'Versión de la app: ' + APP_VERSION,
  ].join('\n');
}
async function activarAviso(hora, despues) {
  try {
    guardado.escribir('uc_hora', hora);
    guardado.escribir('uc_aviso_pendiente', hora);
    // El permiso se pide primero, todavía dentro del toque (Safari lo exige), y luego se carga Firebase.
    if (Notification.permission !== 'granted') toast('Chrome te va a preguntar arriba: toca «Permitir»');
    const t0 = Date.now();
    const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    // Chrome niega sin preguntar (y el permiso sigue en «preguntar») cuando antes se cerró o ignoró la pregunta varias veces.
    if (p !== 'granted' && Notification.permission === 'default') { guardado.escribir('uc_aviso_silenciado', Date.now() - t0); }
    if (p !== 'granted') { toast(p === 'denied' ? 'El navegador no dejó activar el aviso. Mira los pasos en el menú ☰.' : 'No se activó el aviso.'); despues?.(); return; }
    guardado.escribir('uc_aviso_silenciado', null); guardado.escribir('uc_aviso_pendiente', null);
    const r = await (await avisos()).activar(hora);
    if (r.ok) { toast(`Listo: te aviso ${cuandoAviso(hora)} a las ${textoHora(hora)}`); contar('avisos-activados'); }
    else if (r.motivo === 'bloqueado') toast('Bloqueaste los avisos. Puedes permitirlos en los ajustes del navegador.');
    else toast('No se activó el aviso.');
  } catch { toast('No se pudo activar el aviso. Revisa tu conexión e inténtalo de nuevo.'); }
  despues?.();
}
/* Tarjeta «Que no se te pase la tarjeta de hoy» en «Hoy». Nunca pide permiso sola: solo al tocar el botón.
   «Ahora no» la esconde 3 días. Devuelve el modo o null si no se muestra. */
function modoTarjetaAviso() {
  if (!avisosDisponibles() || enOtraApp) return null;
  const e = estadoAviso();
  if (e === 'activo') return 'activo';
  const luego = guardado.leer('uc_av_luego', '');
  if (luego && diasEntre(luego, hoyISO()) < 3) return null;
  if (e === 'listo') return 'activar';
  if (e === 'instalar') return 'instalar';
  if ((e === 'bloqueado' || e === 'silenciado') && esAndroid && !instalada()) return 'instalar';
  if (e === 'bloqueado' || e === 'silenciado') return 'permitir';
  if (e === 'no-soportado') return 'calendario';
  return null;
}
const avisoDescartadoHoy = () => guardado.leer('uc_av_luego', '') === hoyISO();
function tarjetaAviso(fecha) {
  if (fecha !== hoyISO()) return '';
  const m = modoTarjetaAviso(); if (!m) return '';
  if (m === 'activo') return `<div class="av-tarjeta activa" id="av-tarjeta">${ico('campana')}<span>✓ Te aviso a las ${esc(textoHora(guardado.leer('uc_aviso_hora', 20)))}</span><button type="button" class="av-link" id="av-cambiar">Cambiar</button></div>`;
  const texto = {
    activar: 'Te llega un aviso al celular cada día, a la hora que elijas.',
    instalar: esIOS ? 'En iPhone el aviso funciona con la app instalada. Te mostramos cómo.' : 'En este celular el aviso funciona mejor con la app instalada. Te mostramos cómo.',
    permitir: 'El celular está bloqueando los avisos de unicordis. Te mostramos cómo permitirlos.',
    calendario: 'Este navegador no envía avisos, pero puedes ponerlo en tu calendario.',
  }[m];
  const boton = { activar: 'Activar aviso', instalar: 'Instalar y activar', permitir: 'Ver cómo permitirlo', calendario: 'Ponerlo en el calendario' }[m];
  return `<div class="av-tarjeta" id="av-tarjeta" role="region" aria-label="Aviso diario">
    <div class="av-cab">${ico('campana')}<b>Que no se te pase la tarjeta de hoy</b></div>
    <p>${texto}</p>
    ${m === 'activar' ? selectorHora('av-hora', guardado.leer('uc_hora', horaComun() ?? 20)) : ''}
    <div class="fila"><button type="button" class="btn av-btn" id="av-si">${boton}</button><button type="button" class="btn" id="av-no">Ahora no</button></div></div>`;
}
function conectarTarjetaAviso(v, fecha) {
  const t = $('#av-tarjeta', v); if (!t) return;
  const volver = () => { if (estado.tab === 'hoy' && v.isConnected) renderHoy(v, fecha); };
  $('#av-cambiar', t)?.addEventListener('click', hojaRecordatorio);
  $('#av-no', t)?.addEventListener('click', () => { guardado.escribir('uc_av_luego', hoyISO()); contar('aviso-tarjeta-luego'); t.remove(); });
  $('#av-si', t)?.addEventListener('click', () => {
    const m = modoTarjetaAviso(); contar('aviso-tarjeta-' + m);
    if (m === 'activar') activarAviso(Number($('#av-hora', t)?.value || 20), volver);
    else if (m === 'instalar') hojaInstalar();
    else hojaRecordatorio();
  });
}
// Se ofrece una sola vez, después del primer «Lo hice», nunca al abrir la app. No sale si ya está la tarjeta de «Hoy».
function ofrecerAviso() {
  if (estadoAviso() !== 'listo' || guardado.leer('uc_aviso_ofrecido', false) || $('#hoja:not([hidden])') || $('#av-tarjeta') || avisoDescartadoHoy()) return;
  guardado.escribir('uc_aviso_ofrecido', true);
  const h = abrirHoja(`<h2>¿Te aviso cada día?</h2>
    <p>Te llega un aviso al celular con la tarjeta del día, a la hora que elijas. Puedes quitarlo cuando quieras en el menú ☰.</p>
    ${selectorHora('of-hora', guardado.leer('uc_hora', 20))}
    <button class="btn prim ancho" id="of-si" type="button">Sí, avísame</button>
    <button class="btn ancho" id="of-no" type="button">Ahora no</button>`);
  $('#of-si', h).onclick = () => { const v = Number($('#of-hora', h).value); abrirHoja.cerrar(); activarAviso(v); };
  $('#of-no', h).onclick = () => abrirHoja.cerrar();
}
function hojaRecordatorio() { const h = abrirHoja(bloqueRecordatorio().replace('<h3>', '<h2>').replace('</h3>', '</h2>')); conectarRecordatorio(h); }

async function compartirApp() {
  contar('invitar');
  const url = urlApp();
  const texto = `Te invito a unicordis. ${estado.config?.grupo ? 'En ' + estado.config.grupo : 'En la comunidad'} la usamos para vivir cada día en sintonía, con un solo corazón: ${url}`;
  if (navigator.share) { try { await navigator.share({ text: texto }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(texto); toast('Enlace copiado. Pégalo en el chat de la comunidad.'); } catch { toast(url); }
}

function hojaMas() {
  const tema = guardado.leer('uc_tema', 'auto');
  const zoom = guardado.leer('uc_letra', 1);
  const fuente = estado.config?.biblia || 'Biblia de Jerusalén';
  const h = abrirHoja(`<h2>Menú</h2>
    <div class="mn-tabs-caja"><div class="seg mn-tabs" role="tablist"><button type="button" role="tab" data-mt="aj" class="on">Ajustes</button><button type="button" role="tab" data-mt="ay">Ayuda</button></div></div>
    <div id="mn-aj">
    <h3>Tu nombre</h3>
    <input type="text" id="mn-nombre" maxlength="30" placeholder="Para saludarte en la tarjeta del día" value="${esc(nombre())}">
    <h3>Tamaño de la letra</h3>
    <div class="seg" id="mn-letra">${LETRAS.map(([t, z]) => `<button type="button" data-z="${z}" class="${z === zoom ? 'on' : ''}">${t}</button>`).join('')}</div>
    <h3>Apariencia</h3>
    <div class="seg" id="mn-tema">${[['auto', 'Automática'], ['claro', 'Clara'], ['oscuro', 'Oscura']].map(([k, t]) => `<button type="button" data-t="${k}" class="${k === tema ? 'on' : ''}">${t}</button>`).join('')}</div>
    <h3>Más fácil de ver</h3>
    ${[['uc_mayores', 'Modo para mayores', 'Letra y botones más grandes.'], ['uc_contraste', 'Alto contraste', 'Textos más oscuros y bordes más marcados.'], ['uc_dalton', 'Colores para daltonismo', 'Cambia el rojo por azul, para distinguirlo mejor.']].map(([k, t, s]) => `<label class="opcion"><span><b>${t}</b><small>${s}</small></span><input type="checkbox" data-op="${k}" ${guardado.leer(k, false) ? 'checked' : ''}></label>`).join('')}
    <h3>Ángelus a las 12 m.</h3>
    <p class="chica" style="margin-top:0">Al mediodía aparece en «Hoy» la invitación a rezar el Ángelus.</p>
    <div class="seg" id="mn-angelus">${[[true, 'Sí'], [false, 'No']].map(([k, t]) => `<button type="button" data-ag="${k}" class="${angelusOn() === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <h3>Sonidos suaves</h3>
    <p class="chica" style="margin-top:0">Una campana al empezar y terminar el silencio y al tocar «Lo hice».</p>
    <div class="seg" id="mn-sonido">${[[true, 'Sí'], [false, 'No']].map(([k, t]) => `<button type="button" data-s="${k}" class="${sonidoOn() === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    ${bloqueRecordatorio()}
    </div><div id="mn-ay" hidden>
    ${estado.config?.reportes ? `<h3>¿Algo falla o tienes una idea?</h3>
    <p class="chica">Cuéntanos con confianza: así la app mejora para todos. No hace falta tu nombre.</p>
    <div class="fila"><button class="btn" id="mn-error" type="button">Reportar un error</button><button class="btn" id="mn-idea" type="button">Dar una sugerencia</button></div>` : ''}
    <h3>Ayuda</h3>
    ${puedeInstalar() ? '<button class="btn prim ancho" id="mn-instalar" type="button" style="margin:0 0 8px">Instalar la app en este celular</button>' : ''}
    <button class="btn ancho" id="mn-como" type="button" style="margin-top:0">Repetir el recorrido guiado</button>
    <p class="chica" style="margin-top:10px">Dentro de la tarjeta, toca a la derecha para avanzar y a la izquierda para volver. En la portada, desliza hacia los lados para cambiar de día. En el reto, toca una parada del camino para abrir su tarjeta.</p>
    <h3>Tu progreso</h3>
    <p class="chica">Guarda una copia de tu avance para no perderlo si cambias de celular.</p>
    <button class="btn ancho" id="mn-progreso" type="button" style="margin-top:0">Guardar o recuperar mi progreso</button>
    <h3>Invita a alguien de la comunidad</h3>
    <img class="qr" src="icons/qr.svg" alt="Código QR con el enlace de unicordis">
    <p class="chica" style="text-align:center">Que lo escaneen con la cámara del celular.</p>
    <button class="btn ancho" id="mn-compartir" type="button">Compartir el enlace</button>
    <h3>Acerca de unicordis</h3>
    <button class="mas-info" id="mn-sentido" type="button" style="margin:0 0 4px">Leer el sentido de unicordis</button>
    <p class="chica">unicordis es una app para comunidades católicas. Su sentido está en su nombre: ayudarnos a tener un solo corazón (Hch 4,32). Cada día todos abrimos la misma tarjeta con la Palabra, una pregunta y una acción; a la misma hora rezamos juntos por la intención del Papa, y un contador sin nombres muestra cuántos de la comunidad hicieron el paso del día. Cada comunidad puede tener su propio reto, su agenda y sus tarjetas.</p>
    ${AUTORIA}
    <p class="chica">Las citas bíblicas de las tarjetas son de la ${esc(fuente)}. El botón de lecturas abre las lecturas del día en la página en español de la Conferencia de Obispos Católicos de Estados Unidos, que siguen el mismo calendario que Colombia en estas fechas.</p>
    <p class="chica">Tus respuestas, tu racha y lo que marcas se guardan solo en este celular. Nadie más los ve. La app le pide al navegador que no los borre por su cuenta<span id="mn-persist"></span>, pero se pierden si borras los datos del navegador o cambias de celular. Para no perderlos, guarda una copia de tu progreso y recupérala cuando la necesites. Cuando tocas «Lo hice» o el «Amén» de la oración de la comunidad, solo se suma 1 a un contador en Firebase (de Google), sin tu nombre ni nada que te identifique.</p>
    <button class="btn ancho" id="mn-progreso2" type="button">Guardar o recuperar mi progreso</button>
    ${avisosDisponibles() ? '<p class="chica">Si activas el aviso diario, en Firebase (de Google) se guardan solo el identificador de avisos de este celular y la hora que elegiste, para poder enviarte el aviso. Si lo desactivas, se borran.</p>' : ''}
    ${estado.config?.reportes ? '<p class="chica">Si reportas un error o das una idea, el formulario lleva también la fecha, la versión de la app, el tamaño de la pantalla y el tipo de celular y de navegador, para encontrar el error más rápido. No lleva tu nombre, a menos que lo escribas.</p>' : ''}
    ${estado.config?.contador ? '<p class="chica">Para saber cuánto se usa la app, se cuentan de forma anónima las visitas y las tarjetas abiertas, sin cookies ni datos personales.</p>' : ''}
    ${estado.config?.grupo ? `<p class="chica">Tu comunidad en unicordis: <b>${esc(estado.config.grupo)}</b></p>` : ''}</div>`, () => { if (estado.sinRender) { estado.sinRender = false; return; } if (estado.tab === 'hoy') render(); });
  $('#mn-nombre', h).oninput = (e) => guardado.escribir('uc_nombre', e.target.value.trim());
  h.querySelectorAll('[data-mt]').forEach((b) => { b.onclick = () => {
    h.querySelectorAll('[data-mt]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
    $('#mn-aj', h).hidden = b.dataset.mt !== 'aj'; $('#mn-ay', h).hidden = b.dataset.mt !== 'ay'; h.scrollTop = 0;
  }; });
  h.querySelectorAll('[data-op]').forEach((cb) => { cb.onchange = () => {
    guardado.escribir(cb.dataset.op, cb.checked);
    if (cb.dataset.op === 'uc_mayores') {
      const z = cb.checked ? 1.3 : 1; guardado.escribir('uc_letra', z); document.documentElement.style.setProperty('--zoom', z);
      h.querySelectorAll('[data-z]').forEach((x) => x.classList.toggle('on', Number(x.dataset.z) === z));
    }
    aplicarVista();
  }; });
  h.querySelectorAll('[data-ag]').forEach((b) => { b.onclick = () => {
    guardado.escribir('uc_angelus', b.dataset.ag === 'true');
    h.querySelectorAll('[data-ag]').forEach((x) => x.classList.toggle('on', x === b));
  }; });
  h.querySelectorAll('[data-s]').forEach((b) => { b.onclick = () => {
    guardado.escribir('uc_sonido', b.dataset.s === 'true');
    h.querySelectorAll('[data-s]').forEach((x) => x.classList.toggle('on', x === b));
    if (b.dataset.s === 'true') sonar('campana');
  }; });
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
  $('#mn-sentido', h).onclick = () => { estado.sinRender = true; abrirHoja.cerrar(); hojaSentido(false); };
  $('#mn-error', h)?.addEventListener('click', () => abrirReporte(0, 'desde el menú'));
  $('#mn-idea', h)?.addEventListener('click', () => abrirReporte(2, 'desde el menú'));
  $('#mn-progreso', h).onclick = () => { estado.sinRender = true; abrirHoja.cerrar(); hojaProgreso(); };
  $('#mn-progreso2', h).onclick = () => { estado.sinRender = true; abrirHoja.cerrar(); hojaProgreso(); };
  navigator.storage?.persisted?.().then((si) => { const e = $('#mn-persist', h); if (e) e.textContent = si ? ' (y en este navegador ya está protegido ✓)' : ''; }).catch(() => {});
  $('#mn-como', h).onclick = () => { estado.sinRender = true; abrirHoja.cerrar(); iniciarRecorrido(); };
  $('#mn-instalar', h)?.addEventListener('click', () => { estado.sinRender = true; abrirHoja.cerrar(); hojaInstalar(); });
}

/* ---------- HOY: tarjeta del día ---------- */
/* Navegador dentro de otra app (WhatsApp, Instagram, Facebook): ahí no hay avisos y el avance puede perderse. */
const enOtraApp = /Android/i.test(navigator.userAgent) && /; wv\)|FBAN|FBAV|Instagram|WhatsApp/i.test(navigator.userAgent);
function avisoOtraApp() {
  return enOtraApp ? '<p class="otra-app"><b>Ábrela en Chrome.</b> Ahora estás dentro del navegador de otra app (como WhatsApp). Ahí no te llegan los avisos diarios, y tu avance y tus respuestas pueden borrarse cuando cierras esa app. Toca los tres puntos ⋮ de arriba y luego «Abrir en Chrome» o «Abrir en el navegador».</p>' : '';
}
function cabeceraSaludo() {
  const n = nombre(); const a = avanceReto();
  return `${avisoOtraApp()}${cajaInstalar()}<div class="saludo"><div class="hola">${saludo()}${n ? `, <b>${esc(n)}</b>` : ''}</div>
    ${a ? `<button class="pill" type="button" data-ir-reto>Reto ${a.n}/${a.total} <span class="mini"><i style="width:${100 * a.n / a.total}%"></i></span></button>` : ''}</div>`;
}
function renderEspera(v, fecha, primera) {
  const r = estado.reto;
  v.innerHTML = `${avisoOtraApp()}${cajaInstalar()}${nombre() ? `<div class="saludo"><div class="hola">${saludo()}, <b>${esc(nombre())}</b></div></div>` : ''}<div class="espera">
      ${SVG_CORAZON}
      <div class="falta">${diasEntre(fecha, primera) === 1 ? 'Empieza mañana' : 'Falta poco'}${nombreInicio(r) ? ', en ' + esc(nombreInicio(r)) : ''}</div>
      <h1>${esc(r?.titulo || 'El reto empieza pronto')}</h1>
      <div class="cuenta" aria-live="off"><div><b id="cu-d">0</b><span>días</span></div><div><b id="cu-h">0</b><span>horas</span></div><div><b id="cu-m">0</b><span>min</span></div></div>
      <p>Del ${esc(fechaLarga(primera))}${nombreInicio(r) ? ` (${esc(nombreInicio(r))})` : ''} al ${esc(fechaLarga(finReto() || primera))}${r?.finNombre ? ` (${esc(r.finNombre)})` : ''}, cada día encuentras aquí una tarjeta con la Palabra de Dios, una pregunta para pensar y una acción sencilla para vivir.</p>
      ${COMO}
      <button class="btn prim ancho" type="button" data-ir-reto>Ver los ${r?.pasos?.length || ''} pasos del reto</button>
      <button class="btn ancho" type="button" id="es-rec">Ponerme un recordatorio diario</button>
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
    ${origen ? '' : tarjetaAviso(fecha)}
    <section class="grupo-hoy"><h2 class="gh-tit">En comunidad</h2>
      ${bloqueComunidad(fecha)}</section>
    <section class="grupo-hoy"><h2 class="gh-tit">Tu día</h2>
      ${bloqueDia(fecha, d, true)}
      <button class="silencio-btn" type="button" id="silencio">${ico('reloj')} Un rato de silencio con Dios</button></section>
    ${navHtml}
    ${bloqueInstalar()}`;
    conectarComunidad(v, fecha); conectarTarjetaAviso(v, fecha);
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
      ${estado.config?.reportes ? '<button type="button" class="rep-tarjeta" id="rep-tarjeta">¿Ves un error en esta tarjeta? Avísanos</button>' : ''}
    </article>
    ${origen ? '' : tarjetaAviso(fecha)}
    <section class="grupo-hoy"><h2 class="gh-tit">En comunidad</h2>
      ${bloqueComunidad(fecha)}</section>
    <section class="grupo-hoy"><h2 class="gh-tit">Tu día</h2>
      ${bloqueDia(fecha, d, false)}
      <button class="silencio-btn" type="button" id="silencio">${ico('reloj')} Un rato de silencio con Dios</button></section>
    ${navHtml}
    ${bloqueInstalar()}`;
  conectarComunidad(v, fecha); conectarTarjetaAviso(v, fecha);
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
  $('#rep-tarjeta')?.addEventListener('click', () => abrirReporte(1, 'tarjeta ' + fecha));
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
      ${d.audio ? '<button type="button" class="hz-boton" id="hz-play">▶ Escuchar la reflexión</button>' : VOZ_OK ? `<div class="voz-caja"><button type="button" class="hz-boton" id="hz-voz">🔊 Escuchar la tarjeta</button>${controlesVoz()}</div>` : ''}</div>`,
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
      <div class="hz-fila"><button type="button" class="hz-boton" id="hz-comp">Compartir</button><button type="button" class="hz-boton" id="hz-fav">${esFav ? '♥ Guardada' : '♡ Guardar'}</button></div>
      ${estado.config?.reportes ? '<button type="button" class="rep-tarjeta hz-rep" id="hz-rep">¿Ves un error en esta tarjeta? Avísanos</button>' : ''}</div>`;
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
    $('#hz-rep', capa)?.addEventListener('click', () => abrirReporte(1, 'tarjeta ' + fecha));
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
    if (e.target.closest('button, a, textarea, input, label, select, .voz-ctl')) return;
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
function callar() { if (VOZ_OK) { lector.activo = false; lector.pausado = false; try { speechSynthesis.cancel(); } catch { /* nada */ } if (typeof pintarLector === 'function') pintarLector(); } }
function vozEspanol() {
  if (!VOZ_OK) return null;
  const vs = speechSynthesis.getVoices().filter((x) => /^es/i.test(x.lang));
  return vs.find((x) => /CO/i.test(x.lang)) || vs.find((x) => /(MX|US|419)/i.test(x.lang)) || vs[0] || null;
}
function bloqueVoz(d) {
  if (d.audio || !VOZ_OK) return '';
  return `<div class="voz-caja"><button class="voz-btn" type="button" id="voz" aria-label="Escuchar la tarjeta"><span class="ico">${ico('voz')}</span><span><b>Escuchar la tarjeta</b><small>Con la voz de tu celular</small></span></button>${controlesVoz()}</div>`;
}
const VELOCIDADES = [[0.8, 'Lenta'], [0.95, 'Normal'], [1.15, 'Rápida']];
const lector = { frases: [], i: 0, activo: false, pausado: false, boton: null };
function textoVoz(d) {
  const punto = (t) => { t = String(t || '').trim(); return !t ? '' : /[.?!…]$/.test(t) ? t : t + '.'; };
  return [punto(d.titulo), punto(d.cita?.texto), punto(d.cita?.ref), 'Para pensar.', punto(d.reflexion), 'Pregunta del día.', punto(d.pregunta), 'Hoy hago esto.', punto(d.accion)]
    .filter(Boolean).join(' ').replace(/(\d+),(\d+)/g, '$1, $2');
}
function decirFrase() {
  if (!lector.activo || lector.pausado) return;
  if (lector.i >= lector.frases.length) { pararLector(); return; }
  const u = new SpeechSynthesisUtterance(lector.frases[lector.i]);
  u.lang = 'es-CO'; u.rate = guardado.leer('uc_voz_vel', 0.95);
  const voz = vozEspanol(); if (voz) u.voice = voz;
  u.onend = () => { if (!lector.activo || lector.pausado) return; lector.i++; decirFrase(); };
  u.onerror = () => { if (lector.pausado) return; pararLector(); };
  speechSynthesis.speak(u);
}
function pintarLector() {
  document.querySelectorAll('.voz-ctl').forEach((c) => {
    c.hidden = !lector.activo;
    const p = c.querySelector('[data-vp]'); if (p) p.textContent = lector.pausado ? '▶ Seguir' : '❚❚ Pausa';
  });
  if (lector.boton) lector.boton.classList.toggle('on', lector.activo);
}
function pararLector() { lector.activo = false; lector.pausado = false; try { speechSynthesis.cancel(); } catch { /* nada */ } pintarLector(); }
function controlesVoz() {
  const vel = guardado.leer('uc_voz_vel', 0.95);
  return `<div class="voz-ctl" hidden><button type="button" class="btn" data-vp>❚❚ Pausa</button>
    <div class="seg voz-vel">${VELOCIDADES.map(([v, t]) => `<button type="button" data-vv="${v}" class="${v === vel ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
}
function conectarVoz(d, b = $('#voz')) {
  if (!b) return;
  const ctl = b.parentElement?.querySelector('.voz-ctl');
  b.onclick = () => {
    if (lector.activo && lector.boton === b) { pararLector(); return; }
    pararLector();
    lector.frases = textoVoz(d).match(/[^.?!…]+[.?!…]+/g) || [textoVoz(d)];
    lector.i = 0; lector.activo = true; lector.pausado = false; lector.boton = b;
    pintarLector(); decirFrase();
  };
  if (!ctl) return;
  ctl.querySelector('[data-vp]').onclick = () => {
    if (!lector.activo) return;
    if (lector.pausado) { lector.pausado = false; pintarLector(); decirFrase(); }
    else { lector.pausado = true; try { speechSynthesis.cancel(); } catch { /* nada */ } pintarLector(); }
  };
  ctl.querySelectorAll('[data-vv]').forEach((x) => { x.onclick = () => {
    guardado.escribir('uc_voz_vel', Number(x.dataset.vv)); ctl.querySelectorAll('[data-vv]').forEach((y) => y.classList.toggle('on', y === x));
    if (lector.activo && !lector.pausado) { try { speechSynthesis.cancel(); } catch { /* nada */ } setTimeout(decirFrase, 60); }
  }; });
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
  x.fillText(urlApp().replace(/^https?:\/\//, '').replace(/\/$/, ''), W / 2, H - 90);
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
async function compartir(d, fecha) {
  contar('compartir-tarjeta');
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
    ${finReto() < hoy && !estado.config?.modoDemo ? `<p class="chica reto-fin">Este reto terminó el ${esc(fechaLarga(finReto()))}. Las tarjetas de cada día siguen en «Hoy».</p>` : ''}
    ${r.estado !== 'aprobado' ? '<span class="borrador">Borrador · pendiente de aprobación</span>' : ''}
    ${figurasHasta(hoy) >= 0 ? `<section class="pesebre-caja"><h3>Nuestro pesebre</h3>${svgPesebre(figurasHasta(hoy))}
      <p class="chica">${hoy > finReto() ? 'El pesebre quedó completo el día de Reyes.' : figurasHasta(hoy) < FIGURAS.length - 1 ? `Hoy llegó ${esc(FIGURAS[figurasHasta(hoy)])}. Cada día llega una figura nueva, y el 6 de enero llegan los Reyes.` : 'Hoy llegaron los Reyes Magos: el pesebre está completo.'}</p></section>` : ''}
    ${caminoReto(r, hechos, hoy)}
    ${n === total ? `<div class="logro"><b>¡Completaste el reto!</b>Hiciste los ${total} pasos. Que esta Navidad te deje un solo corazón con tu comunidad.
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
      if (cb.checked) { const pf = r.pasos.find((x) => String(x.n) === cb.dataset.n); if (pf) sumarCuenta(pf.fecha); }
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
  return 'Cada paso se puede marcar desde su día. Los días que pasaron también se pueden marcar.';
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
/* Si la comunidad no tiene actividades próximas, la pestaña Agenda no aparece. */
async function revisarAgenda() {
  const b = document.querySelector('.tabs [data-tab="agenda"]'); if (!b) return;
  let hay = !!estado.config?.agendaCsv;
  if (!hay) { const ag = await cargarAgenda(); hay = (ag.eventos || []).some((e) => (e.fecha || '') >= hoyISO()); }
  b.hidden = !hay; estado.hayAgenda = hay;
  if (!hay && estado.tab === 'agenda') irA('hoy');
}
async function renderAgenda(v) {
  v.innerHTML = '<div class="vacio">Cargando…</div>';
  const ag = await cargarAgenda();
  const hoy = hoyISO();
  const proximos = (ag.eventos || []).filter((e) => (e.fecha || '') >= hoy).sort((a, b) => (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')));
  v.innerHTML = `<h2 class="sec">Agenda de ${esc(estado.config?.grupo || 'la comunidad')}</h2>
    <p class="sub">Próximas actividades de la comunidad.${ag.ejemplo ? ' Estos eventos son de ejemplo.' : ''}</p>
    ${proximos.length ? proximos.map((e) => {
      const d = aFecha(e.fecha);
      const dd = new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', day: 'numeric' }).format(d);
      const mm = new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', month: 'short' }).format(d);
      return `<div class="evento"><div class="cal"><b>${dd}</b><span>${esc(mm)}</span></div>
        <div><div class="t">${esc(e.actividad)}</div>
        <div class="m">${esc(fechaLarga(e.fecha))}${e.hora ? ' · ' + esc(e.hora) : ''}${e.lugar ? ' · ' + esc(e.lugar) : ''}</div>
        ${e.llevar ? `<div class="m">Llevar: ${esc(e.llevar)}</div>` : ''}</div></div>`;
    }).join('') : `<div class="vacio"><div class="big">▦</div><p>Por ahora no hay actividades anunciadas.<br>Cuando la comunidad programe una, aparece aquí.</p></div>`}`;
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
/* Instalar la app: arriba en «Hoy», mientras no esté instalada (solo en celular). «Ahora no» la oculta 3 días. */
const esAndroid = /Android/i.test(navigator.userAgent);
const ICONO_INSTALAR = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M12 7v7"/><path d="M9 11l3 3 3-3"/><path d="M10.5 18.5h3"/></svg>';
const puedeInstalar = () => !instalada() && !enOtraApp && (esIOS || esAndroid);
function cajaInstalar(completa) {
  if (!puedeInstalar()) return '';
  // Tras «Ahora no» queda una línea pequeña que vuelve a abrir el recuadro.
  if (!completa && guardado.leer('uc_instalar_luego', '')) return `<button class="in-linea" id="instalar-abrir" type="button"><span class="in-ico chico" aria-hidden="true">${ICONO_INSTALAR}</span>Instalar la app <span class="in-mas">Ver por qué y cómo</span></button>`;
  const como = esIOS
    ? 'En Safari toca Compartir (el cuadro con la flecha hacia arriba), luego «Agregar a pantalla de inicio» y «Agregar». En iPhone, los avisos diarios solo funcionan así. Si ya empezaste aquí, guarda tu avance en el menú ☰ «Tu progreso» y recupéralo en la app instalada.'
    : estado.instalar
      ? 'Es un momento: toca el botón y luego «Instalar».'
      : 'En Chrome toca los tres puntos ⋮ de arriba a la derecha y luego «Agregar a la pantalla principal» o «Instalar app».';
  return `<div class="aviso instalar" id="instalar-caja" role="region" aria-label="Instalar unicordis">
    <div class="in-cab"><span class="in-ico" aria-hidden="true">${ICONO_INSTALAR}</span>
    <b>Instala unicordis: es lo mejor</b></div>
    <ul class="in-por">
      <li>La abres con un toque desde su ícono, sin buscar el enlace.</li>
      <li>Te llegan mejor los avisos diarios.</li>
      <li>Tu avance queda más protegido.</li>
    </ul>
    <p class="in-como"><b>Cómo:</b> ${como}</p>
    <div class="fila" style="margin-top:10px">${!esIOS && estado.instalar ? '<button class="btn prim" id="instalar" type="button">Instalar unicordis</button>' : ''}<button class="btn" id="instalar-luego" type="button">Ahora no</button></div></div>`;
}
function bloqueInstalar() { return ''; }
function conectarInstalar(v) {
  $('#instalar', v)?.addEventListener('click', async () => {
    const ev = estado.instalar; if (!ev) return;
    ev.prompt(); const r = await ev.userChoice; estado.instalar = null;
    if (r?.outcome === 'accepted') { $('#instalar-caja')?.remove(); contar('app-instalada'); } else { const c = $('#instalar-caja'); if (c) { c.outerHTML = cajaInstalar(); conectarInstalar(document); } }
  });
  $('#instalar-luego', v)?.addEventListener('click', () => { guardado.escribir('uc_instalar_luego', hoyISO()); const c = $('#instalar-caja'); if (c) { c.outerHTML = cajaInstalar(); conectarInstalar(document); } });
  $('#instalar-abrir', v)?.addEventListener('click', () => { guardado.escribir('uc_instalar_luego', ''); const c = $('#instalar-abrir'); if (c) { c.outerHTML = cajaInstalar(true); conectarInstalar(document); } });
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); estado.instalar = e;
  const c = $('#instalar-caja'); if (c) { c.outerHTML = cajaInstalar(); conectarInstalar(document); }
});
function hojaInstalar() {
  const h = abrirHoja(cajaInstalar(true).replace(/<button class="btn" id="instalar-luego"[^>]*>Ahora no<\/button>/, ''), () => { if (estado.tab === 'hoy') render(); });
  conectarInstalar(h);
}
window.addEventListener('appinstalled', () => { $('#instalar-caja')?.remove(); $('#instalar-abrir')?.remove(); });

/* ---------- arranque ---------- */
async function iniciar() {
  aplicarTema(); aplicarVista();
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
  const nuevoDia = registrarVisita(); pintarRacha(); idDispositivo(); pedirPersistencia();
  $('#racha').onclick = hojaRacha;
  $('#mas').onclick = hojaMas;
  document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => irA(b.dataset.tab); });
  const red = () => { $('#sin-red').hidden = navigator.onLine !== false; };
  addEventListener('online', red); addEventListener('offline', red); red();
  estado.diaApp = hoyISO();
  vigilarAtras();
  document.addEventListener('visibilitychange', revisarCambioDia);
  setInterval(revisarCambioDia, 60000);
  render();
  revisarAgenda();
  // Se revisa 20 s después de abrir: si el celular tenía avisos retenidos, llegan primero y no se renueva por error.
  if (avisosDisponibles() && avisoActivo() && pushPosible()) setTimeout(() => avisos().then((a) => a.revisar()).catch(() => {}), 20000);
  vigilarPermisoAviso();
  contar('/', false);
  if (instalada()) contar('abre-instalada');
  if (!guardado.leer('uc_bienvenida', false)) hojaBienvenida();
  else if (nuevoDia) celebrarRacha();
  if (estado.config?.reportes && guardado.leer('uc_bienvenida', false) && !guardado.leer('uc_aviso_reportes', false)) {
    guardado.escribir('uc_aviso_reportes', true);
    setTimeout(() => toast('Nuevo: en el menú ☰ puedes reportar un error o darnos una sugerencia'), 2500);
  }
  if ('serviceWorker' in navigator) {
    const habia = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!habia || estado.recargando) return;
      if (!appOcupada()) { estado.recargando = true; location.reload(); return; }
      $('#nueva').hidden = false;
      $('#nueva-btn').onclick = () => location.reload();
    });
    // Al volver a la app (por ejemplo, una pestaña que quedó abierta), busca si hay una versión nueva.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {}); });
    navigator.serviceWorker.register('sw.js').then(() => {
      // Guarda para leer sin conexión las tarjetas de los últimos días y de los próximos ya publicados.
      const hoy = hoyISO();
      const urls = estado.indice.filter((x) => x.fecha >= sumarDias(hoy, -14) && x.fecha <= sumarDias(hoy, 7)).map((x) => `contenido/dias/${x.fecha}.json`);
      navigator.serviceWorker.ready.then((r) => r.active && r.active.postMessage({ tipo: 'precargar', urls: [...urls, 'contenido/reto.json', 'contenido/agenda.json'] }));
    }).catch(() => {});
  }
}
iniciar();
