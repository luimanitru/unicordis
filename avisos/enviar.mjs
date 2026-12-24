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
  return { fecha: b.toISOString().slice(0, 10), hora: b.getUTCHours() };
}

export function leerTarjeta(fecha, raiz = new URL('../contenido/', import.meta.url)) {
  const f = new URL(`dias/${fecha}.json`, raiz);
  if (!existsSync(f)) return null;
  try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; }
}

export function mensaje(t) {
  const cuerpo = [t.titulo, t.cita?.ref].filter(Boolean).join(' · ') || 'Tu tarjeta de hoy te espera.';
  return { data: { titulo: 'Tu tarjeta de hoy', cuerpo, url: URL_APP }, webpush: { headers: { TTL: '21600', Urgency: 'normal' } } };
}

const INVALIDOS = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument']);

// db: Firestore de firebase-admin. messaging: Messaging de firebase-admin.
export async function enviar({ db, messaging, ahora = new Date(), tarjeta = leerTarjeta, forzarHora = null }) {
  const { fecha, hora: h0 } = ahoraBogota(ahora);
  const hora = forzarHora ?? h0;
  if (!HORAS.includes(hora)) return { estado: 'fuera-de-hora', hora };
  // En una prueba manual sin tarjeta del día, sale un aviso de prueba para comprobar que llega.
  const t = tarjeta(fecha) || (forzarHora != null ? { titulo: 'Aviso de prueba: ya te llegan los avisos de unicordis' } : null);
  if (!t) return { estado: 'sin-tarjeta', fecha };
  // Evita mandar dos veces el mismo aviso si GitHub repite la tarea. Las pruebas manuales no cuentan.
  if (forzarHora == null) {
    try { await db.doc(`envios/${fecha}-${String(hora).padStart(2, '0')}`).create({ en: new Date() }); }
    catch (e) { if (e.code === 6 || /already exists/i.test(e.message)) return { estado: 'ya-enviado', fecha, hora }; throw e; }
  }
  const snap = await db.collection('avisos').where('hora', '==', hora).get();
  const tokens = snap.docs.map((d) => d.id);
  let enviados = 0, fallidos = 0, borrados = 0;
  const base = mensaje(t);
  for (let i = 0; i < tokens.length; i += 500) {
    const lote = tokens.slice(i, i + 500);
    const r = await messaging.sendEachForMulticast({ ...base, tokens: lote });
    enviados += r.successCount; fallidos += r.failureCount;
    const malos = [];
    r.responses.forEach((x, j) => { if (!x.success && INVALIDOS.has(x.error?.code)) malos.push(lote[j]); });
    for (const m of malos) { await db.doc(`avisos/${m}`).delete(); borrados++; }
  }
  return { estado: 'ok', fecha, hora, suscritos: tokens.length, enviados, fallidos, borrados };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const { getMessaging } = await import('firebase-admin/messaging');
  const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');
  if (!sa.project_id) { console.log('Falta el secreto FIREBASE_SERVICE_ACCOUNT: no se envía nada.'); process.exit(0); }
  const app = initializeApp({ credential: cert(sa) });
  const forzar = process.env.HORA_PRUEBA ? Number(process.env.HORA_PRUEBA) : null;
  const r = await enviar({ db: getFirestore(app), messaging: getMessaging(app), forzarHora: forzar });
  console.log(JSON.stringify(r));
}
