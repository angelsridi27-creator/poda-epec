// Interfaz de la app de certificación de poda (celular y PC).
import * as db from './db.js';
import {
  ESTADOS, FILTROS, CERTIFICADO, infoEstado, vanosDeTramo, avanceTramo, sumarAvances,
  zonasDe, normalizar, fechaAR, telefono, peligrososDe, mensajeWpp, hoyISO,
  CATEGORIAS, categoriaDe, esLimpieza, filtrosDe, estadosDe, aspectoVano, leerLimpieza, textoLimpieza,
  OBS_LIMPIEZA, textoUbicacion,
  CAMPOS_ACCESO, accesosConCambios, leerUbicacion, linkComoLlegar, masRepetido, nuevoIdAcceso
} from './logica.js';
import { VERSION_APP, CORREO_ADMIN } from './config.js';
import * as fotos from './fotos.js';
import { generarPDF, detalleSugerido, nombreArchivo } from './certificado.js';

// ---------------- Estado y utilidades ----------------

const S = {
  user: null, perfil: null,
  tramos: {}, lista: [], meta: { desdeCache: true, pendientes: false }, cargado: false, errorDatos: null,
  lineas: {}, accPend: [], accForm: null,
  subs: [],
  busqueda: '', filtro: 'todos', filtroAlAbrir: null, wpp: null, obsSel: new Set(), seleccion: new Set(), hoja: null, confirmar: null,
  instalar: null,
  cola: [], colaRes: fotos.resumen([]), subiendo: [],
  zona: leerPref('poda-zona') || '',
  cat: leerPref('poda-cat') === 'limpieza' ? 'limpieza' : 'poda',
  cert: null,
  // Check list por zona (el mismo para todas las zonas)
  check: { items: [], zonas: {} }, checkAbierto: leerPref('poda-check') === '1', checkEditar: false, checkBorrar: null, checkNuevo: ''
};
const app = document.getElementById('app');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const esSup = () => S.perfil && S.perfil.rol === 'supervisor';
const esDueno = () => !!(S.user && String(S.user.email || '').toLowerCase() === CORREO_ADMIN);
// Un supervisor al que el administrador le sacó "App de poda" (permisos.ocultos) no puede entrar
const sinAccesoApp = () => !esDueno() && S.perfil && S.perfil.rol === 'supervisor' &&
  ((S.perfil.permisos && S.perfil.permisos.ocultos) || []).includes('appPoda');
// Empresa privada (1.9.0): solo consulta sus vanos; no cambia nada
const esEmpresa = () => !!(S.perfil && S.perfil.rol === 'empresa');
const puedeUsar = () => S.perfil && S.perfil.activo !== false &&
  (['inspector', 'supervisor'].includes(S.perfil.rol) ? !sinAccesoApp() : esEmpresa() && !!S.perfil.empresaId);
/** Acciones que una empresa privada no puede hacer (todo lo que cambia algo o muestra datos internos). */
const SOLO_INTERNOS = ['elegir', 'todos', 'ninguno', 'aplicar', 'hoja-estado', 'estado', 'obs-toggle', 'obs-guardar', 'cert', 'generar-pdf',
  'compartir-pdf', 'accesos', 'acc-nuevo', 'acc-editar', 'acc-borrar', 'acc-ubic', 'acc-volver', 'enviar-wpp', 'ver-cola', 'enviar-cola',
  'descartar-foto', 'check-toggle', 'check-editar', 'check-agregar', 'check-borrar', 'check-no-borrar'];

function limpiarSubs() { S.subs.forEach(u => { try { u(); } catch (_) { /* nada */ } }); S.subs = []; }

function toast(msg, tipo = 'info') {
  const t = document.createElement('div');
  t.className = `toast toast-${tipo}`;
  t.setAttribute('role', 'status');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('fuera'), 3200);
  setTimeout(() => t.remove(), 3700);
}

function render(html) { app.innerHTML = html; }

function conservarScroll(fn) {
  const m = app.querySelector('.scroll');
  const top = m ? m.scrollTop : 0;
  fn();
  const m2 = app.querySelector('.scroll');
  if (m2) m2.scrollTop = top;
}

const icono = {
  volver: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
  salir: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>',
  sinSenal: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8a15 15 0 0 0-9.6-3.6M5 12.6a10 10 0 0 1 3-1.8M19 12.6a10 10 0 0 0-4.3-2.2M8.5 16.4a5 5 0 0 1 7 0M12 20h.01M3 3l18 18"/></svg>',
  llave: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3L21 2M17 6l3 3M14 9l2 2"/></svg>',
  doc: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
  tel: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>',
  ok: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>',
  sol: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  luna: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  wpp: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.2.1-.2 0-.3 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.7a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.2-.2-.4-.3z"/></svg>',
  camara: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
  descarga: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>',
  compartir: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>',
  buscar: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>'
};

// ---------------- Avisos ----------------

function avisoConexion() {
  const pend = S.meta.pendientes;
  if (!navigator.onLine) {
    return `<div class="aviso aviso-ambar" role="status">${icono.sinSenal}<div><strong>Sin señal</strong><span>${pend ? 'Hay cambios guardados en el equipo. ' : ''}Los cambios se guardan y se envían solos al volver la conexión, con la app abierta.</span></div></div>`;
  }
  if (pend) {
    return `<div class="aviso aviso-ambar" role="status">${icono.sinSenal}<div><strong>Enviando cambios…</strong><span>Mantené la app abierta hasta que termine.</span></div></div>`;
  }
  return '';
}

/** Empresa privada: de cuándo son los datos (se actualizan con cada sincronización de la planilla). */
function avisoEmpresa() {
  if (!esEmpresa() || !S.cargado || S.errorDatos) return '';
  const cuando = S.meta.actualizado ? fechaHoraCorta(S.meta.actualizado.toISOString()) : '';
  if (!S.lista.length) return `<div class="aviso aviso-azul"><div><strong>Todavía no hay vanos de ${esc(S.perfil.empresa || 'la empresa')}</strong><span>Aparecen cuando EPEC los asigna a la empresa en la planilla.</span></div></div>`;
  return `<div class="aviso aviso-azul"><div><strong>Solo consulta · ${esc(S.perfil.empresa || '')}</strong><span>Estado de tus vanos${cuando ? ' al ' + cuando : ''}. Se actualiza cada vez que EPEC sincroniza (cada 30 minutos como máximo).</span></div></div>`;
}

function avisoInstalar() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (standalone || window.innerWidth > 900) return '';
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (ios) {
    return `<div class="aviso aviso-azul"><div><strong>Instalá la app en el iPhone</strong><span>En Safari tocá Compartir y después "Agregar a pantalla de inicio". Instalada funciona sin señal y no pierde los datos.</span></div></div>`;
  }
  if (S.instalar) {
    return `<div class="aviso aviso-azul"><div><strong>Instalá la app</strong><span>Así funciona sin señal y se abre desde la pantalla de inicio.</span></div><button class="btn btn-chico" data-accion="instalar">Instalar</button></div>`;
  }
  return '';
}

function avisoFotos() {
  return ''; // 1.8.2: sin fotos
  // eslint-disable-next-line no-unreachable
  const r = S.colaRes;
  if (!r.envios) return '';
  const subiendo = S.subiendo.length;
  if (r.conError) {
    return `<div class="aviso aviso-rojo" role="status">${icono.camara}<div><strong>${r.conError} envío${r.conError === 1 ? '' : 's'} de fotos con problemas</strong><span>Revisalos: no se pueden enviar así.</span></div><button class="btn btn-chico" data-accion="ver-cola">Ver</button></div>`;
  }
  return `<div class="aviso aviso-ambar" role="status">${icono.camara}<div><strong>${r.fotos} foto${r.fotos === 1 ? '' : 's'} ${navigator.onLine ? 'enviándose…' : 'esperando señal'}</strong><span>${navigator.onLine ? 'Mantené la app abierta hasta que terminen.' : 'Quedan guardadas en el equipo y se envían solas al volver la conexión, con la app abierta.'}</span></div><button class="btn btn-chico btn-secundario" data-accion="ver-cola">Ver</button></div>`;
}

function refrescarAvisos() {
  const el = app.querySelector('[data-avisos]');
  if (el) el.innerHTML = avisoConexion() + avisoFotos() + (el.dataset.avisos === 'inicio' ? avisoInstalar() + avisoEmpresa() : '');
}

// ---------------- Router ----------------

function ruta() {
  const [a, b, c] = location.hash.replace(/^#\/?/, '').split('/');
  return { a: a || '', b: b ? decodeURIComponent(b) : '', c: c || '' };
}

function navegar(h) { if (location.hash !== h) location.hash = h; else enrutar(); }

function enrutar() {
  S.hoja = null; S.confirmar = null; S.hojaInicio = null; limpiarCert();
  if (!S.user) return vistaLogin();
  if (!S.perfil || !puedeUsar()) return vistaSinPermiso();
  const r = ruta();
  if (r.a === 't' && r.b) {
    // link desde el panel de cuadrillas: #/t/<id>/peligrosa abre el tramo con ese filtro
    if (r.c === 'peligrosa') { S.filtroAlAbrir = 'peligrosa'; S.tramoAbierto = null; history.replaceState(null, '', '#/t/' + encodeURIComponent(r.b)); }
    if (S.tramoAbierto !== r.b) { S.tramoAbierto = r.b; S.seleccion = new Set(); S.filtro = 'todos'; }
    if (S.filtroAlAbrir) { S.filtro = S.filtroAlAbrir; S.filtroAlAbrir = null; }
    return vistaTramo();
  }
  S.tramoAbierto = null;
  return vistaInicio();
}

function repintar() {
  const r = ruta();
  if (!S.user || !puedeUsar()) return;
  if (S.hoja === 'cert' || S.hoja === 'wpp' || S.hoja === 'acceso') return refrescarAvisos(); // no borrar lo que se está escribiendo
  if (r.a === 't') conservarScroll(vistaTramo);
  else pintarListaInicio();
}

window.addEventListener('hashchange', enrutar);
window.addEventListener('online', () => { refrescarAvisos(); });
// 1.8.2: se sacaron las fotos (ya no se envían a SharePoint desde la app).
window.addEventListener('offline', refrescarAvisos);

// ---------------- Vistas: acceso ----------------

function vistaCargando(msg = 'Cargando…') {
  render(`<div class="centro"><div class="spinner" aria-hidden="true"></div><p>${esc(msg)}</p></div>`);
}

function vistaLogin(error = '') {
  render(`
  <div class="login">
    <div class="login-arriba">${botonTema()}</div>
    <div class="login-marca"><span class="marca-chica">EPEC · Redes de Alta Tensión</span><h1>Certificación de poda</h1><span class="firma">${FIRMA}</span></div>
    <form class="tarjeta login-form" data-form="login" novalidate>
      <label>Usuario<input name="usuario" autocomplete="username" autocapitalize="none" spellcheck="false" required placeholder="ej.: perez.j"></label>
      <label>Contraseña<input name="clave" type="password" autocomplete="current-password" required></label>
      ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
      <button class="btn btn-primario btn-grande" type="submit">Ingresar</button>
      <p class="nota">La primera vez necesitás señal para ingresar. Después la app funciona sin conexión.</p>
    </form>
    <p class="version">v${VERSION_APP}</p>
  </div>`);
}

function vistaSinPermiso() {
  const inactivo = S.perfil && S.perfil.activo === false;
  const deCuadrilla = S.perfil && S.perfil.rol && !['inspector', 'supervisor', 'empresa'].includes(S.perfil.rol);
  render(`
  <div class="centro">
    <h1>${inactivo ? 'Usuario desactivado' : 'Usuario sin permisos'}</h1>
    <p>${inactivo ? 'Tu usuario fue desactivado.' : sinAccesoApp() ? 'Tu usuario no tiene acceso a la app de poda.' : esEmpresa() ? 'Tu usuario de empresa no tiene una empresa asignada.' : deCuadrilla
      ? 'Este usuario es de la app de cuadrillas. Para certificar poda necesitás un usuario de inspector.'
      : 'Tu usuario no tiene el rol de inspector de poda.'} Pedile ${sinAccesoApp() ? 'al administrador' : 'al supervisor'} que lo revise.</p>
    <button class="btn" data-accion="salir">${icono.salir} Salir</button>
  </div>`);
}

// ---------------- Preferencias del equipo: tema y zona ----------------

function leerPref(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
function guardarPref(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (_) { /* sin almacenamiento */ } }

function temaActual() { return document.documentElement.dataset.tema === 'oscuro' ? 'oscuro' : 'claro'; }
function aplicarTema(tema) {
  document.documentElement.dataset.tema = tema;
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = tema === 'oscuro' ? '#0B1411' : '#0B5D44';
}
function botonTema() {
  const osc = temaActual() === 'oscuro';
  return `<button class="btn-icono" data-accion="tema" aria-label="${osc ? 'Pasar a modo claro' : 'Pasar a modo oscuro'}" title="${osc ? 'Modo claro' : 'Modo oscuro'}">${osc ? icono.sol : icono.luna}</button>`;
}
const FIRMA = 'Desarrollado por Angel Sridi';

function encabezado({ titulo, sub = '', volver = '', extra = '' }) {
  return `
  <header class="barra">
    ${volver ? `<a class="btn-icono" href="${volver}" aria-label="Volver">${icono.volver}</a>` : ''}
    <div class="barra-titulo">${sub ? `<span class="barra-sub">${esc(sub)}</span>` : ''}<strong>${esc(titulo)}</strong></div>
    ${extra}
  </header>`;
}

/** Barra de avance con un tramo de color por estado. */
function barraEstados(av) {
  if (!av.total) return '<div class="avance"></div>';
  return `<div class="avance" aria-hidden="true">${(av.barra || [])
    .map(b => `<span style="width:${b.n / av.total * 100}%;background:${b.color}"></span>`).join('')}</div>`;
}

/** Selector de categoría principal: Poda | Limpieza de traza. */
function selectorCategoria() {
  return `<div class="selector-cat" role="tablist" aria-label="Categoría">
    ${CATEGORIAS.map(c => `<button class="seg ${S.cat === c.id ? 'activo' : ''}" role="tab" aria-selected="${S.cat === c.id}" data-accion="cat" data-valor="${c.id}">${esc(c.texto)}</button>`).join('')}
  </div>`;
}

// ---------------- Inicio: zonas y tramos ----------------

function vistaInicio() {
  const p = S.perfil;
  render(`
  <div class="pantalla ancha">
    <div class="firma-barra">${FIRMA}</div>
    ${encabezado({
      titulo: 'Certificación de poda',
      sub: esEmpresa() ? `${p.empresa || p.nombre || ''} · Solo consulta` : `${p.nombre || p.usuario || ''} · ${esSup() ? 'Supervisor' : 'Inspector'}`,
      extra: `${botonTema()}<button class="btn-icono" data-accion="salir" aria-label="Salir">${icono.salir}</button>`
    })}
    <div data-avisos="inicio">${avisoConexion()}${avisoFotos()}${avisoInstalar()}${avisoEmpresa()}</div>
    <div data-categoria>${selectorCategoria()}</div>
    <div data-zonas></div>
    <div class="buscador" data-caja-buscar>
      ${icono.buscar}
      <input type="search" data-buscar placeholder="Buscar línea o tramo" value="${esc(S.busqueda)}" aria-label="Buscar línea o tramo">
    </div>
    <main class="scroll contenido" data-lista></main>
  </div>`);
  pintarListaInicio();
}


/** Valor especial del selector de zonas para ver la poda peligrosa. */
const PELIGROSA = '__peligrosa__';

/** Poda peligrosa de todas las zonas juntas (solo poda). */
function cajaPeligrosa(tramos) {
  const peligro = peligrososDe(tramos);
  const n = peligro.reduce((a, x) => a + x.vanos.length, 0);
  if (!n) return '';
  return `
    <section class="peligro" aria-label="Poda peligrosa">
      <div><h2>⚠ Poda peligrosa · ${n} vano${n === 1 ? '' : 's'}</h2><span class="chico peligro-sub">Poda cerca, muy cerca, en altura y por encima del HdG de todas las zonas. Tocá un tramo para verla.</span></div>
      ${peligro.map(({ t, vanos }) => `
        <button class="peligro-tramo" data-accion="ir-peligrosa" data-id="${esc(t.id)}">
          <span class="peligro-cab"><strong>${t.zona ? esc(t.zona) + ' · ' : ''}Tramo ${esc(t.tramoTxt || t.tramo)}${t.prioridad > 0 ? ' · Prioridad ' + t.prioridad : ''}</strong><span class="chico">${vanos.length} vano${vanos.length === 1 ? '' : 's'} ›</span></span>
          <span class="chico">${esc(t.linea)}</span>
          <span class="peligro-vanos">${vanos.map(v => { const e = infoEstado(v.estado); return `<span class="peligro-vano" style="--c:${e.color}"><b>${esc(v.v)}</b> ${esc(e.corto)}${v.fecha ? ' · ' + fechaAR(v.fecha).slice(0, 5) : ''}</span>`; }).join('')}</span>
        </button>`).join('')}
    </section>`;
}

/** "2026-12-17T12:05:00.000Z" -> "17/12 09:05" (hora del equipo). */
function fechaHoraCorta(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Día del mes en que el check list vuelve a empezar (se destildan todos los ítems). */
const DIA_REINICIO_CHECK = 20;

/** Comienzo del período actual del check list: el último día 20 a las 00:00 (hora del equipo). */
function inicioPeriodoCheck(ahora = new Date()) {
  const d = new Date(ahora.getFullYear(), ahora.getMonth(), DIA_REINICIO_CHECK);
  if (ahora < d) d.setMonth(d.getMonth() - 1);
  return d;
}
// El día 20 a las 00:00 el check list vuelve a empezar: si la app está abierta, se vuelve a pintar
let periodoCheck = inicioPeriodoCheck().getTime();
setInterval(() => {
  const p = inicioPeriodoCheck().getTime();
  if (p !== periodoCheck) { periodoCheck = p; if (ruta().a !== 't' && !S.hoja) pintarListaInicio(); }
}, 60000);
const ddmm = d => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;

/**
 * Estado del check list de una zona en el período actual. Lo tildado antes del último día 20 no cuenta
 * (así se "destilda" solo cada mes, sin borrar nada). En escalera: un ítem se puede tildar si el de
 * arriba ya está tildado, y destildar solo si el de abajo no lo está (se destilda de abajo hacia arriba).
 */
function estadoCheck(zonaId) {
  const inicio = inicioPeriodoCheck();
  const marcas = S.check.zonas[zonaId] || {};
  const vigente = m => !!(m && m.cuando && new Date(m.cuando) >= inicio);
  const ok = S.check.items.map(it => { const m = marcas[it.id]; return vigente(m) && m.ok === true; });
  const filas = S.check.items.map((it, i) => {
    const m = marcas[it.id];
    return {
      it, ok: ok[i], marca: vigente(m) ? m : null,
      habilitado: ok[i] ? !ok[i + 1] : (i === 0 || ok[i - 1])
    };
  });
  return { inicio, filas, hechos: ok.filter(Boolean).length };
}

/** Check list de la zona: los ítems son los mismos en todas las zonas; lo tildado es de cada zona. */
function cajaChecklist(z) {
  const items = S.check.items;
  const est = estadoCheck(z.id);
  const hechos = est.hechos;
  const completo = items.length && hechos === items.length;
  const proximo = new Date(est.inicio); proximo.setMonth(proximo.getMonth() + 1);
  const cab = `
    <button class="check-cab" data-accion="check-toggle" aria-expanded="${S.checkAbierto}">
      <span><strong>☑ Check list de la zona</strong><span class="chico gris"> · ${esc(z.nombre)} · se reinicia el ${ddmm(proximo)}</span></span>
      <span class="check-cuenta ${completo ? 'check-completo' : ''}">${items.length ? `${hechos} de ${items.length}` : 'Sin ítems'} <span aria-hidden="true">${S.checkAbierto ? '▴' : '▾'}</span></span>
    </button>`;
  if (!S.checkAbierto) return `<section class="tarjeta checklist">${cab}</section>`;
  const filas = est.filas.map(({ it, ok, marca: m, habilitado }) => {
    const quien = m && m.porNombre ? `${m.ok ? '✓' : 'Destildado por'} ${esc(m.porNombre)}${m.cuando ? ' · ' + fechaHoraCorta(m.cuando) : ''}` : '';
    const bloqueo = habilitado ? '' : ok ? 'Para destildarlo, primero destildá el de abajo' : 'Se habilita al tildar el de arriba';
    const borrar = S.checkEditar
      ? (S.checkBorrar === it.id
        ? `<span class="check-borrar"><button class="btn btn-chico btn-peligro" data-accion="check-borrar" data-id="${esc(it.id)}">Eliminar de todas las zonas</button><button class="btn btn-chico" data-accion="check-no-borrar">No</button></span>`
        : `<button class="btn btn-chico" data-accion="check-borrar" data-id="${esc(it.id)}" aria-label="Eliminar ${esc(it.t)}">Eliminar</button>`)
      : '';
    return `
      <li class="check-item ${ok ? 'check-ok' : ''} ${habilitado ? '' : 'check-bloq'}">
        <label${bloqueo ? ` title="${bloqueo}"` : ''}><input type="checkbox" data-check="${esc(it.id)}" ${ok ? 'checked' : ''} ${habilitado ? '' : 'disabled'}><span>${esc(it.t)}</span></label>
        ${quien ? `<span class="chico gris check-quien">${quien}</span>` : !habilitado && !ok ? `<span class="chico gris check-quien">🔒 ${bloqueo}</span>` : ''}
        ${borrar}
      </li>`;
  }).join('');
  return `
    <section class="tarjeta checklist">
      ${cab}
      ${items.length ? `<p class="chico gris check-periodo">Período del ${ddmm(est.inicio)} al ${ddmm(new Date(proximo - 864e5))}. Se tilda en orden, de arriba hacia abajo.</p><ul class="check-lista">${filas}</ul>` : '<p class="nota">Todavía no hay ítems. Tocá "Editar lista" para agregar el primero.</p>'}
      ${S.checkEditar ? `
        <div class="check-nuevo">
          <input data-check-nuevo maxlength="150" placeholder="Nuevo ítem (se agrega en todas las zonas)" value="${esc(S.checkNuevo)}" aria-label="Nuevo ítem del check list">
          <button class="btn btn-chico btn-primario" data-accion="check-agregar">Agregar</button>
        </div>` : ''}
      <div class="check-pie">
        <span class="chico gris">${S.checkEditar ? 'Los cambios de la lista valen para todas las zonas.' : 'Lo que tildás queda guardado con tu nombre y la hora.'}</span>
        <button class="btn btn-chico" data-accion="check-editar">${S.checkEditar ? 'Listo' : 'Editar lista'}</button>
      </div>
    </section>`;
}

function agregarItemCheck() {
  const texto = S.checkNuevo.replace(/\s+/g, ' ').trim();
  if (!texto) return toast('Escribí el ítem que querés agregar.', 'error');
  if (S.check.items.some(it => normalizar(it.t) === normalizar(texto))) return toast('Ese ítem ya está en el check list.', 'error');
  if (S.check.items.length >= 80) return toast('El check list llegó al máximo de 80 ítems.', 'error');
  S.checkNuevo = '';
  db.agregarItemCheck(texto, S.perfil).catch(err => toast('No se pudo agregar: ' + (err.code === 'permission-denied' ? 'tu usuario no tiene permiso.' : err.message), 'error'));
  pintarListaInicio();
  const inp = app.querySelector('[data-check-nuevo]'); if (inp) inp.focus();
}

function pintarListaInicio() {
  const cont = app.querySelector('[data-lista]');
  if (!cont) return;
  const m = app.querySelector('.scroll');
  const top = m ? m.scrollTop : 0;
  refrescarAvisos();

  if (S.errorDatos) {
    cont.innerHTML = `<div class="aviso aviso-rojo"><div><strong>No se pudieron cargar los tramos</strong><span>${esc(S.errorDatos)}</span></div><button class="btn btn-chico" data-accion="reiniciar">Reintentar</button></div>`;
    return;
  }
  if (!S.cargado) { cont.innerHTML = '<p class="nota">Cargando tramos…</p>'; return; }
  if (!S.lista.length) {
    cont.innerHTML = S.meta.desdeCache && !navigator.onLine
      ? '<div class="vacio"><strong>Todavía no hay datos en este equipo</strong><span>Abrí la app una vez con señal para descargar los tramos. Después funciona sin conexión.</span></div>'
      : '<div class="vacio"><strong>No hay tramos cargados</strong><span>Los tramos salen de las hojas Poda y Limpieza de traza de la planilla APP_Poda.</span></div>';
    return;
  }

  const cajaCat = app.querySelector('[data-categoria]');
  if (cajaCat) cajaCat.innerHTML = selectorCategoria();
  const deCat = S.lista.filter(t => categoriaDe(t) === S.cat);
  if (!deCat.length) {
    const cz = app.querySelector('[data-zonas]'); if (cz) cz.innerHTML = '';
    const cb = app.querySelector('[data-caja-buscar]'); if (cb) cb.hidden = true;
    cont.innerHTML = `<div class="vacio"><strong>No hay tramos de ${S.cat === 'limpieza' ? 'limpieza de traza' : 'poda'} cargados</strong><span>${S.cat === 'limpieza' ? 'Los vanos de limpieza de traza salen de la hoja "Limpieza de traza" de la planilla APP_Poda.' : 'Los vanos de poda salen de la hoja "Poda" de la planilla APP_Poda.'}</span></div>`;
    return;
  }
  const todas = zonasDe(deCat);
  // "⚠ Poda peligrosa" es una opción más junto a las zonas (solo poda y si hay)
  const nPel = S.cat === 'poda' ? peligrososDe(deCat).reduce((a, x) => a + x.vanos.length, 0) : 0;
  const valida = z => (z === PELIGROSA && nPel > 0) || todas.some(x => x.nombre === z);
  // la zona elegida se recuerda aunque esta categoría no tenga tramos en ella
  if (S.zona && !valida(S.zona)) S.zona = '';
  if (!S.zona) S.zona = (todas.some(z => z.nombre === leerPref('poda-zona')) && leerPref('poda-zona')) || (todas.length === 1 ? todas[0].nombre : '');
  const cajaZonas = app.querySelector('[data-zonas]');
  const cajaBuscar = app.querySelector('[data-caja-buscar]');

  // Sin zona elegida: primero se elige la zona
  if (!S.zona) {
    if (cajaZonas) cajaZonas.innerHTML = '';
    if (cajaBuscar) cajaBuscar.hidden = true;
    cont.innerHTML = `
      <div><h2 class="titulo-zonas">Elegí la zona</h2><p class="nota">Vas a ver solo los tramos de esa zona. Después la podés cambiar arriba.</p></div>
      <div class="grilla-zonas">
        ${todas.map(z => {
          const av = sumarAvances(z.tramos.map(avanceTramo));
          return `<button class="tarjeta tarjeta-zona" data-accion="zona" data-valor="${esc(z.nombre)}">
            <strong class="tarjeta-titulo">${esc(z.nombre)}</strong>
            ${barraEstados(av)}
            <div class="fila-esp chico"><span>${z.tramos.length} tramo${z.tramos.length === 1 ? '' : 's'} · ${av.cert} de ${av.total} certificados</span><span class="gris">${av.pct}%</span></div>
          </button>`;
        }).join('')}
        ${nPel ? `<button class="tarjeta tarjeta-zona tarjeta-peligro" data-accion="zona" data-valor="${PELIGROSA}">
            <strong class="tarjeta-titulo">⚠ Poda peligrosa</strong>
            <span class="chico">${nPel} vano${nPel === 1 ? '' : 's'} en poda cerca, muy cerca, en altura o por encima del HdG, de todas las zonas</span>
          </button>` : ''}
      </div>
      <p class="version centrado">v${VERSION_APP}</p>`;
    return;
  }
  if (cajaZonas) {
    cajaZonas.innerHTML = `<div class="selector-zona" role="tablist" aria-label="Zona">
      ${nPel ? `<button class="pill pill-peligro ${S.zona === PELIGROSA ? 'activo' : ''}" role="tab" aria-selected="${S.zona === PELIGROSA}" data-accion="zona" data-valor="${PELIGROSA}">⚠ Peligrosa · ${nPel}</button>` : ''}
      ${todas.map(z => `<button class="pill ${z.nombre === S.zona ? 'activo' : ''}" role="tab" aria-selected="${z.nombre === S.zona}" data-accion="zona" data-valor="${esc(z.nombre)}">${esc(z.nombre)}</button>`).join('')}
    </div>`;
  }
  // Opción poda peligrosa: toda la poda peligrosa de todas las zonas, sin buscador
  if (S.zona === PELIGROSA) {
    if (cajaBuscar) cajaBuscar.hidden = true;
    cont.innerHTML = cajaPeligrosa(deCat);
    return;
  }
  if (cajaBuscar) cajaBuscar.hidden = false;

  const q = normalizar(S.busqueda);
  const zonas = todas.filter(z => z.nombre === S.zona).map(z => ({
    ...z,
    tramos: z.tramos.filter(t => !q || normalizar(`${t.linea} tramo ${t.tramoTxt || t.tramo} ${t.zona}`).includes(q))
  })).filter(z => z.tramos.length);

  const zonaSel = todas.find(z => z.nombre === S.zona);
  const enfocado = document.activeElement && document.activeElement.matches && document.activeElement.matches('[data-check-nuevo]');
  cont.innerHTML = `
    ${zonaSel && !esEmpresa() ? cajaChecklist(zonaSel) : ''}
    ${zonas.length ? '' : '<p class="nota">Ningún tramo de esta zona coincide con la búsqueda.</p>'}
    ${zonas.map(z => {
      const avZ = sumarAvances(z.tramos.map(avanceTramo));
      return `
      <section class="grupo">
        <div class="fila-esp"><h2>${esc(z.nombre)} · ${z.tramos.length} tramo${z.tramos.length === 1 ? '' : 's'}</h2><span class="chico gris">${avZ.cert} de ${avZ.total} certificados · ${avZ.pct}%</span></div>
        ${barraEstados(avZ)}
        <div class="grilla-tramos">
          ${z.tramos.map(t => {
            const av = avanceTramo(t);
            return `
            <a class="tarjeta tarjeta-tramo" href="#/t/${encodeURIComponent(t.id)}">
              <div class="fila-esp"><span class="tramo-cab"><span class="mono verde">Tramo ${esc(t.tramoTxt || t.tramo)}</span>${t.prioridad > 0 ? `<span class="prioridad" title="Prioridad en Control de Tramos">Prioridad ${t.prioridad}</span>` : ''}</span>
                ${t._pendiente ? '<span class="estado estado-pend">Sin enviar</span>' : av.total && av.cert === av.total ? '<span class="estado estado-cert">Certificado</span>' : ''}</div>
              <strong class="tarjeta-titulo">${esc(t.linea)}</strong>
              ${barraEstados(av)}
              <div class="fila-esp chico"><span>${av.cert} de ${av.total} certificados</span><span class="gris">${av.pct}%</span></div>
              ${av.ultima ? `<span class="chico gris">Último cambio ${fechaAR(av.ultima)}</span>` : ''}
            </a>`;
          }).join('')}
        </div>
      </section>`;
    }).join('')}
    <p class="version centrado">v${VERSION_APP}${S.meta.desdeCache && !navigator.onLine ? ' · datos guardados en el equipo' : ''}</p>`;
  // si se estaba escribiendo un ítem nuevo, el cursor sigue ahí aunque se haya vuelto a pintar
  const inp = enfocado && cont.querySelector('[data-check-nuevo]');
  if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  const m2 = app.querySelector('.scroll');
  if (m2) m2.scrollTop = top;
}

// ---------------- Tramo ----------------

function tramoActual() { return S.tramos[S.tramoAbierto] || null; }

function vistaTramo() {
  const t = tramoActual();
  if (!t) {
    if (!S.cargado) return vistaCargando('Abriendo el tramo…');
    render(`<div class="centro"><h1>Tramo no encontrado</h1><p>Puede que se haya sacado de la planilla.</p><a class="btn" href="#/">Volver</a></div>`);
    return;
  }
  const vanos = vanosDeTramo(t);
  const av = avanceTramo(t);
  const lt = esLimpieza(t);
  const FILTROS = filtrosDe(t);
  const filtro = FILTROS.find(f => f.id === S.filtro) || FILTROS[0];
  const visibles = vanos.filter(filtro.pasa);
  // la selección solo puede tener vanos que existen
  for (const k of [...S.seleccion]) if (!t.vanos[k] || t.vanos[k].activo === false) S.seleccion.delete(k);
  const nSel = S.seleccion.size;
  const todosVisiblesElegidos = visibles.length && visibles.every(v => S.seleccion.has(v.clave));
  const empresas = [...new Set(vanos.map(v => v.empresa).filter(Boolean))];
  const linea = S.lineas['L' + t.lineaId];
  // Empresa encargada del tramo: columna EMPRESA de Control de Tramos (1.9.1); si no está, la de los vanos o la línea
  const privados = t.empresa ? [t.empresa] : empresas.length ? empresas : ((linea && linea.privados) || []);

  render(`
  <div class="pantalla ancha">
    ${encabezado({
      titulo: t.linea,
      sub: `${lt ? 'Limpieza de traza · ' : ''}${t.zona} · Tramo ${t.tramoTxt || t.tramo}${t.prioridad > 0 ? ' · Prioridad ' + t.prioridad : ''}`,
      volver: '#/',
      extra: esEmpresa() ? '' : `${lt ? '' : `<button class="btn-icono texto" data-accion="cert" aria-label="Certificado en PDF">${icono.doc}<span class="solo-ancho">Certificado</span></button>`}
              <button class="btn-icono texto" data-accion="accesos" aria-label="Accesos y OT">${icono.llave}<span class="solo-ancho">Accesos y OT</span></button>`
    })}
    <div data-avisos>${avisoConexion()}${avisoFotos()}</div>
    <div class="resumen">
      <div class="fila-esp"><strong>${av.cert} de ${av.total} certificados · ${av.pct}%</strong>${privados.length ? `<span class="chico gris">Privado: ${esc(privados.join(', '))}</span>` : ''}</div>
      ${barraEstados(av)}
      <div class="leyenda">${estadosDe(t).map(e => av.porEstado[e.id] ? `<span><i style="background:${e.color}"></i>${esc(e.corto)} ${av.porEstado[e.id]}</span>` : '').join('')}</div>
    </div>
    <nav class="filtros" aria-label="Filtro">
      ${FILTROS.map(f => {
        const n = vanos.filter(f.pasa).length;
        return `<button class="pill ${S.filtro === f.id ? 'activo' : ''} ${n ? '' : 'pill-vacio'}" data-accion="filtro" data-valor="${esc(f.id)}" aria-pressed="${S.filtro === f.id}">${f.color ? `<i class="punto" style="background:${f.color}"></i>` : ''}${esc(f.texto)} · ${n}</button>`;
      }).join('')}
    </nav>
    ${esEmpresa() ? `<div class="barra-seleccion"><span class="chico gris">Solo consulta${S.meta.actualizado ? ' · datos al ' + fechaHoraCorta(S.meta.actualizado.toISOString()) : ''}</span></div>` : `<div class="barra-seleccion">
      <span class="chico gris">Tocá los vanos para elegirlos</span>
      ${visibles.length ? `<button class="btn btn-chico btn-secundario" data-accion="${todosVisiblesElegidos ? 'ninguno' : 'todos'}">${todosVisiblesElegidos ? 'Quitar selección' : `Elegir los ${visibles.length}`}</button>` : ''}
    </div>`}
    <main class="scroll contenido">
      ${visibles.length ? '' : '<p class="nota">No hay vanos en este filtro.</p>'}
      <div class="grilla-vanos">
        ${visibles.map(v => {
          const e = aspectoVano(t, v);
          const sel = S.seleccion.has(v.clave);
          const enCola = S.colaRes.porVano[t.id + '|' + v.clave] || 0;
          if (esEmpresa()) return `<div class="vano vano-consulta ${e.cert ? 'vano-cert' : ''}" style="--c:${e.color};--f:${e.fondo}" role="listitem"
            aria-label="Vano ${esc(v.v)}, ${esc(e.largo)}${v.fecha ? ', ' + fechaAR(v.fecha) : ''}">
            <strong>${esc(v.v)}</strong>
            <span class="vano-estado">${esc(e.texto)}</span>
            ${v.fecha ? `<span class="vano-fecha">${fechaAR(v.fecha).slice(0, 5)}</span>` : ''}
          </div>`;
          return `<button class="vano ${sel ? 'elegido' : ''} ${e.cert ? 'vano-cert' : ''}" style="--c:${e.color};--f:${e.fondo}" data-accion="elegir" data-clave="${esc(v.clave)}" aria-pressed="${sel}"
            aria-label="Vano ${esc(v.v)}, ${esc(e.largo)}${v.fecha ? ', ' + fechaAR(v.fecha) : ''}${v.fotos ? ', con fotos' : ''}">
            ${sel ? `<span class="tilde">${icono.ok}</span>` : ''}
            <strong>${esc(v.v)}</strong>
            <span class="vano-estado">${esc(e.texto)}</span>
            ${v.fecha ? `<span class="vano-fecha">${fechaAR(v.fecha).slice(0, 5)}</span>` : ''}
          </button>`;
        }).join('')}
      </div>
    </main>
    <footer class="pie">
      ${esEmpresa() ? `<div class="pie-texto"><strong>${esc(t.linea)}</strong><span class="gris">Solo consulta · ${S.meta.actualizado ? 'datos al ' + fechaHoraCorta(S.meta.actualizado.toISOString()) : 'sin fecha de actualización'}</span></div>`
        : nSel
        ? `<div class="pie-texto"><strong>${nSel} vano${nSel === 1 ? '' : 's'} elegido${nSel === 1 ? '' : 's'}</strong><button class="enlace" data-accion="ninguno">Quitar selección</button></div>
           <button class="btn btn-primario" data-accion="hoja-estado">${lt ? 'Observaciones' : 'Cambiar estado'}</button>`
        : `<div class="pie-texto"><strong>${esc(t.linea)}</strong><span class="${t._pendiente ? 'ambar' : 'verde'}">${t._pendiente ? 'Cambios sin enviar · se envían al volver la señal' : (S.meta.desdeCache && !navigator.onLine ? 'Sin señal · nada pendiente' : 'Todo enviado')}</span></div>`}
    </footer>
    ${S.hoja === 'estado' ? hojaEstado(t) : ''}
    ${S.hoja === 'wpp' ? hojaWpp() : ''}
    ${S.hoja === 'accesos' ? hojaAccesos(t, linea) : ''}
    ${S.hoja === 'acceso' ? hojaAccesoForm(t, linea) : ''}
    ${S.hoja === 'cert' ? hojaCertificado(t) : ''}
    ${S.hoja === 'cola' ? hojaCola() : ''}
  </div>`);
}

/** Botón que abre la cámara o la galería (en PC, el explorador de archivos). */
function botonFotos(clave, clase = 'btn-secundario', texto = 'Fotos') {
  return `<label class="btn ${clase} btn-fotos">${icono.camara}<span>${texto}</span>
    <input type="file" accept="image/*" multiple data-fotos="${esc(clave)}" class="oculto"></label>`;
}

function lineaFotos(t, v) {
  return ''; // 1.8.2: sin fotos
  // eslint-disable-next-line no-unreachable
  const enCola = S.colaRes.porVano[t.id + '|' + v.clave] || 0;
  const partes = [];
  if (v.fotos) partes.push(`${v.fotos} enviada${v.fotos === 1 ? '' : 's'} a SharePoint${v.fotoFecha ? ' · última ' + fechaAR(v.fotoFecha) : ''}`);
  if (enCola) partes.push(`${enCola} en cola`);
  return `<div class="fila-fotos">${icono.camara}<span>${partes.length ? esc(partes.join(' · ')) : 'Sin fotos'}</span>${botonFotos(v.clave, 'btn-chico btn-secundario', 'Agregar')}</div>`;
}

// ---------------- Certificado en PDF ----------------

function limpiarCert() {
  if (S.cert && S.cert.url) URL.revokeObjectURL(S.cert.url);
  S.cert = null;
}

function abrirCert(t) {
  limpiarCert();
  S.cert = { tramoId: t.id, inicio: '', fin: '', fechaCert: '', detalle: detalleSugerido(t), generando: false, url: '', nombre: '', archivo: null, error: '' };
  const cert = Object.values(t.vanos || {}).filter(v => v.activo !== false && v.estado === CERTIFICADO).map(v => v.fecha || '').sort().pop();
  S.cert.fechaCert = cert || '';
}

function hojaCertificado(t) {
  const c = S.cert;
  if (!c) return '';
  const av = avanceTramo(t);
  return `
  <div class="velo" data-accion="cerrar-hoja">
    <div class="hoja hoja-alta" role="dialog" aria-modal="true" aria-label="Certificado del tramo" data-accion="nada">
      <div><span class="etiqueta">Certificado en PDF</span><strong class="hoja-titulo">Tramo ${esc(t.tramoTxt || t.tramo)} · ${esc(t.linea)}</strong></div>
      ${av.cert < av.total ? `<p class="aviso aviso-ambar"><span>El tramo tiene <strong>${av.cert} de ${av.total}</strong> vanos certificados. Los que no están certificados salen con su estado, y los pendientes en blanco.</span></p>` : ''}
      <div class="campos-fecha">
        <label>Fecha inicio trabajo<input type="date" data-cert="inicio" value="${esc(c.inicio)}"></label>
        <label>Fecha fin de trabajo<input type="date" data-cert="fin" value="${esc(c.fin)}"></label>
        <label>Fecha de certificación<input type="date" data-cert="fechaCert" value="${esc(c.fechaCert)}"></label>
      </div>
      <label>Detalle y pendientes<textarea data-cert="detalle" rows="4">${esc(c.detalle)}</textarea></label>
      <p class="chico gris">Las fechas que dejes vacías salen en blanco para completarlas a mano. Las firmas se completan en papel.</p>
      ${c.error ? `<p class="error" role="alert">${esc(c.error)}</p>` : ''}
      ${c.url ? `
        <div class="aviso aviso-verde"><div><strong>PDF listo</strong><span>${esc(c.nombre)}</span></div></div>
        <div class="fila-botones">
          <a class="btn btn-primario" href="${c.url}" download="${esc(c.nombre)}">${icono.descarga}Descargar</a>
          ${puedeCompartir() ? `<button class="btn btn-secundario" data-accion="compartir-pdf">${icono.compartir}Compartir</button>` : ''}
        </div>
        <button class="enlace" data-accion="generar-pdf">Volver a generar con los cambios</button>`
      : `<button class="btn btn-primario btn-grande" data-accion="generar-pdf" ${c.generando ? 'disabled' : ''}>${c.generando ? 'Generando…' : `${icono.doc}Generar PDF`}</button>`}
      <button class="btn btn-secundario" data-accion="cerrar-hoja">Cerrar</button>
    </div>
  </div>`;
}

function puedeCompartir() {
  try {
    return !!(navigator.canShare && S.cert && S.cert.archivo && navigator.canShare({ files: [S.cert.archivo] }));
  } catch (_) { return false; }
}

async function generarCert() {
  const t = tramoActual();
  const c = S.cert;
  if (!t || !c || c.generando) return;
  c.generando = true; c.error = '';
  if (c.url) { URL.revokeObjectURL(c.url); c.url = ''; }
  conservarScroll(vistaTramo);
  try {
    const bytes = await generarPDF(t, c, S.perfil.nombre || S.perfil.usuario || '');
    if (S.cert !== c) return; // se cerró mientras se generaba
    c.nombre = nombreArchivo(t);
    c.archivo = new File([bytes], c.nombre, { type: 'application/pdf' });
    c.url = URL.createObjectURL(c.archivo);
  } catch (err) {
    console.error(err);
    c.error = navigator.onLine ? 'No se pudo generar el PDF: ' + err.message
      : 'No se pudo generar el PDF sin señal. Abrilo una vez con conexión para que la app guarde lo necesario.';
  }
  c.generando = false;
  if (S.cert === c && S.hoja === 'cert') conservarScroll(vistaTramo);
}

// ---------------- Cola de fotos ----------------

function hojaCola() {
  const cola = S.cola;
  return `
  <div class="velo" data-accion="cerrar-hoja">
    <div class="hoja hoja-alta" role="dialog" aria-modal="true" aria-label="Fotos sin enviar" data-accion="nada">
      <div><span class="etiqueta">Fotos sin enviar</span><strong class="hoja-titulo">${cola.length ? `${S.colaRes.fotos} foto${S.colaRes.fotos === 1 ? '' : 's'} en ${cola.length} envío${cola.length === 1 ? '' : 's'}` : 'Todo enviado'}</strong></div>
      ${cola.map(it => `
        <div class="acceso">
          <div class="fila-esp"><strong>Vano ${esc(it.vano)} · ${it.fotos.length} foto${it.fotos.length === 1 ? '' : 's'}</strong>
            <span class="estado ${it.definitivo ? 'estado-error' : 'estado-pend'}">${it.definitivo ? 'No se puede enviar' : S.subiendo.includes(it.id) ? 'Enviando' : 'En cola'}</span></div>
          <span class="chico">Tramo ${esc(it.tramoTxt)} · ${esc(it.linea)}</span>
          ${it.error ? `<span class="chico ${it.definitivo ? 'rojo' : 'gris'}">${esc(it.error)}${it.intentos ? ` · ${it.intentos} intento${it.intentos === 1 ? '' : 's'}` : ''}</span>` : ''}
          ${it.definitivo ? `<button class="btn btn-chico btn-secundario" data-accion="descartar-foto" data-id="${esc(it.id)}">Descartar</button>` : ''}
        </div>`).join('')}
      ${cola.some(it => !it.definitivo) ? `<button class="btn btn-primario" data-accion="enviar-cola" ${navigator.onLine ? '' : 'disabled'}>${navigator.onLine ? 'Enviar ahora' : 'Sin señal'}</button>` : ''}
      <button class="btn btn-secundario" data-accion="cerrar-hoja">Cerrar</button>
    </div>
  </div>`;
}

async function refrescarCola() {
  try {
    S.cola = await fotos.listar();
  } catch (err) {
    console.warn('cola de fotos', err);
    S.cola = [];
  }
  S.colaRes = fotos.resumen(S.cola);
  if (!S.user || !puedeUsar()) return;
  if (S.hoja === 'cert') return refrescarAvisos();
  if (ruta().a === 't') conservarScroll(vistaTramo);
  else { refrescarAvisos(); if (S.hojaInicio === 'cola') pintarCola(); }
}

async function enviarFotos({ avisar = false } = {}) {
  if (!S.user || !navigator.onLine) return;
  const pendientes = S.cola.filter(it => !it.definitivo);
  if (!pendientes.length) return;
  S.subiendo = pendientes.map(it => it.id);
  const r = await fotos.procesar();
  S.subiendo = [];
  await refrescarCola();
  if (r.enviadas) toast(`${r.enviadas} foto${r.enviadas === 1 ? '' : 's'} enviada${r.enviadas === 1 ? '' : 's'} a SharePoint`, 'ok');
  if (r.error && (avisar || !r.enviadas)) toast(r.error, 'error');
}

async function agregarFotos(input) {
  const t = tramoActual();
  const clave = input.dataset.fotos;
  const archivos = [...(input.files || [])];
  input.value = '';
  if (!t || !archivos.length) return;
  const v = t.vanos[clave];
  if (!v) return;
  toast(`Preparando ${archivos.length} foto${archivos.length === 1 ? '' : 's'}…`);
  try {
    const n = await fotos.encolar(t, { clave, ...v }, archivos, S.perfil);
    if (!n) return toast('Elegí archivos de imagen.', 'error');
    await refrescarCola();
    toast(`${n} foto${n === 1 ? '' : 's'} del vano ${v.v} ${navigator.onLine ? 'enviándose' : 'guardada' + (n === 1 ? '' : 's') + ' hasta tener señal'}`, 'ok');
    enviarFotos();
  } catch (err) {
    console.error(err);
    toast('No se pudo guardar la foto: ' + err.message, 'error');
  }
}

function hojaEstado(t) {
  const claves = [...S.seleccion];
  const n = claves.length;
  if (!n) return '';
  if (esLimpieza(t) && !S.confirmar) return hojaLimpieza(t, claves);
  if (S.confirmar) {
    const e = infoEstado(S.confirmar);
    return `
    <div class="velo" data-accion="cerrar-hoja">
      <div class="hoja" role="dialog" aria-modal="true" aria-label="Confirmar" data-accion="nada">
        <span class="etiqueta">Confirmar</span>
        <strong class="hoja-titulo">¿${e.id === CERTIFICADO ? 'Certificar' : `Pasar a ${esc(e.id)}`} ${n} vano${n === 1 ? '' : 's'}?</strong>
        <p class="gris">Queda con la fecha de hoy y a tu nombre. ${e.id === CERTIFICADO ? 'Hacelo solo después de verificar el trabajo en el campo.' : ''}</p>
        <button class="btn btn-primario btn-grande" data-accion="aplicar" data-valor="${esc(e.id)}">Sí, ${e.id === CERTIFICADO ? 'certificar' : 'cambiar'}</button>
        <button class="btn btn-secundario" data-accion="cancelar">Volver</button>
      </div>
    </div>`;
  }
  const uno = n === 1 ? t.vanos[claves[0]] : null;
  const actual = uno ? infoEstado(uno.estado) : null;
  return `
  <div class="velo" data-accion="cerrar-hoja">
    <div class="hoja" role="dialog" aria-modal="true" aria-label="Cambiar estado" data-accion="nada">
      <div>
        <span class="etiqueta">Cambiar estado</span>
        <strong class="hoja-titulo">${uno ? `Vano ${esc(uno.v)}` : `${n} vanos`}</strong>
      </div>
      ${uno ? `<p class="gris">Ahora: <strong style="color:${actual.color}">${esc(actual.id)}</strong>${uno.fecha ? ` desde el ${fechaAR(uno.fecha)}` : ''}${uno.porNombre ? ` · ${esc(uno.porNombre)}` : ''}</p>` : ''}
      ${uno ? lineaFotos(t, { clave: claves[0], ...uno }) : ''}
      <div class="opciones-estado">
        ${ESTADOS.map(e => `<button class="opcion-estado ${actual && actual.id === e.id ? 'actual' : ''} ${e.id === CERTIFICADO ? 'opcion-cert' : ''}" style="--c:${e.color};--f:${e.fondo}" data-accion="estado" data-valor="${esc(e.id)}">
          <i></i><span>${esc(e.id)}</span></button>`).join('')}
      </div>
      <button class="btn btn-secundario" data-accion="cerrar-hoja">Cancelar</button>
    </div>
  </div>`;
}

/** Limpieza de traza: observaciones que se pueden combinar, o certificar (excluyente). */
function hojaLimpieza(t, claves) {
  const n = claves.length;
  const uno = n === 1 ? t.vanos[claves[0]] : null;
  const actual = uno ? aspectoVano(t, uno) : null;
  const algunoCert = claves.some(k => leerLimpieza(t.vanos[k].estado).cert);
  return `
  <div class="velo" data-accion="cerrar-hoja">
    <div class="hoja" role="dialog" aria-modal="true" aria-label="Observaciones de limpieza de traza" data-accion="nada">
      <div>
        <span class="etiqueta">Limpieza de traza</span>
        <strong class="hoja-titulo">${uno ? `Vano ${esc(uno.v)}` : `${n} vanos`}</strong>
      </div>
      ${uno ? `<p class="gris">Ahora: <strong style="color:${actual.color}">${esc(actual.largo)}</strong>${uno.fecha ? ` desde el ${fechaAR(uno.fecha)}` : ''}${uno.porNombre ? ` · ${esc(uno.porNombre)}` : ''}</p>` : ''}
      ${uno ? lineaFotos(t, { clave: claves[0], ...uno }) : ''}
      <p class="chico gris">Marcá todo lo que tenga el vano (puede ser más de una).${n > 1 ? ' Se guarda lo mismo en los ' + n + ' vanos.' : ''}</p>
      <div class="opciones-obs">
        ${OBS_LIMPIEZA.map(o => { const on = S.obsSel.has(o.id); return `<button class="opcion-obs ${on ? 'on' : ''}" style="--c:${o.color};--f:${o.fondo}" data-accion="obs-toggle" data-valor="${esc(o.id)}" aria-pressed="${on}">
          <span class="caja">${on ? icono.ok : ''}</span><span>${esc(o.texto)}</span></button>`; }).join('')}
      </div>
      <button class="btn btn-primario btn-grande" data-accion="obs-guardar">${S.obsSel.size ? `Guardar ${S.obsSel.size} observaci${S.obsSel.size === 1 ? 'ón' : 'ones'}` : 'Guardar sin observaciones (Pendiente)'}${algunoCert ? ' · quita la certificación' : ''}</button>
      <button class="opcion-estado opcion-cert" style="--c:#1D4ED8;--f:#E3ECFD" data-accion="estado" data-valor="${CERTIFICADO}"><i></i><span>Certificado${S.obsSel.size ? ' (borra las observaciones)' : ''}</span></button>
      <button class="btn btn-secundario" data-accion="cerrar-hoja">Cancelar</button>
    </div>
  </div>`;
}

function hojaWpp() {
  const w = S.wpp;
  if (!w) return '';
  return `
  <div class="velo" data-accion="cerrar-hoja">
    <div class="hoja" role="dialog" aria-modal="true" aria-label="Avisar por WhatsApp" data-accion="nada">
      <div><span class="etiqueta">Estado guardado</span><strong class="hoja-titulo">${w.n} vano${w.n === 1 ? '' : 's'} · ${esc(w.estado)}</strong></div>
      <label>¿Querés avisar por WhatsApp? Podés editar el mensaje:
        <textarea data-wpp rows="8">${esc(w.texto)}</textarea></label>
      <p class="chico ubic" data-ubic>${textoEstadoUbic(w.ubic)}</p>
      <button class="btn btn-wpp btn-grande" data-accion="enviar-wpp">${icono.wpp}Enviar por WhatsApp</button>
      <button class="btn btn-secundario" data-accion="cerrar-hoja">Ahora no</button>
    </div>
  </div>`;
}

function hojaAccesos(t, linea) {
  const accesos = accesosConCambios(linea, t.lineaId, S.accPend);
  const tel = (nombre, num) => {
    const n = telefono(num);
    return n ? `<a class="btn btn-chico btn-secundario" href="tel:${esc(n)}">${icono.tel}${esc(nombre || 'Llamar')} · ${esc(num)}</a>` : (nombre ? `<span>${esc(nombre)}</span>` : '');
  };
  const etiquetaPend = { alta: 'Nuevo · pasa a la planilla en la próxima sincronización', edicion: 'Editado · pasa a la planilla en la próxima sincronización', baja: 'Se borra en la próxima sincronización' };
  return `
  <div class="velo" data-accion="cerrar-hoja">
    <div class="hoja hoja-alta" role="dialog" aria-modal="true" aria-label="Accesos y OT" data-accion="nada">
      <div><span class="etiqueta">Accesos y OT</span><strong class="hoja-titulo">${esc(t.linea)}</strong></div>
      ${linea && linea.linkOT
        ? `<a class="btn btn-primario" href="${esc(linea.linkOT)}" target="_blank" rel="noopener">${icono.doc}Ver la OT</a>${linea.textoLinkOT ? `<span class="chico gris">${esc(linea.textoLinkOT)}</span>` : ''}`
        : '<p class="nota">Esta línea no tiene link de OT cargado (columna H de Control de Tramos).</p>'}
      <div class="fila-esp"><h3 class="subtitulo">Accesos y contactos · ${accesos.filter(a => a._pend !== 'baja').length}</h3>
        ${t.lineaId ? '<button class="btn btn-chico btn-secundario" data-accion="acc-nuevo">+ Agregar acceso</button>' : ''}</div>
      ${accesos.length ? accesos.map(a => {
        const llegar = linkComoLlegar(a.ubic);
        return `
        <div class="acceso ${a._pend ? 'acceso-pend acceso-' + a._pend : ''}">
          ${a._pend ? `<span class="acceso-marca">${etiquetaPend[a._pend]}</span>` : ''}
          <div class="fila-esp"><strong>${a.desde || a.hasta ? `Vanos ${esc(a.desde)}${a.hasta ? ' – ' + esc(a.hasta) : ''}` : 'Acceso'}</strong>${a.candado ? `<span class="estado">Candado ${esc(a.candado)}</span>` : ''}</div>
          ${a.campo ? `<span>Campo: ${esc(a.campo)}</span>` : ''}
          ${a.dueno || a.telDueno ? `<div class="fila-tel"><span class="chico gris">Dueño</span>${tel(a.dueno, a.telDueno)}</div>` : ''}
          ${a.encargado || a.telEncargado ? `<div class="fila-tel"><span class="chico gris">Encargado</span>${tel(a.encargado, a.telEncargado)}</div>` : ''}
          ${a.extra ? `<span class="chico">${esc(a.extra)}</span>` : ''}
          ${a.privado ? `<span class="chico gris">Privado: ${esc(a.privado)}</span>` : ''}
          ${(llegar || a.id) && a._pend !== 'baja' ? `<div class="acceso-acciones">
            ${llegar ? `<a class="btn btn-chico btn-secundario" href="${esc(llegar)}" target="_blank" rel="noopener">📍 Cómo llegar</a>` : ''}
            ${a.id ? `<button class="btn btn-chico btn-secundario" data-accion="acc-editar" data-id="${esc(a.id)}">Editar</button>
              <button class="btn btn-chico btn-peligro" data-accion="acc-borrar" data-id="${esc(a.id)}">Borrar</button>` : ''}
          </div>` : ''}
        </div>`;
      }).join('') : '<p class="nota">No hay accesos cargados para esta línea. Podés agregar uno con "+ Agregar acceso".</p>'}
      <button class="btn btn-secundario" data-accion="cerrar-hoja">Cerrar</button>
    </div>
  </div>`;
}

/** Formulario para agregar o editar un acceso. */
function hojaAccesoForm(t, linea) {
  const f = S.accForm;
  if (!f) return '';
  const d = f.datos;
  const otros = ((linea && linea.accesos) || []);
  const zonas = [...new Set(otros.map(a => a.zonaPoda).filter(Boolean))];
  const privados = [...new Set([...otros.map(a => a.privado), ...((linea && linea.privados) || [])].filter(Boolean))];
  const campo = c => {
    const v = esc(d[c.k] || '');
    const lista = c.k === 'zonaPoda' ? 'dl-zonas' : c.k === 'privado' ? 'dl-privados' : '';
    return c.largo
      ? `<label class="campo-ancho">${c.t}<textarea data-acc="${c.k}" rows="2">${v}</textarea></label>`
      : `<label class="${c.corto ? 'campo-corto' : 'campo-ancho'}">${c.t}<input data-acc="${c.k}" value="${v}" ${c.tel ? 'inputmode="tel" autocomplete="off"' : ''} ${lista ? `list="${lista}"` : ''}></label>`;
  };
  return `
  <div class="velo" data-accion="acc-volver">
    <form class="hoja hoja-alta" role="dialog" aria-modal="true" aria-label="${f.modo === 'alta' ? 'Agregar acceso' : 'Editar acceso'}" data-form="acceso" data-accion="nada" novalidate>
      <div><span class="etiqueta">${f.modo === 'alta' ? 'Agregar acceso' : 'Editar acceso'}</span><strong class="hoja-titulo">${esc(t.linea)}</strong></div>
      <div class="form-acceso">${CAMPOS_ACCESO.map(campo).join('')}</div>
      <datalist id="dl-zonas">${zonas.map(z => `<option value="${esc(z)}">`).join('')}</datalist>
      <datalist id="dl-privados">${privados.map(z => `<option value="${esc(z)}">`).join('')}</datalist>
      <div class="ubic-acceso">
        <label class="campo-ancho">Ubicación (opcional)<input data-acc="ubic" value="${esc(d.ubic || '')}" placeholder="Link de Google Maps o coordenadas (-31.41, -64.18)" autocomplete="off"></label>
        <button class="btn btn-chico btn-secundario" type="button" data-accion="acc-ubic">📍 Usar mi ubicación actual</button>
        <span class="chico gris" data-acc-ubic>${esc(f.ubicMsg || 'Si estás en el lugar, tocá el botón. Desde la oficina podés pegar el link de Google Maps.')}</span>
      </div>
      <p class="nota">Pasa a la hoja Accesos de la planilla en la próxima sincronización (hasta 15 minutos). Funciona sin señal.</p>
      <button class="btn btn-primario btn-grande" type="submit">${f.modo === 'alta' ? 'Agregar acceso' : 'Guardar cambios'}</button>
      <button class="btn btn-secundario" type="button" data-accion="acc-volver">Cancelar</button>
    </form>
  </div>`;
}

// ---------------- Eventos ----------------

app.addEventListener('submit', async e => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  if (f.dataset.form === 'acceso') { guardarAccesoForm(); return; }
  if (f.dataset.form === 'login') {
    const d = Object.fromEntries(new FormData(f));
    if (!d.usuario || !d.clave) return vistaLogin('Completá usuario y contraseña.');
    const btn = f.querySelector('button'); btn.disabled = true; btn.textContent = 'Ingresando…';
    try {
      await db.ingresar(d.usuario, d.clave);
    } catch (err) {
      const c = err.code || '';
      vistaLogin(c.includes('network') ? 'Sin conexión. La primera vez necesitás señal para ingresar.'
        : c.includes('too-many') ? 'Demasiados intentos. Esperá unos minutos.'
        : 'Usuario o contraseña incorrectos.');
    }
  }
});

app.addEventListener('input', e => {
  if (e.target.matches('[data-buscar]')) { S.busqueda = e.target.value; pintarListaInicio(); }
  if (e.target.matches('[data-check-nuevo]')) S.checkNuevo = e.target.value;
  if (e.target.matches('[data-cert]') && S.cert) S.cert[e.target.dataset.cert] = e.target.value;
  if (e.target.matches('[data-acc]') && S.accForm) S.accForm.datos[e.target.dataset.acc] = e.target.value;
});

app.addEventListener('change', e => {
  if (e.target.matches('input[data-fotos]')) agregarFotos(e.target);
  if (e.target.matches('input[data-check]') && !esEmpresa()) {
    const z = zonasDe(S.lista).find(x => x.nombre === S.zona);
    if (!z) return;
    const fila = estadoCheck(z.id).filas.find(f => f.it.id === e.target.dataset.check);
    if (!fila || !fila.habilitado) { e.target.checked = !e.target.checked; return pintarListaInicio(); } // en escalera
    db.marcarCheck(z.id, z.nombre, e.target.dataset.check, e.target.checked, S.perfil)
      .catch(err => toast('No se pudo guardar: ' + (err.code === 'permission-denied' ? 'tu usuario no tiene permiso.' : err.message), 'error'));
  }
});

app.addEventListener('click', async e => {
  const el = e.target.closest('[data-accion]');
  if (!el) return;
  const acc = el.dataset.accion;
  if (acc === 'nada') return;
  if (esEmpresa() && SOLO_INTERNOS.includes(acc)) return; // empresa privada: solo consulta
  if (acc === 'cerrar-hoja') {
    if (el.classList.contains('velo') && e.target !== el) return;
    if (S.wpp && S.wpp.reloj != null) navigator.geolocation.clearWatch(S.wpp.reloj);
    S.hoja = null; S.confirmar = null; S.wpp = null; limpiarCert(); conservarScroll(vistaTramo); return;
  }
  if (acc === 'salir') { limpiarSubs(); await db.salir(); location.hash = '#/'; return; }
  if (acc === 'reiniciar') { location.reload(); return; }
  if (acc === 'check-toggle') { S.checkAbierto = !S.checkAbierto; guardarPref('poda-check', S.checkAbierto ? '1' : ''); if (!S.checkAbierto) { S.checkEditar = false; S.checkBorrar = null; } pintarListaInicio(); return; }
  if (acc === 'check-editar') { S.checkEditar = !S.checkEditar; S.checkBorrar = null; pintarListaInicio(); return; }
  if (acc === 'check-agregar') { agregarItemCheck(); return; }
  if (acc === 'check-no-borrar') { S.checkBorrar = null; pintarListaInicio(); return; }
  if (acc === 'check-borrar') {
    const id = el.dataset.id;
    if (S.checkBorrar !== id) { S.checkBorrar = id; pintarListaInicio(); return; } // primero pide confirmar
    S.checkBorrar = null;
    db.borrarItemCheck(id).catch(err => toast('No se pudo eliminar: ' + (err.code === 'permission-denied' ? 'tu usuario no tiene permiso.' : err.message), 'error'));
    pintarListaInicio();
    return;
  }
  if (acc === 'instalar' && S.instalar) { S.instalar.prompt(); S.instalar = null; refrescarAvisos(); return; }

  if (acc === 'acc-nuevo' || acc === 'acc-editar') {
    const t = tramoActual(); if (!t) return;
    const linea = S.lineas['L' + t.lineaId];
    if (acc === 'acc-nuevo') {
      const otros = (linea && linea.accesos) || [];
      S.accForm = { modo: 'alta', id: nuevoIdAcceso(), datos: {
        zonaPoda: masRepetido(otros.map(a => a.zonaPoda)),
        privado: masRepetido([...otros.map(a => a.privado), ...((linea && linea.privados) || [])]) } };
    } else {
      const a = accesosConCambios(linea, t.lineaId, S.accPend).find(x => x.id === el.dataset.id);
      if (!a) return;
      const datos = {}; [...CAMPOS_ACCESO.map(c => c.k), 'ubic'].forEach(k => { datos[k] = a[k] || ''; });
      S.accForm = { modo: 'edicion', id: a.id, datos };
    }
    S.hoja = 'acceso'; conservarScroll(vistaTramo);
    return;
  }
  if (acc === 'acc-volver') {
    if (el.classList.contains('velo') && e.target !== el) return;
    if (S.accForm && S.accForm.reloj != null) navigator.geolocation.clearWatch(S.accForm.reloj);
    S.accForm = null; S.hoja = 'accesos'; conservarScroll(vistaTramo); return;
  }
  if (acc === 'acc-ubic') { ubicacionAcceso(); return; }
  if (acc === 'acc-borrar') {
    const t = tramoActual(); if (!t) return;
    const linea = S.lineas['L' + t.lineaId];
    const a = accesosConCambios(linea, t.lineaId, S.accPend).find(x => x.id === el.dataset.id);
    if (!a) return;
    const nombre = a.desde || a.hasta ? `vanos ${a.desde}${a.hasta ? ' – ' + a.hasta : ''}` : 'este acceso';
    if (!confirm(`¿Borrar el acceso de ${nombre}${a.candado ? ' (candado ' + a.candado + ')' : ''}?\n\nSe borra también de la hoja Accesos de la planilla.`)) return;
    db.guardarAcceso('baja', { accesoId: a.id, lineaId: t.lineaId, lineaNombre: t.linea, datos: {} }, S.perfil)
      .catch(err => toast('No se pudo borrar: ' + err.message, 'error'));
    toast('Acceso borrado', 'ok');
    conservarScroll(vistaTramo);
    return;
  }
  if (acc === 'filtro') { S.filtro = el.dataset.valor; conservarScroll(vistaTramo); return; }
  if (acc === 'ir-peligrosa') { S.filtroAlAbrir = 'peligrosa'; location.hash = '#/t/' + encodeURIComponent(el.dataset.id); return; }
  if (acc === 'enviar-wpp') {
    const ta = app.querySelector('[data-wpp]');
    const texto = (ta ? ta.value : (S.wpp && S.wpp.texto) || '').trim();
    // se agrega la ubicación del celular (tomada mientras se mostraba este mensaje)
    const ubic = S.wpp ? S.wpp.ubic : null;
    if (texto) window.open('https://wa.me/?text=' + encodeURIComponent(texto + '\n' + textoUbicacion(ubic && ubic.ok ? ubic : null)), '_blank', 'noopener');
    if (S.wpp && S.wpp.reloj != null) navigator.geolocation.clearWatch(S.wpp.reloj);
    S.wpp = null; S.hoja = null; conservarScroll(vistaTramo);
    return;
  }
  if (acc === 'elegir') {
    const k = el.dataset.clave;
    S.seleccion.has(k) ? S.seleccion.delete(k) : S.seleccion.add(k);
    conservarScroll(vistaTramo);
    return;
  }
  if (acc === 'todos') {
    const t = tramoActual(); const fs = filtrosDe(t); const f = fs.find(x => x.id === S.filtro) || fs[0];
    vanosDeTramo(t).filter(f.pasa).forEach(v => S.seleccion.add(v.clave));
    conservarScroll(vistaTramo); return;
  }
  if (acc === 'ninguno') { S.seleccion = new Set(); conservarScroll(vistaTramo); return; }
  if (acc === 'hoja-estado') {
    S.hoja = 'estado'; S.confirmar = null;
    // limpieza: arranca con las observaciones que tienen en común los vanos elegidos
    const t = tramoActual();
    if (t && esLimpieza(t)) {
      const listas = [...S.seleccion].map(k => leerLimpieza(t.vanos[k].estado).obs);
      S.obsSel = new Set(listas.length ? listas.reduce((a, b) => a.filter(x => b.includes(x))) : []);
    }
    conservarScroll(vistaTramo); return;
  }
  if (acc === 'obs-toggle') {
    const id = el.dataset.valor;
    S.obsSel.has(id) ? S.obsSel.delete(id) : S.obsSel.add(id);
    conservarScroll(vistaTramo); return;
  }
  if (acc === 'obs-guardar') return aplicar(textoLimpieza([...S.obsSel]));
  if (acc === 'cat') {
    S.cat = el.dataset.valor === 'limpieza' ? 'limpieza' : 'poda'; guardarPref('poda-cat', S.cat);
    const m = app.querySelector('.scroll'); if (m) m.scrollTop = 0;
    pintarListaInicio(); return;
  }
  if (acc === 'accesos') { S.hoja = 'accesos'; conservarScroll(vistaTramo); return; }
  if (acc === 'tema') {
    const nuevo = temaActual() === 'oscuro' ? 'claro' : 'oscuro';
    aplicarTema(nuevo); guardarPref('poda-tema', nuevo);
    el.outerHTML = botonTema();
    return;
  }
  if (acc === 'zona') {
    S.zona = el.dataset.valor || ''; guardarPref('poda-zona', S.zona);
    const m = app.querySelector('.scroll'); if (m) m.scrollTop = 0;
    pintarListaInicio();
    return;
  }
  if (acc === 'cert') { abrirCert(tramoActual()); S.hoja = 'cert'; conservarScroll(vistaTramo); return; }
  if (acc === 'generar-pdf') return generarCert();
  if (acc === 'compartir-pdf') {
    try {
      await navigator.share({ files: [S.cert.archivo], title: S.cert.nombre });
    } catch (err) {
      if (err.name !== 'AbortError') toast('No se pudo compartir: ' + err.message, 'error');
    }
    return;
  }
  if (acc === 'ver-cola') {
    if (ruta().a !== 't') { S.hojaInicio = 'cola'; return pintarCola(); }
    S.hoja = 'cola'; conservarScroll(vistaTramo); return;
  }
  if (acc === 'enviar-cola') { enviarFotos({ avisar: true }); return; }
  if (acc === 'descartar-foto') {
    await fotos.descartar(el.dataset.id);
    await refrescarCola();
    if (S.hojaInicio === 'cola') pintarCola();
    return;
  }
  if (acc === 'cancelar') { S.confirmar = null; conservarScroll(vistaTramo); return; }
  if (acc === 'estado') {
    const estado = el.dataset.valor;
    // Certificar, o cambiar muchos vanos juntos, pide confirmación
    if (estado === CERTIFICADO || S.seleccion.size > 1) { S.confirmar = estado; conservarScroll(vistaTramo); return; }
    return aplicar(estado);
  }
  if (acc === 'aplicar') return aplicar(el.dataset.valor);
});

/** Busca la posición GPS mientras se muestra el mensaje de WhatsApp (se sigue afinando). */
function buscarUbicacion(w) {
  if (!('geolocation' in navigator)) { w.ubic = { error: 'Este equipo no da la ubicación' }; return; }
  const pintar = () => { const el = app.querySelector('[data-ubic]'); if (el && S.wpp === w) el.innerHTML = textoEstadoUbic(w.ubic); };
  try {
    w.reloj = navigator.geolocation.watchPosition(p => {
      w.ubic = { ok: true, lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy };
      pintar();
    }, err => {
      if (w.ubic && w.ubic.ok) return;
      w.ubic = { error: err.code === 1 ? 'Sin permiso de ubicación (se envía sin ubicación)' : 'No se pudo obtener la ubicación (se envía sin ubicación)' };
      pintar();
    }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 });
  } catch (_) { w.ubic = { error: 'No se pudo obtener la ubicación' }; }
}

function textoEstadoUbic(u) {
  if (!u || u.buscando) return '📍 Buscando la ubicación del celular…';
  if (u.ok) return `📍 Se agrega la ubicación actual (±${Math.round(u.acc)} m)`;
  return `📍 ${esc(u.error || 'Ubicación no disponible')}`;
}

/** Toma la ubicación actual del celular para el acceso que se está cargando. */
function ubicacionAcceso() {
  const f = S.accForm; if (!f) return;
  const msg = m => { f.ubicMsg = m; const el = app.querySelector('[data-acc-ubic]'); if (el) el.textContent = m; };
  if (!('geolocation' in navigator)) return msg('Este equipo no da la ubicación.');
  msg('Buscando la ubicación del celular…');
  navigator.geolocation.getCurrentPosition(p => {
    if (S.accForm !== f) return;
    const v = p.coords.latitude.toFixed(6) + ', ' + p.coords.longitude.toFixed(6);
    f.datos.ubic = v;
    const i = app.querySelector('[data-acc="ubic"]'); if (i) i.value = v;
    msg(`Ubicación tomada (±${Math.round(p.coords.accuracy)} m).`);
  }, err => msg(err.code === 1 ? 'Sin permiso de ubicación: habilitalo en el navegador o pegá el link.' : 'No se pudo obtener la ubicación. Probá de nuevo o pegá el link.'),
  { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
}

function guardarAccesoForm() {
  const f = S.accForm, t = tramoActual();
  if (!f || !t) return;
  // lo último escrito en pantalla
  app.querySelectorAll('[data-acc]').forEach(i => { f.datos[i.dataset.acc] = i.value; });
  const d = {};
  Object.keys(f.datos).forEach(k => { d[k] = String(f.datos[k] || '').trim(); });
  if (!['desde', 'hasta', 'candado', 'campo', 'dueno', 'telDueno', 'encargado', 'telEncargado', 'extra'].some(k => d[k])) {
    return toast('Completá al menos un dato del acceso (vanos, candado, campo o contacto).', 'error');
  }
  const u = leerUbicacion(d.ubic);
  if (u && u.invalida) return toast('La ubicación no se entiende: pegá un link de Google Maps o coordenadas como -31.41, -64.18.', 'error');
  if (u && u.lat != null) d.ubic = u.lat.toFixed(6) + ',' + u.lng.toFixed(6);
  db.guardarAcceso(f.modo, { accesoId: f.id, lineaId: t.lineaId, lineaNombre: t.linea, datos: d }, S.perfil)
    .catch(err => toast('No se pudo guardar: ' + err.message, 'error'));
  toast(f.modo === 'alta' ? 'Acceso agregado' : 'Acceso guardado', 'ok');
  S.accForm = null; S.hoja = 'accesos'; conservarScroll(vistaTramo);
}

function aplicar(estado) {
  const t = tramoActual();
  const claves = [...S.seleccion];
  if (!t || !claves.length) return;
  db.cambiarEstados(t, claves, estado, S.perfil)
    .catch(err => toast('No se pudo guardar: ' + (err.code === 'permission-denied' ? 'tu usuario no tiene permiso.' : err.message), 'error'));
  // Después de guardar se ofrece (no se manda solo) el aviso por WhatsApp
  const vanos = claves.map(k => ({ clave: k, ...t.vanos[k] })).sort((a, b) => (a.o || 0) - (b.o || 0));
  const empresas = [...new Set(vanos.map(v => v.empresa).filter(Boolean))];
  S.wpp = { texto: mensajeWpp({ tramo: t, vanos, estado, empresa: empresas.join(', ') }),
    n: claves.length, estado: esLimpieza(t) ? aspectoVano(t, { estado }).largo : estado, ubic: { buscando: true } };
  buscarUbicacion(S.wpp);
  S.seleccion = new Set(); S.hoja = 'wpp'; S.confirmar = null; // la hoja ya confirma que se guardó
  if (navigator.vibrate) navigator.vibrate(30);
  conservarScroll(vistaTramo);
}

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-check-nuevo]')) { e.preventDefault(); agregarItemCheck(); return; }
  if (e.key === 'Escape' && S.hoja) { S.hoja = null; S.confirmar = null; limpiarCert(); conservarScroll(vistaTramo); }
  if (e.key === 'Escape' && S.hojaInicio) cerrarCola();
});

// En la pantalla de inicio la lista de fotos se muestra encima, sin cambiar de pantalla.
function pintarCola() {
  cerrarCola(false);
  const d = document.createElement('div');
  d.dataset.colaInicio = '';
  d.innerHTML = hojaCola();
  d.addEventListener('click', e => {
    const el = e.target.closest('[data-accion]');
    if (!el) return;
    if (el.dataset.accion === 'cerrar-hoja' && (!el.classList.contains('velo') || e.target === el)) { e.stopPropagation(); cerrarCola(); }
  });
  app.appendChild(d);
}
function cerrarCola(todo = true) {
  app.querySelectorAll('[data-cola-inicio]').forEach(x => x.remove());
  if (todo) S.hojaInicio = null;
}

// ---------------- Inicio de la app ----------------

function avisoReinicio(msg) {
  if (document.querySelector('.aviso-reinicio')) return;
  const d = document.createElement('div');
  d.className = 'aviso aviso-rojo aviso-reinicio';
  d.innerHTML = `<div><strong>Algo falló</strong><span>${esc(msg)}</span></div><button class="btn btn-chico" data-accion="reiniciar">Reintentar</button>`;
  d.querySelector('button').addEventListener('click', () => location.reload());
  document.body.appendChild(d);
}
window.addEventListener('unhandledrejection', e => avisoReinicio(e.reason && (e.reason.message || e.reason)));
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.instalar = e; refrescarAvisos(); });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(err => console.warn('SW', err)));
}

function escucharDatos() {
  limpiarSubs();
  S.cargado = false; S.errorDatos = null;
  if (esEmpresa()) {
    // Empresa privada: solo su documento (sus vanos). No lee tramos, líneas, accesos ni check list.
    S.subs.push(db.escucharEmpresa(S.perfil.empresaId, (tramos, meta) => {
      S.tramos = Object.fromEntries(tramos.map(t => [t.id, t]));
      S.lista = tramos; S.meta = meta; S.cargado = true; S.errorDatos = null;
      repintar(); refrescarAvisos();
    }, err => {
      console.error(err);
      S.errorDatos = err.code === 'permission-denied' ? 'Tu usuario no tiene permiso para ver los vanos de la empresa.' : err.message;
      S.cargado = true;
      repintar();
    }));
    return;
  }
  S.subs.push(db.escucharTramos((tramos, meta) => {
    S.tramos = Object.fromEntries(tramos.map(t => [t.id, t]));
    S.lista = tramos;
    S.meta = meta;
    S.cargado = true; S.errorDatos = null;
    repintar();
  }, err => {
    console.error(err);
    S.errorDatos = err.code === 'permission-denied' ? 'Tu usuario no tiene permiso para ver los tramos.' : err.message;
    S.cargado = true;
    repintar();
  }));
  S.subs.push(db.escucharAccesosPendientes(lista => {
    S.accPend = lista;
    if (ruta().a === 't' && S.hoja === 'accesos') conservarScroll(vistaTramo);
  }, err => console.warn('accesos', err)));
  S.subs.push(db.escucharChecklist(c => { S.check = c; if (ruta().a !== 't' && !S.hoja) pintarListaInicio(); },
    err => console.warn('checklist', err)));
  S.subs.push(db.escucharLineas(lineas => {
    S.lineas = lineas;
    if (ruta().a === 't' && S.hoja === 'accesos') conservarScroll(vistaTramo);
  }, err => console.warn('lineas', err)));
}

vistaCargando();
db.alCambiarSesion(async user => {
  S.user = user;
  if (!user) { limpiarSubs(); if (S.perfilSub) { S.perfilSub(); S.perfilSub = null; } S.perfil = null; S.tramos = {}; S.lista = []; return enrutar(); }
  vistaCargando('Cargando tu usuario…');
  S.perfil = await db.obtenerPerfil(user);
  // Perfil en vivo: si le sacan el acceso (o lo desactivan) mientras usa la app, sale al instante
  if (S.perfilSub) { S.perfilSub(); S.perfilSub = null; }
  if (S.perfil && !esDueno()) {
    S.perfilSub = db.escucharMiPerfil(user.uid, d => {
      if (!d || !S.perfil) return;
      const podia = puedeUsar();
      S.perfil = { ...S.perfil, activo: d.activo, rol: d.rol, permisos: d.permisos, empresa: d.empresa, empresaId: d.empresaId };
      const puede = puedeUsar();
      if (podia && !puede) { limpiarSubs(); S.tramos = {}; S.lista = []; S.cargado = false; enrutar(); }
      else if (!podia && puede) { escucharDatos(); enrutar(); }
    });
  }
  if (puedeUsar()) escucharDatos();
  enrutar();
  // Fotos que hayan quedado en cola en el equipo (versiones anteriores): se descartan, ya no se envían
  fotos.listar().then(l => Promise.all(l.map(it => fotos.descartar(it.id)))).catch(() => null);
  // Deja guardada la librería del PDF para poder generar certificados sin señal
  if (puedeUsar() && !esEmpresa() && navigator.onLine) setTimeout(() => import('pdf-lib').catch(() => null), 4000);
});
