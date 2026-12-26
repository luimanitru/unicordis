/* unicordis: aviso diario en el celular («Tu tarjeta de hoy»).
   Solo se carga si contenido/config.json trae "avisos" (datos públicos del proyecto de Firebase y la clave web push).
   Qué se guarda en la nube: el identificador de avisos de este celular y la hora elegida. Nada más:
   ni nombre, ni correo, ni respuestas. El envío diario lo hace una tarea programada (avisos/enviar.mjs). */

export const VERSION_SDK = '12.19.0';
export const HORAS_AVISO = [6, 7, 12, 18, 20, 21];
const HORA_COMUN = 20;

/* ¿Faltaron los dos últimos avisos que debían llegar? Así se sabe si la inscripción puede estar muerta.
   ahora y desde en milisegundos; ultimo: cuándo llegó el último aviso (ms) o 0; hayTarjeta(fecha) dice si ese día hubo envío.
   Un aviso «debía llegar» si el envío de ese día empezó después de inscribirse y ya pasaron 3 horas desde la hora:
   así una simple demora (el aviso espera hasta 6 horas) no cuenta como falta. */
export function faltaronAvisos({ ahora, desde, hora, ultimo = 0, hayTarjeta = () => true, cuantos = 2 }) {
  if (!desde || !HORAS_AVISO.includes(hora)) return false;
  const inicio = hora === HORA_COMUN ? -15 : 0; // el de las 8 p. m. sale desde las 7:45
  let faltan = 0;
  for (let d = 0; d < 8 && faltan < cuantos; d++) {
    const dia = new Date(ahora - 5 * 3600e3 - d * 864e5).toISOString().slice(0, 10);
    const hBog = Date.parse(dia + 'T00:00:00Z') + 5 * 3600e3 + hora * 3600e3; // la hora elegida en Bogotá, en ms
    if (hBog + 3 * 3600e3 > ahora) continue;             // todavía puede llegar con demora
    if (hBog + inicio * 60e3 < desde) break;             // antes de inscribirse: no cuenta
    if (!hayTarjeta(dia)) continue;
    if (ultimo >= hBog + inicio * 60e3) return false;    // llegó este o uno más nuevo
    faltan++;
  }
  return faltan >= cuantos;
}

export async function cargarKit(base = `https://www.gstatic.com/firebasejs/${VERSION_SDK}/`) {
  const [a, m, f] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-messaging.js'), import(base + 'firebase-firestore-lite.js')]);
  return { ...a, ...m, ...f };
}

// k: funciones de Firebase (o de prueba). registro: la del service worker de la app.
export function crearAvisos(cfg, k, { registro, guardar, leer, ultimoAviso = async () => null, hayTarjeta = () => true, enLinea = () => true }) {
  let app, messaging, db;
  const iniciar = () => {
    if (!app) {
      app = k.initializeApp(cfg.firebase, 'avisos');
      messaging = k.getMessaging(app);
      db = k.getFirestore(app);
    }
  };
  const permiso = () => (typeof Notification === 'undefined' ? 'no' : Notification.permission);

  async function soportado() {
    if (typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return false;
    try { return await k.isSupported(); } catch { return false; }
  }
  const activo = () => !!leer('uc_aviso_token', '');
  const hora = () => leer('uc_aviso_hora', leer('uc_hora', 20));

  async function guardarEnNube(token, h) {
    await k.setDoc(k.doc(db, 'avisos', token), { hora: h, actualizado: k.serverTimestamp() });
  }

  async function activar(h) {
    if (!HORAS_AVISO.includes(h)) throw new Error('hora');
    const p = permiso() === 'granted' ? 'granted' : await Notification.requestPermission();
    if (p !== 'granted') return { ok: false, motivo: p === 'denied' ? 'bloqueado' : 'sin-permiso' };
    iniciar();
    const reg = await registro();
    const token = await k.getToken(messaging, { vapidKey: cfg.vapidKey, serviceWorkerRegistration: reg });
    if (!token) return { ok: false, motivo: 'sin-token' };
    const viejo = leer('uc_aviso_token', '');
    if (viejo && viejo !== token) { try { await k.deleteDoc(k.doc(db, 'avisos', viejo)); } catch { /* ya no existía */ } }
    await guardarEnNube(token, h);
    guardar('uc_aviso_token', token); guardar('uc_aviso_hora', h); guardar('uc_aviso_desde', Date.now());
    return { ok: true };
  }

  /* Pide una inscripción nueva de verdad: borra la del navegador y saca otra. Si no hay red, el borrado falla
     antes de tocar nada y todo queda como estaba. La vieja se quita de la nube solo cuando la nueva ya quedó guardada. */
  async function renovar(h) {
    if (!enLinea()) throw new Error('sin-red');
    iniciar();
    const reg = await registro();
    const opciones = { vapidKey: cfg.vapidKey, serviceWorkerRegistration: reg };
    const viejo = leer('uc_aviso_token', '');
    await k.getToken(messaging, opciones);   // deja a Firebase usando el service worker de la app
    await k.deleteToken(messaging);
    const token = await k.getToken(messaging, opciones);
    if (!token) throw new Error('sin-token');
    await guardarEnNube(token, h);
    guardar('uc_aviso_token', token); guardar('uc_aviso_hora', h); guardar('uc_aviso_desde', Date.now());
    guardar('uc_aviso_revisado', new Date().toISOString().slice(0, 10)); guardar('uc_aviso_renovado', Date.now());
    if (viejo && viejo !== token) { try { await k.deleteDoc(k.doc(db, 'avisos', viejo)); } catch { /* el envío la limpia */ } }
    return token;
  }

  // Al cambiar la hora se aprovecha para renovar la inscripción; si eso falla, se cambia solo la hora, como antes.
  async function cambiarHora(h) {
    const token = leer('uc_aviso_token', '');
    if (!token || !HORAS_AVISO.includes(h)) return false;
    try { await renovar(h); return true; } catch { /* sigue con la inscripción que había */ }
    iniciar();
    await guardarEnNube(leer('uc_aviso_token', token), h);
    guardar('uc_aviso_hora', h); guardar('uc_aviso_desde', Date.now());
    return true;
  }

  async function desactivar() {
    const token = leer('uc_aviso_token', '');
    iniciar();
    if (token) { try { await k.deleteDoc(k.doc(db, 'avisos', token)); } catch { /* sin conexión: el envío lo limpia */ } }
    try { await k.deleteToken(messaging); } catch { /* nada que borrar */ }
    guardar('uc_aviso_token', '');
    return true;
  }

  // Al abrir la app: si el navegador renovó el identificador, se actualiza; y una vez al día se vuelve
  // a guardar la inscripción, por si el envío la borró (así la app no dice «te aviso» sin estar inscrita).
  async function revisar() {
    if (!activo() || permiso() !== 'granted') return;
    if (!leer('uc_aviso_desde', 0)) guardar('uc_aviso_desde', Date.now()); // inscritos antes de la versión 49: se cuenta desde hoy
    const hoy = new Date().toISOString().slice(0, 10);
    try {
      iniciar();
      const token = await k.getToken(messaging, { vapidKey: cfg.vapidKey, serviceWorkerRegistration: await registro() });
      const viejo = leer('uc_aviso_token', '');
      if (token && (token !== viejo || leer('uc_aviso_revisado', '') !== hoy)) {
        await guardarEnNube(token, hora());
        guardar('uc_aviso_token', token); guardar('uc_aviso_revisado', hoy);
        // La vieja se quita solo después de guardar la nueva, para que nadie quede sin inscripción.
        if (viejo && token !== viejo) { try { await k.deleteDoc(k.doc(db, 'avisos', viejo)); } catch { /* el envío la limpia */ } }
      }
    } catch { /* sin conexión */ }
    // Si los dos últimos avisos que debían llegar no llegaron, la inscripción puede estar muerta: se renueva (una vez al día).
    try {
      if (String(leer('uc_aviso_renovado_dia', '')) === hoy) return;
      const u = await ultimoAviso();
      if (!faltaronAvisos({ ahora: Date.now(), desde: Number(leer('uc_aviso_desde', 0)), hora: hora(), ultimo: u?.recibido || 0, hayTarjeta })) return;
      guardar('uc_aviso_renovado_dia', hoy);
      await renovar(hora());
    } catch { /* se intenta otro día */ }
  }

  return { soportado, activo, hora, permiso, activar, cambiarHora, desactivar, revisar, renovar };
}
