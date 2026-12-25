/* unicordis: aviso diario en el celular («Tu tarjeta de hoy»).
   Solo se carga si contenido/config.json trae "avisos" (datos públicos del proyecto de Firebase y la clave web push).
   Qué se guarda en la nube: el identificador de avisos de este celular y la hora elegida. Nada más:
   ni nombre, ni correo, ni respuestas. El envío diario lo hace una tarea programada (avisos/enviar.mjs). */

export const VERSION_SDK = '12.19.0';
export const HORAS_AVISO = [6, 7, 12, 18, 20, 21];

export async function cargarKit(base = `https://www.gstatic.com/firebasejs/${VERSION_SDK}/`) {
  const [a, m, f] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-messaging.js'), import(base + 'firebase-firestore-lite.js')]);
  return { ...a, ...m, ...f };
}

// k: funciones de Firebase (o de prueba). registro: la del service worker de la app.
export function crearAvisos(cfg, k, { registro, guardar, leer }) {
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
    guardar('uc_aviso_token', token); guardar('uc_aviso_hora', h);
    return { ok: true };
  }

  async function cambiarHora(h) {
    const token = leer('uc_aviso_token', '');
    if (!token || !HORAS_AVISO.includes(h)) return false;
    iniciar();
    await guardarEnNube(token, h);
    guardar('uc_aviso_hora', h);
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
    try {
      iniciar();
      const token = await k.getToken(messaging, { vapidKey: cfg.vapidKey, serviceWorkerRegistration: await registro() });
      if (!token) return;
      const viejo = leer('uc_aviso_token', '');
      const hoy = new Date().toISOString().slice(0, 10);
      if (token !== viejo) {
        try { await k.deleteDoc(k.doc(db, 'avisos', viejo)); } catch { /* */ }
      } else if (leer('uc_aviso_revisado', '') === hoy) return;
      await guardarEnNube(token, hora());
      guardar('uc_aviso_token', token); guardar('uc_aviso_revisado', hoy);
    } catch { /* sin conexión */ }
  }

  return { soportado, activo, hora, permiso, activar, cambiarHora, desactivar, revisar };
}
