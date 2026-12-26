/* Envío diario del aviso «Tu tarjeta de hoy».
   Lo corre una tarea programada de GitHub (.github/workflows/avisos.yml) a las horas que ofrece la app.
   Necesita el secreto FIREBASE_SERVICE_ACCOUNT (la clave de la cuenta de servicio de Firebase, en JSON).
   No guarda ni muestra identificadores: solo imprime cuántos avisos salieron. */
import { readFileSync, existsSync } from 'node:fs';

export const HORAS = [6, 7, 12, 18, 20, 21];
const URL_APP = 'https://luimanitru.github.io/unicordis/';

// Colombia no cambia de hora: siempre UTC-5.
export function ahoraBogota(d = new Date()) {
  const b = new Date(d.getTime() - 5 * 3600 * 1000);
  return { fecha: b.toISOString().slice(0, 10), hora: b.getUTCHours(), minuto: b.getUTCMinutes() };
}

export function leerTarjeta(fecha, raiz = new URL('../contenido/', import.meta.url)) {
  const f = new URL(`dias/${fecha}.json`, raiz);
  if (!existsSync(f)) return null;
  try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; }
}

export const HORA_COMUN = 20;
// El aviso de la hora común sale un poco antes (desde las 7:45 p. m.), para que llegue antes de rezar juntos.
export const ADELANTO_MIN = 15;
export function mensaje(t, hora, antes = false) {
  let cuerpo = [t.titulo, t.cita?.ref].filter(Boolean).join(' · ') || 'Tu tarjeta de hoy te espera.';
  if (hora === HORA_COMUN) cuerpo = (antes ? 'A las 8:00 p. m. rezamos juntos. ' : 'Es la hora en que rezamos juntos. ') + cuerpo;
  return { data: { titulo: 'Tu tarjeta de hoy', cuerpo, url: URL_APP, enviado: new Date().toISOString() }, webpush: { headers: { TTL: '21600', Urgency: 'high' } } };
}

// Acepta «20», «20:00», «20 h», «8 pm» o «8:00 p. m.». Devuelve la hora (0-23), null si está vacía o 'mala'.
export function leerHoraPrueba(t) {
  if (t == null || String(t).trim() === '') return null;
  const m = String(t).trim().toLowerCase().match(/^(\d{1,2})(?::\d{2})?\s*(a\.?\s*m\.?|p\.?\s*m\.?|h)?$/);
  if (!m) return 'mala';
  let h = Number(m[1]);
  if (m[2]?.startsWith('p') && h < 12) h += 12;
  if (m[2]?.startsWith('a') && h === 12) h = 0;
  return HORAS.includes(h) ? h : 'mala';
}

export function explicar(r) {
  if (r.estado === 'ok') return r.suscritos ? `Listo: ${r.enviados} de ${r.suscritos} avisos de las ${r.hora} h salieron bien.` : `No hay ningún celular inscrito para las ${r.hora} h, así que no salió ningún aviso.`;
  if (r.estado === 'sin-tarjeta') return `No hay tarjeta del ${r.fecha}: hoy no se envía aviso.`;
  if (r.estado === 'ya-enviado') return 'Este aviso ya había salido en esta hora.';
  if (r.estado === 'fuera-de-hora') return 'No es una hora de aviso: no se envía nada.';
  return '';
}

const INVALIDOS = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token']);
// Firebase avisa que «invalid-argument» también sale cuando el mensaje está mal, no el celular. Esas inscripciones
// solo se borran si el mismo mensaje sí le llegó a alguien: así un mensaje mal hecho nunca borra a todos.
// Fallas pasajeras de la red o de Firebase: a esos celulares se les intenta una vez más en la misma tarea.
const PASAJEROS = new Set(['messaging/unavailable', 'messaging/internal-error', 'messaging/server-unavailable', 'app/network-error', 'app/network-timeout']);

// db: Firestore de firebase-admin. messaging: Messaging de firebase-admin.
export async function enviar({ db, messaging, ahora = new Date(), tarjeta = leerTarjeta, forzarHora = null, espera = 3000 }) {
  const { fecha, hora: h0, minuto } = ahoraBogota(ahora);
  // Entre las 7:45 y las 7:59 p. m. ya se envía el de las 8, con la misma marca: el respaldo de las 8 ve que ya salió.
  const antes = forzarHora == null && h0 === HORA_COMUN - 1 && minuto >= 60 - ADELANTO_MIN;
  const hora = forzarHora ?? (antes ? HORA_COMUN : h0);
  if (!HORAS.includes(hora)) return { estado: 'fuera-de-hora', hora };
  // En una prueba manual sin tarjeta del día, sale un aviso de prueba para comprobar que llega.
  const t = tarjeta(fecha) || (forzarHora != null ? { titulo: 'Aviso de prueba: ya te llegan los avisos de unicordis' } : null);
  if (!t) return { estado: 'sin-tarjeta', fecha };
  // Evita mandar dos veces el mismo aviso si GitHub repite la tarea. Las pruebas manuales no cuentan.
  const marca = forzarHora == null ? db.doc(`envios/${fecha}-${String(hora).padStart(2, '0')}`) : null;
  if (marca) {
    try { await marca.create({ en: new Date() }); }
    catch (e) { if (e.code === 6 || /already exists/i.test(e.message)) return { estado: 'ya-enviado', fecha, hora }; throw e; }
  }
  let enviados = 0, borrados = 0, reintentados = 0; const errores = {}; let pendientes = []; const dudosos = [];
  const base = mensaje(t, forzarHora == null ? hora : null, antes);
  const mandar = async (tokens, ultimo) => {
    for (let i = 0; i < tokens.length; i += 500) {
      const lote = tokens.slice(i, i + 500);
      const r = await messaging.sendEachForMulticast({ ...base, tokens: lote });
      enviados += r.successCount;
      const malos = [];
      r.responses.forEach((x, j) => {
        if (x.success) return;
        const c = x.error?.code || 'sin-codigo';
        if (!ultimo && PASAJEROS.has(c)) { pendientes.push(lote[j]); return; }
        errores[c] = (errores[c] || 0) + 1;
        if (INVALIDOS.has(c)) malos.push(lote[j]);
        else if (c === 'messaging/invalid-argument') dudosos.push(lote[j]);
      });
      for (const m of malos) { await db.doc(`avisos/${m}`).delete(); borrados++; }
    }
  };
  let suscritos = 0;
  try {
    const snap = await db.collection('avisos').where('hora', '==', hora).get();
    const tokens = snap.docs.map((d) => d.id); suscritos = tokens.length;
    await mandar(tokens, false);
    if (pendientes.length) {
      const otra = pendientes; pendientes = []; reintentados = otra.length;
      if (espera) await new Promise((ok) => setTimeout(ok, espera));
      await mandar(otra, true);
    }
    if (enviados > 0) for (const m of dudosos) { await db.doc(`avisos/${m}`).delete(); borrados++; }
  } catch (e) {
    // Si la tarea falló antes de que saliera algún aviso, se quita la marca para que el siguiente intento de esta
    // hora (GitHub o el reloj de Google) envíe. Si ya salió alguno, la marca se queda: así nadie lo recibe dos veces.
    if (marca && enviados === 0) { try { await marca.delete(); } catch { /* el siguiente intento verá la marca */ } }
    throw e;
  }
  const fallidos = Object.values(errores).reduce((a, b) => a + b, 0);
  return { estado: 'ok', fecha, hora, adelantado: antes, suscritos, enviados, fallidos, borrados, reintentados, errores };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const { getMessaging } = await import('firebase-admin/messaging');
  const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');
  if (!sa.project_id) { console.log('Falta el secreto FIREBASE_SERVICE_ACCOUNT: no se envía nada.'); process.exit(0); }
  const app = initializeApp({ credential: cert(sa) });
  const forzar = leerHoraPrueba(process.env.HORA_PRUEBA);
  if (forzar === 'mala') { console.log(`La hora de prueba «${process.env.HORA_PRUEBA}» no sirve. Escribe 6, 7, 12, 18, 20 o 21.`); process.exit(1); }
  const r = await enviar({ db: getFirestore(app), messaging: getMessaging(app), forzarHora: forzar });
  console.log(JSON.stringify(r));
  console.log(explicar(r));
  if (forzar != null && r.estado === 'ok' && r.suscritos === 0) process.exit(1);
}
