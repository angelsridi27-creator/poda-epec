// Acceso a Firebase: autenticación y base de datos (Firestore) con modo sin conexión.
import { initializeApp } from 'firebase/app';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, updatePassword
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, getDoc, setDoc, updateDoc, deleteField, onSnapshot, collection, writeBatch, serverTimestamp, query, where
} from 'firebase/firestore';
import { firebaseConfig, CORREO_ADMIN, DOMINIO_USUARIOS } from './config.js';
import { hoyISO } from './logica.js';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});

// ---------------- Autenticación ----------------

export function correoDeUsuario(usuario) {
  const u = String(usuario || '').trim().toLowerCase();
  return u.includes('@') ? u : `${u}@${DOMINIO_USUARIOS}`;
}

export function ingresar(usuario, clave) {
  return signInWithEmailAndPassword(auth, correoDeUsuario(usuario), clave);
}

export function salir() { return signOut(auth); }

export function alCambiarSesion(cb) { return onAuthStateChanged(auth, cb); }

export function cambiarMiClave(nueva) { return updatePassword(auth.currentUser, nueva); }

/** Perfil del usuario: rol (inspector / supervisor), nombre. */
export async function obtenerPerfil(user) {
  let datos = null;
  try {
    const snap = await getDoc(doc(db, 'usuarios', user.uid));
    if (snap.exists()) datos = snap.data();
  } catch (e) {
    console.warn('No se pudo leer el perfil', e);
  }
  const esAdmin = (user.email || '').toLowerCase() === CORREO_ADMIN;
  if (!datos && esAdmin) datos = { nombre: 'Supervisor', usuario: user.email, rol: 'supervisor', activo: true };
  if (!datos) return null;
  if (esAdmin) datos.rol = 'supervisor';
  return { uid: user.uid, email: user.email, ...datos };
}

/** Mi propio perfil en vivo: si el administrador me saca el acceso, se aplica al instante. */
export function escucharMiPerfil(uid, cb) {
  return onSnapshot(doc(db, 'usuarios', uid), s => cb(s.exists() ? s.data() : null), () => {});
}

// ---------------- Datos de poda ----------------

/**
 * Todos los tramos (38 documentos, unos 600 KB). Se escuchan completos para que la app
 * tenga todo guardado en el teléfono y funcione sin señal en cualquier tramo.
 * cb(tramos, { desdeCache, pendientes })
 */
export function escucharTramos(cb, onError) {
  return onSnapshot(collection(db, 'poda_tramos'), { includeMetadataChanges: true }, s => {
    cb(s.docs.map(d => ({ id: d.id, ...d.data(), _pendiente: d.metadata.hasPendingWrites })), {
      desdeCache: s.metadata.fromCache,
      pendientes: s.metadata.hasPendingWrites
    });
  }, onError);
}

/**
 * Empresa privada (solo consulta): sus vanos, del documento que arma la sincronización de APP_Poda
 * (poda_empresas/<empresaId>). Se devuelven con la misma forma que poda_tramos.
 */
export function escucharEmpresa(empresaId, cb, onError) {
  return onSnapshot(doc(db, 'poda_empresas', empresaId), { includeMetadataChanges: true }, s => {
    const d = s.exists() ? s.data() : {};
    let lista = [];
    try { lista = JSON.parse(d.tramos || '[]'); } catch (e) { lista = []; }
    const tramos = lista.map(t => ({
      id: t.id, zona: t.zona, tramo: t.tramo, tramoTxt: t.tramoTxt, linea: t.linea, categoria: t.categoria,
      prioridad: t.prioridad || 0, lineaId: '',
      vanos: Object.fromEntries((t.v || []).map(([k, v, o, estado, fecha]) => [k, { v, o, estado, fecha, empresa: d.empresa || '', activo: true }]))
    }));
    const act = d.actualizado && d.actualizado.toDate ? d.actualizado.toDate() : null;
    cb(tramos, { desdeCache: s.metadata.fromCache, pendientes: false, actualizado: act, empresa: d.empresa || '' });
  }, onError);
}

/** Líneas: accesos, link de la OT y empresas privadas. */
export function escucharLineas(cb, onError) {
  return onSnapshot(collection(db, 'lineas'), s => {
    cb(Object.fromEntries(s.docs.map(d => [d.id, { id: d.id, ...d.data() }])));
  }, onError);
}

/** Cambios de accesos hechos en la app que todavía no pasaron a la planilla. */
export function escucharAccesosPendientes(cb, onError) {
  return onSnapshot(query(collection(db, 'poda_accesos'), where('estado', '==', 'pendiente')),
    s => cb(s.docs.map(d => ({ _id: d.id, ...d.data() }))), onError);
}

/**
 * Alta, edición o baja de un acceso. Queda pendiente hasta que la sincronización lo pasa a la
 * hoja Accesos. No se espera al servidor: sin señal queda en cola y se envía sola.
 */
export function guardarAcceso(op, { accesoId, lineaId, lineaNombre, datos }, perfil) {
  const ref = doc(collection(db, 'poda_accesos'));
  return setDoc(ref, {
    op, accesoId, lineaId: String(lineaId || ''), lineaNombre: lineaNombre || '',
    datos: datos || {}, estado: 'pendiente',
    por: auth.currentUser.uid, porNombre: (perfil && (perfil.nombre || perfil.usuario)) || '',
    creado: new Date().toISOString(), ts: serverTimestamp()
  });
}

/**
 * Cambia el estado de varios vanos de un tramo.
 * No se espera la respuesta del servidor: sin señal queda en cola y se envía sola.
 * Cada cambio queda además en el historial.
 */
export function cambiarEstados(tramo, claves, estado, perfil) {
  const fecha = hoyISO();
  const ref = doc(db, 'poda_tramos', tramo.id);
  const cambios = { actualizado: serverTimestamp() };
  const historial = [];
  for (const k of claves) {
    const v = (tramo.vanos || {})[k];
    if (!v) continue;
    cambios[`vanos.${k}.estado`] = estado;
    cambios[`vanos.${k}.fecha`] = fecha;
    cambios[`vanos.${k}.por`] = perfil.uid;
    cambios[`vanos.${k}.porNombre`] = perfil.nombre || '';
    cambios[`vanos.${k}.ts`] = serverTimestamp();
    historial.push({
      tramoId: tramo.id, zona: tramo.zona || '', tramo: tramo.tramo || 0, linea: tramo.linea || '',
      lineaId: tramo.lineaId || '', clave: k, vano: v.v || '', de: v.estado || '', a: estado,
      fecha, por: perfil.uid, porNombre: perfil.nombre || '', ts: serverTimestamp()
    });
  }
  const lotes = [];
  let b = writeBatch(db);
  b.update(ref, cambios);
  let n = 1;
  for (const h of historial) {
    if (n >= 450) { lotes.push(b); b = writeBatch(db); n = 0; }
    b.set(doc(collection(db, 'poda_historial')), h);
    n++;
  }
  lotes.push(b);
  return Promise.all(lotes.map(l => l.commit()));
}

// ---------------- Check list por zona ----------------
// Colección poda_checklist:
//   lista            items.{id} = { t: texto, o: orden, por, porNombre, cuando }  (el mismo para todas las zonas)
//   zona_<idZona>    marcas.{id} = { ok, por, porNombre, cuando }                 (lo tildado en cada zona)
// No se espera al servidor: sin señal queda en cola y se envía sola.

const refLista = () => doc(db, 'poda_checklist', 'lista');
const quien = perfil => ({
  por: auth.currentUser.uid,
  porNombre: (perfil && (perfil.nombre || perfil.usuario)) || '',
  cuando: new Date().toISOString()
});

/** cb({ items: [{ id, t, ... }] en orden, zonas: { idZona: { itemId: marca } } }) */
export function escucharChecklist(cb, onError) {
  return onSnapshot(collection(db, 'poda_checklist'), s => {
    const out = { items: [], zonas: {} };
    s.docs.forEach(d => {
      const x = d.data();
      if (d.id === 'lista') {
        out.items = Object.entries(x.items || {}).map(([id, v]) => ({ id, ...v }))
          .sort((a, b) => (a.o || 0) - (b.o || 0));
      } else if (d.id.startsWith('zona_')) out.zonas[d.id.slice(5)] = x.marcas || {};
    });
    cb(out);
  }, onError);
}

export function agregarItemCheck(texto, perfil) {
  const id = 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return setDoc(refLista(), {
    items: { [id]: { t: texto, o: Date.now(), ...quien(perfil) } },
    actualizado: serverTimestamp()
  }, { merge: true });
}

export function borrarItemCheck(id) {
  return updateDoc(refLista(), { [`items.${id}`]: deleteField(), actualizado: serverTimestamp() });
}

export function marcarCheck(zonaId, zonaNombre, itemId, ok, perfil) {
  return setDoc(doc(db, 'poda_checklist', 'zona_' + zonaId), {
    zona: zonaNombre,
    marcas: { [itemId]: { ok: !!ok, ...quien(perfil) } },
    actualizado: serverTimestamp()
  }, { merge: true });
}
