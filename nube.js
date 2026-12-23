/* unicordis: espacio de cada grupo en la nube (Firebase).
   Si contenido/config.json no trae "firebase", este archivo no se carga y la app funciona solo en el celular.
   - Integrantes: entran sin correo (cuenta anónima) con el código del grupo y un apodo.
   - Encargados: entran con Google y un código de encargado.
   - Administrador: crea grupos y códigos de encargado.
   - Progreso: cada persona solo ve el suyo. Las respuestas escritas nunca se suben. */

export const VERSION_SDK = '12.19.0';
export async function cargarKit(base = `https://www.gstatic.com/firebasejs/${VERSION_SDK}/`) {
  const [a, b, c] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')]);
  return { ...a, ...b, ...c };
}

const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function codigoNuevo(n = 6) {
  const r = new Uint32Array(n); crypto.getRandomValues(r);
  return [...r].map((x) => LETRAS[x % LETRAS.length]).join('');
}
export const limpiarCodigo = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function crearNube(config, k, op = {}) {
  const app = k.initializeApp(config, op.nombreApp || '[DEFAULT]');
  const auth = k.getAuth(app);
  let db;
  try { db = op.emulador ? k.getFirestore(app) : k.initializeFirestore(app, { localCache: k.persistentLocalCache({ tabManager: k.persistentMultipleTabManager() }) }); }
  catch { db = k.getFirestore(app); }
  if (op.emulador) {
    k.connectAuthEmulator(auth, `http://${op.emulador}:9099`, { disableWarnings: true });
    k.connectFirestoreEmulator(db, op.emulador, 8080);
  }
  const d = (...p) => k.doc(db, ...p);
  const col = (...p) => k.collection(db, ...p);
  const ahora = () => new Date().toISOString();
  const yo = () => auth.currentUser;
  const proveedorGoogle = () => { const p = new k.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return p; };

  const listo = new Promise((res) => { const fin = k.onAuthStateChanged(auth, (u) => { fin(); res(u); }); });

  async function asegurarSesion() {
    await listo;
    if (!yo()) await k.signInAnonymously(auth);
    return yo();
  }
  // Entra con Google. Si ya había una sesión anónima, la conserva (mismo progreso) vinculándola.
  async function entrarConGoogle() {
    await listo;
    const u = yo();
    if (op.credencialGoogle) { // solo para pruebas
      const cred = op.credencialGoogle();
      if (u?.isAnonymous) { try { await k.linkWithCredential(u, cred); return { usuario: yo(), cambio: false }; } catch (e) { if (e.code !== 'auth/credential-already-in-use') throw e; } }
      await k.signInWithCredential(auth, cred); return { usuario: yo(), cambio: !!u && u.uid !== yo().uid };
    }
    if (u?.isAnonymous) {
      try { await k.linkWithPopup(u, proveedorGoogle()); return { usuario: yo(), cambio: false }; }
      catch (e) {
        if (e.code !== 'auth/credential-already-in-use') throw e;
        const cred = k.GoogleAuthProvider.credentialFromError(e);
        await k.signInWithCredential(auth, cred); return { usuario: yo(), cambio: true };
      }
    }
    await k.signInWithPopup(auth, proveedorGoogle());
    return { usuario: yo(), cambio: !!u && u.uid !== yo().uid };
  }
  async function salir() { await k.signOut(auth); }

  /* ---------- progreso personal ---------- */
  async function bajarPerfil() {
    const u = await asegurarSesion();
    const s = await k.getDoc(d('usuarios', u.uid));
    return s.exists() ? s.data() : null;
  }
  async function subirProgreso(progreso) {
    const u = await asegurarSesion();
    await k.setDoc(d('usuarios', u.uid), { progreso, actualizado: ahora() }, { merge: true });
  }
  async function guardarGrupoEnPerfil(grupo) {
    const u = yo(); if (!u) return;
    await k.setDoc(d('usuarios', u.uid), { grupo }, { merge: true });
  }

  /* ---------- grupo ---------- */
  async function grupoDeCodigo(codigo) {
    await asegurarSesion();
    const s = await k.getDoc(d('codigos', limpiarCodigo(codigo)));
    return s.exists() ? s.data().grupo : null;
  }
  async function unirme(codigo, apodo, aviso = '') {
    const u = await asegurarSesion();
    const c = limpiarCodigo(codigo);
    const g = await grupoDeCodigo(c);
    if (!g) { const e = new Error('Ese código no corresponde a ningún grupo'); e.code = 'codigo'; throw e; }
    const ref = d('grupos', g, 'miembros', u.uid);
    const ya = await k.getDoc(ref).catch(() => null);
    if (ya?.exists()) await k.updateDoc(ref, { apodo: apodo.trim().slice(0, 30) });
    else await k.setDoc(ref, { apodo: apodo.trim().slice(0, 30), codigo: c, desde: ahora(), acepto: `${aviso}|${ahora()}` });
    const info = (await k.getDoc(d('grupos', g))).data();
    const grupo = { id: g, nombre: info.nombre, rol: 'miembro', apodo: apodo.trim().slice(0, 30) };
    await guardarGrupoEnPerfil(grupo);
    return grupo;
  }
  async function serEncargado(codigoEnc, nombre, aviso = '') {
    const { usuario } = await entrarConGoogle();
    const c = limpiarCodigo(codigoEnc);
    const s = await k.getDoc(d('codigosEncargado', c));
    if (!s.exists()) { const e = new Error('Ese código de encargado no es válido'); e.code = 'codigo'; throw e; }
    const g = s.data().grupo;
    const nom = (nombre || usuario.displayName || 'Encargado').trim().slice(0, 60);
    const ref = d('grupos', g, 'encargados', usuario.uid);
    const ya = await k.getDoc(ref).catch(() => null);
    if (!ya?.exists()) await k.setDoc(ref, { nombre: nom, codigo: c, desde: ahora(), acepto: `${aviso}|${ahora()}` });
    const info = (await k.getDoc(d('grupos', g))).data();
    const grupo = { id: g, nombre: info.nombre, rol: 'encargado', apodo: nom };
    await guardarGrupoEnPerfil(grupo);
    return grupo;
  }
  // Comprueba que la persona sigue en el grupo y trae su nombre actual.
  async function comprobarGrupo(grupo) {
    if (!grupo?.id) return null;
    const u = await asegurarSesion();
    const sub = grupo.rol === 'encargado' ? 'encargados' : 'miembros';
    const m = await k.getDoc(d('grupos', grupo.id, sub, u.uid));
    if (!m.exists()) return null;
    const info = (await k.getDoc(d('grupos', grupo.id))).data();
    const md = m.data();
    const r = { ...grupo, nombre: info.nombre, apodo: md.apodo || md.nombre || grupo.apodo };
    r.codigo = info.codigo || grupo.codigo;
    return r;
  }
  async function salirDelGrupo(grupo) {
    const u = yo(); if (!u || !grupo?.id) return;
    const sub = grupo.rol === 'encargado' ? 'encargados' : 'miembros';
    await k.deleteDoc(d('grupos', grupo.id, sub, u.uid)).catch(() => {});
    await k.deleteDoc(d('usuarios', u.uid)).catch(() => {}); // al salir se borra lo guardado en la nube
  }

  const ordenar = (arr, campo) => arr.sort((a, b) => String(a[campo] || '').localeCompare(String(b[campo] || '')));
  async function avisos(g) {
    const s = await k.getDocs(col('grupos', g, 'avisos'));
    const hoy = ahora().slice(0, 10);
    return ordenar(s.docs.map((x) => ({ id: x.id, ...x.data() })), 'fecha').reverse().filter((a) => !a.hasta || a.hasta >= hoy);
  }
  async function agenda(g) {
    const s = await k.getDocs(col('grupos', g, 'agenda'));
    return ordenar(s.docs.map((x) => ({ id: x.id, ...x.data() })), 'fecha');
  }
  async function publicarAviso(g, texto, hasta, autor) {
    const datos = { texto: texto.trim().slice(0, 500), fecha: ahora(), autor: (autor || '').slice(0, 60) };
    if (hasta) datos.hasta = hasta;
    await k.addDoc(col('grupos', g, 'avisos'), datos);
  }
  async function cambiarApodo(g, apodo) { await k.updateDoc(d('grupos', g, 'miembros', yo().uid), { apodo: apodo.trim().slice(0, 30) }); }
  const borrarAviso = (g, id) => k.deleteDoc(d('grupos', g, 'avisos', id));
  async function guardarEvento(g, e) {
    const datos = { titulo: e.titulo.trim().slice(0, 80), fecha: e.fecha };
    ['hora', 'lugar', 'detalle'].forEach((c) => { if (e[c]) datos[c] = String(e[c]).trim().slice(0, 200); });
    if (e.id) await k.setDoc(d('grupos', g, 'agenda', e.id), datos); else await k.addDoc(col('grupos', g, 'agenda'), datos);
  }
  const borrarEvento = (g, id) => k.deleteDoc(d('grupos', g, 'agenda', id));
  async function integrantes(g) {
    const [m, e] = await Promise.all([k.getDocs(col('grupos', g, 'miembros')), k.getDocs(col('grupos', g, 'encargados'))]);
    return { miembros: ordenar(m.docs.map((x) => x.data()), 'apodo').map((x) => x.apodo), encargados: e.docs.map((x) => x.data().nombre) };
  }
  async function cambiarNombre(g, nombre) { await k.updateDoc(d('grupos', g), { nombre: nombre.trim().slice(0, 60) }); }
  // Cambia el código de integrantes: el anterior deja de servir para entrar (quien ya entró sigue).
  async function cambiarCodigo(g) {
    const info = (await k.getDoc(d('grupos', g))).data();
    const nuevo = codigoNuevo();
    const b = k.writeBatch(db);
    b.set(d('codigos', nuevo), { grupo: g });
    b.update(d('grupos', g), { codigo: nuevo });
    if (info.codigo) b.delete(d('codigos', info.codigo));
    await b.commit();
    return nuevo;
  }

  /* ---------- administrador ---------- */
  async function soyAdmin() {
    const u = yo(); if (!u || u.isAnonymous) return false;
    try { await k.getDocs(k.query(col('grupos'), k.limit(1))); return true; } catch { return false; }
  }
  async function crearGrupo(nombre) {
    const ref = k.doc(col('grupos'));
    const codigo = codigoNuevo(), enc = 'E' + codigoNuevo(7);
    const b = k.writeBatch(db);
    b.set(ref, { nombre: nombre.trim().slice(0, 60), codigo, creado: ahora() });
    b.set(d('codigos', codigo), { grupo: ref.id });
    b.set(d('codigosEncargado', enc), { grupo: ref.id });
    await b.commit();
    return { id: ref.id, nombre: nombre.trim(), codigo, codigoEncargado: enc };
  }
  async function listarGrupos() {
    const s = await k.getDocs(col('grupos'));
    return ordenar(s.docs.map((x) => ({ id: x.id, ...x.data() })), 'nombre');
  }
  async function nuevoCodigoEncargado(g) {
    const enc = 'E' + codigoNuevo(7);
    await k.setDoc(d('codigosEncargado', enc), { grupo: g });
    return enc;
  }

  return {
    listo, yo, asegurarSesion, entrarConGoogle, salir,
    bajarPerfil, subirProgreso, guardarGrupoEnPerfil,
    grupoDeCodigo, unirme, serEncargado, cambiarApodo, comprobarGrupo, salirDelGrupo,
    avisos, agenda, publicarAviso, borrarAviso, guardarEvento, borrarEvento, integrantes, cambiarNombre, cambiarCodigo,
    soyAdmin, crearGrupo, listarGrupos, nuevoCodigoEncargado,
  };
}
