// Lógica pura (sin Firebase ni pantalla): estados, colores, fechas y avances.

/** Estados de un vano, en el orden del trabajo. */
export const ESTADOS = [
  { id: 'Pendiente Certificacion', corto: 'Pendiente', grupo: 'pendiente', color: '#8A9690', fondo: '#FFFFFF' },
  { id: 'Poda Preventiva', corto: 'Preventiva', grupo: 'podado', color: '#2E7D32', fondo: '#E8F3E9' },
  { id: 'Poda Cerca', corto: 'Cerca', grupo: 'podado', color: '#B7791F', fondo: '#FFF4D6' },
  { id: 'Poda Muy Cerca', corto: 'Muy cerca', grupo: 'podado', color: '#C62828', fondo: '#FDE8E7' },
  { id: 'Poda en Altura', corto: 'En altura', grupo: 'podado', color: '#6A1B9A', fondo: '#F3E8F8' },
  // vegetación por encima del hilo de guardia
  { id: 'Poda por Encima HdG', corto: 'Encima HdG', grupo: 'podado', color: '#9F1239', fondo: '#FFE4EC' },
  { id: 'Restos de Poda', corto: 'Restos', grupo: 'restos', color: '#C2410C', fondo: '#FFEDE3' },
  // limpieza leve que pide el inspector al ir a certificar una poda
  { id: 'Limpieza de Traza', corto: 'Limpieza traza', grupo: 'restos', color: '#0F766E', fondo: '#DDF3EF' },
  // la empresa terminó el vano y falta que el inspector lo certifique
  { id: 'Realizado', corto: 'Realizado', grupo: 'realizado', color: '#0E7490', fondo: '#E0F2F7' },
  { id: 'Certificado', corto: 'Certificado', grupo: 'certificado', color: '#1D4ED8', fondo: '#E3ECFD' }
];
export const PENDIENTE = ESTADOS[0].id;
export const CERTIFICADO = 'Certificado';
const POR_ID = Object.fromEntries(ESTADOS.map(e => [e.id, e]));

export function infoEstado(id) {
  return POR_ID[id] || POR_ID[PENDIENTE];
}

/** Poda peligrosa: se muestra primero en el inicio. */
export const PELIGROSOS = ['Poda Cerca', 'Poda Muy Cerca', 'Poda en Altura', 'Poda por Encima HdG'];
export function esPeligroso(v) { return PELIGROSOS.includes(infoEstado(v && v.estado).id); }

/** Renglón de ubicación para el mensaje (link a Google Maps). */
export function textoUbicacion(u) {
  if (!u || u.lat == null) return 'Ubicación: no disponible';
  return `Ubicación: https://maps.google.com/?q=${u.lat.toFixed(6)},${u.lng.toFixed(6)}${u.acc ? ` (±${Math.round(u.acc)} m)` : ''}`;
}

/** Filtros de la vista de tramo: todos, uno por estado y la poda peligrosa. */
export const FILTROS = [
  { id: 'todos', texto: 'Todos', pasa: () => true },
  ...ESTADOS.map(e => ({ id: e.id, texto: e.corto, color: e.color, pasa: v => infoEstado(v.estado).id === e.id })),
  { id: 'peligrosa', texto: '⚠ Peligrosa', pasa: esPeligroso }
];

/**
 * Orden de los tramos dentro de una zona: por prioridad (columna PRIORIDAD de Control de Tramos,
 * 1 = la más urgente) y, a igual prioridad o sin prioridad cargada, por número de tramo.
 * Los tramos sin prioridad van al final.
 */
export function porPrioridad(a, b) {
  const pa = a.prioridad > 0 ? a.prioridad : Infinity;
  const pb = b.prioridad > 0 ? b.prioridad : Infinity;
  return (pa === pb ? 0 : pa - pb) || (a.tramo || 0) - (b.tramo || 0);
}

/** Vanos con poda peligrosa de una lista de tramos, agrupados por tramo (solo poda), por zona y prioridad. */
export function peligrososDe(tramos) {
  return tramos.filter(t => !esLimpieza(t))
    .sort((a, b) => String(a.zona || '').localeCompare(String(b.zona || ''), 'es') || porPrioridad(a, b))
    .map(t => ({ t, vanos: vanosDeTramo(t).filter(esPeligroso) })).filter(x => x.vanos.length);
}

/** Mensaje de WhatsApp para avisar un cambio de estado: zona y tramo, abajo la línea. */
export function mensajeWpp({ tramo, vanos, estado, empresa }) {
  const lista = vanos.map(v => v.v).join(', ');
  const titulo = esLimpieza(tramo) ? '*EPEC · Limpieza de traza en LAT*' : '*EPEC · Poda en LAT*';
  const est = esLimpieza(tramo) ? aspectoVano(tramo, { estado }).largo : estado;
  return [
    titulo,
    `${tramo.zona ? tramo.zona + ' · ' : ''}Tramo ${tramo.tramoTxt || tramo.tramo}`,
    `Línea: ${tramo.linea}`,
    `Vano${vanos.length === 1 ? '' : 's'}: ${lista}`,
    `Estado: *${est}*`,
    empresa ? `Empresa: ${empresa}` : ''
  ].filter(Boolean).join('\n');
}

// ---------------- Categorías: Poda (Hoja 1) y Limpieza de traza (Hoja 2) ----------------

export const CATEGORIAS = [
  { id: 'poda', texto: 'Poda' },
  { id: 'limpieza', texto: 'Limpieza de traza' }
];
export function categoriaDe(t) { return t && t.categoria === 'limpieza' ? 'limpieza' : 'poda'; }
export function esLimpieza(t) { return categoriaDe(t) === 'limpieza'; }

/**
 * Limpieza de traza: un vano puede tener varias observaciones a la vez o estar Certificado.
 * En la base y en la Hoja 2 se guardan separadas por coma y en este orden ("Desviado, Angosto").
 */
export const OBS_LIMPIEZA = [
  { id: 'Desviado', texto: 'Desviado', corto: 'Desviado', color: '#B45309', fondo: '#FFF3DB' },
  { id: 'Angosto', texto: 'Angosto', corto: 'Angosto', color: '#C62828', fondo: '#FDE8E7' },
  { id: 'Restos de Limpieza', texto: 'Restos de limpieza', corto: 'Restos', color: '#9A3412', fondo: '#FFEDE3' },
  { id: 'Vegetacion Lateral', texto: 'Vegetación lateral', corto: 'Veg. lateral', color: '#4D7C0F', fondo: '#EEF7DC' }
];
const PEND_LT = { id: PENDIENTE_ID(), texto: 'Pendiente', corto: 'Pendiente', color: '#8A9690', fondo: '#FFFFFF' };
const CERT_LT = { id: 'Certificado', texto: 'Certificado', corto: 'Certificado', color: '#1D4ED8', fondo: '#E3ECFD' };
function PENDIENTE_ID() { return 'Pendiente Certificacion'; }

/** Estado de un vano de limpieza: { cert, obs: [ids] }. */
export function leerLimpieza(estado) {
  const t = normalizar(estado);
  if (t.includes('certificado')) return { cert: true, obs: [] };
  const partes = t.split(/\s*[,;/+]\s*/);
  return { cert: false, obs: OBS_LIMPIEZA.filter(o => partes.includes(normalizar(o.id))).map(o => o.id) };
}
/** Texto a guardar para un conjunto de observaciones (vacío = Pendiente). */
export function textoLimpieza(obs) {
  const ids = OBS_LIMPIEZA.filter(o => (obs || []).includes(o.id)).map(o => o.id);
  return ids.length ? ids.join(', ') : PENDIENTE_ID();
}
export function infoObs(id) { return OBS_LIMPIEZA.find(o => o.id === id) || null; }

/** Cómo se ve un vano en la grilla (poda o limpieza). */
export function aspectoVano(t, v) {
  if (!esLimpieza(t)) { const e = infoEstado(v.estado); return { color: e.color, fondo: e.fondo, texto: e.corto, largo: e.id, cert: e.id === CERTIFICADO }; }
  const l = leerLimpieza(v.estado);
  if (l.cert) return { color: CERT_LT.color, fondo: CERT_LT.fondo, texto: 'Certificado', largo: 'Certificado', cert: true };
  if (!l.obs.length) return { color: PEND_LT.color, fondo: PEND_LT.fondo, texto: 'Pendiente', largo: 'Pendiente', cert: false };
  const p = infoObs(l.obs[0]);
  return { color: p.color, fondo: p.fondo, texto: l.obs.map(o => infoObs(o).corto).join(' · '), largo: l.obs.map(o => infoObs(o).texto).join(', '), cert: false };
}

/** Estados para la leyenda y los filtros, según la categoría del tramo. */
export function estadosDe(t) {
  if (!esLimpieza(t)) return ESTADOS.map(e => ({ id: e.id, corto: e.corto, color: e.color, pasa: v => infoEstado(v.estado).id === e.id }));
  return [
    { id: PEND_LT.id, corto: 'Pendiente', color: PEND_LT.color, pasa: v => { const l = leerLimpieza(v.estado); return !l.cert && !l.obs.length; } },
    ...OBS_LIMPIEZA.map(o => ({ id: o.id, corto: o.texto, color: o.color, pasa: v => leerLimpieza(v.estado).obs.includes(o.id) })),
    { id: 'Certificado', corto: 'Certificado', color: CERT_LT.color, pasa: v => leerLimpieza(v.estado).cert }
  ];
}

/** Filtros de la vista de tramo según la categoría. */
export function filtrosDe(t) {
  if (!esLimpieza(t)) return FILTROS;
  return [{ id: 'todos', texto: 'Todos', pasa: () => true }, ...estadosDe(t).map(e => ({ id: e.id, texto: e.corto, color: e.color, pasa: e.pasa }))];
}

/** Vanos activos de un tramo, en el orden de la Hoja 1. */
export function vanosDeTramo(tramo) {
  return Object.entries((tramo && tramo.vanos) || {})
    .filter(([, v]) => v && v.activo !== false)
    .map(([clave, v]) => ({ clave, ...v }))
    .sort((a, b) => (a.o || 0) - (b.o || 0));
}

/**
 * Cantidad de vanos por estado y avance de certificación.
 * barra: tramos de la barra de color [{ id, color, n }] (en limpieza: con observaciones y certificados).
 */
export function avanceTramo(tramo) {
  const vanos = vanosDeTramo(tramo);
  const estados = estadosDe(tramo);
  const porEstado = Object.fromEntries(estados.map(e => [e.id, 0]));
  let ultima = '';
  for (const v of vanos) {
    for (const e of estados) if (e.pasa(v)) porEstado[e.id]++;
    if (v.fecha && v.fecha > ultima) ultima = v.fecha;
  }
  const total = vanos.length;
  const cert = porEstado[CERTIFICADO] || 0;
  const barra = esLimpieza(tramo)
    ? [{ id: 'obs', color: '#B45309', n: total - cert - porEstado[PENDIENTE_ID()] }, { id: CERTIFICADO, color: CERT_LT.color, n: cert }]
    : ESTADOS.filter(e => e.grupo !== 'pendiente').map(e => ({ id: e.id, color: e.color, n: porEstado[e.id] }));
  return { total, porEstado, cert, pct: total ? Math.round(cert / total * 100) : 0, ultima, barra };
}

export function sumarAvances(avances) {
  const porEstado = {}, barra = {};
  let total = 0, ultima = '', cert = 0;
  for (const a of avances) {
    total += a.total; cert += a.cert;
    for (const k of Object.keys(a.porEstado)) porEstado[k] = (porEstado[k] || 0) + a.porEstado[k];
    for (const b of a.barra || []) { barra[b.id] = barra[b.id] || { ...b, n: 0 }; barra[b.id].n += b.n; }
    if (a.ultima > ultima) ultima = a.ultima;
  }
  return { total, porEstado, cert, pct: total ? Math.round(cert / total * 100) : 0, ultima, barra: Object.values(barra) };
}

/** Agrupa los tramos por zona, ordenados por prioridad (y después por número de tramo). */
export function zonasDe(tramos) {
  const zonas = {};
  for (const t of tramos) {
    (zonas[t.zona] = zonas[t.zona] || []).push(t);
  }
  return Object.keys(zonas).sort((a, b) => a.localeCompare(b, 'es')).map(nombre => ({
    nombre,
    id: idZona(nombre),
    tramos: zonas[nombre].sort(porPrioridad)
  }));
}

export function idZona(nombre) {
  return String(nombre || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** Texto para buscar sin importar acentos ni mayúsculas. */
export function normalizar(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Fecha local de Argentina como 'AAAA-MM-DD'. */
export function hoyISO(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(d);
}

/** 'AAAA-MM-DD' -> 'DD/MM/AAAA' */
export function fechaAR(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).split('-');
  return d && m && y ? `${d}/${m}/${y}` : String(iso);
}

/** Teléfono para un enlace tel: (deja solo dígitos y +). */
export function telefono(t) {
  return String(t || '').replace(/[^\d+]/g, '');
}

// ---------------- Accesos (alta, edición y baja desde la app) ----------------

/** Campos de un acceso, en el orden de la hoja Accesos (sin la línea). */
export const CAMPOS_ACCESO = [
  { k: 'desde', t: 'Vano desde', corto: true }, { k: 'hasta', t: 'Vano hasta', corto: true },
  { k: 'candado', t: 'Candado', corto: true }, { k: 'campo', t: 'Campo' },
  { k: 'dueno', t: 'Dueño' }, { k: 'telDueno', t: 'Celular del dueño', tel: true },
  { k: 'encargado', t: 'Encargado' }, { k: 'telEncargado', t: 'Celular del encargado', tel: true },
  { k: 'extra', t: 'Extra / indicaciones', largo: true },
  { k: 'zonaPoda', t: 'Zona poda' }, { k: 'privado', t: 'Privado (empresa)' }
];

/**
 * Accesos de una línea con los cambios hechos en la app que todavía no pasaron a la planilla.
 * Cada acceso trae _pend: 'alta' | 'edicion' | 'baja' si tiene un cambio pendiente.
 */
export function accesosConCambios(linea, lineaId, pendientes) {
  const lista = ((linea && linea.accesos) || []).map(a => ({ ...a }));
  const propios = (pendientes || []).filter(p => String(p.lineaId) === String(lineaId))
    .sort((a, b) => String(a.creado || '').localeCompare(String(b.creado || '')));
  for (const p of propios) {
    const i = lista.findIndex(a => a.id && a.id === p.accesoId);
    if (p.op === 'baja') { if (i >= 0) lista[i] = { ...lista[i], _pend: 'baja' }; continue; }
    const datos = { ...(p.datos || {}), id: p.accesoId };
    if (i >= 0) lista[i] = { ...lista[i], ...datos, _pend: lista[i]._pend === 'alta' ? 'alta' : 'edicion' };
    else lista.push({ ...datos, _pend: 'alta' });
  }
  return lista;
}

/** Interpreta la ubicación: coordenadas "lat,lng" o un link (de Google Maps u otro). */
export function leerUbicacion(s) {
  const t = String(s || '').trim();
  if (!t) return null;
  const m = t.match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/);
  if (m) {
    const lat = Number(m[1]), lng = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  if (/^https?:\/\//i.test(t)) return { url: t };
  return { invalida: true };
}

/** Link para abrir el recorrido hasta el acceso en Google Maps. */
export function linkComoLlegar(s) {
  const u = leerUbicacion(s);
  if (!u || u.invalida) return '';
  return u.url || `https://www.google.com/maps/dir/?api=1&destination=${u.lat},${u.lng}`;
}

/** Valor más repetido (para proponer la zona de poda de un acceso nuevo). */
export function masRepetido(valores) {
  const c = {};
  let mejor = '', n = 0;
  for (const v of valores) { if (!v) continue; c[v] = (c[v] || 0) + 1; if (c[v] > n) { n = c[v]; mejor = v; } }
  return mejor;
}

/** ID para un acceso nuevo (el mismo formato que pone la planilla). */
export function nuevoIdAcceso() {
  const b = new Uint8Array(8); crypto.getRandomValues(b);
  return 'A' + Array.from(b, x => x.toString(16).padStart(2, '0')).join('').slice(0, 11);
}
