/* =========================================================================
   util.js — Utilidades compartidas
   ========================================================================= */

/* ---------- Fechas (formato YYYY-MM-DD, sin zona horaria) --------------- */

function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function sumarDias(iso, dias) {
  const [a, m, d] = iso.split('-').map(Number);
  const f = new Date(a, m - 1, d);
  f.setDate(f.getDate() + dias);
  return `${f.getFullYear()}-${pad2(f.getMonth() + 1)}-${pad2(f.getDate())}`;
}

/** "2026-08-07" → "07/08/2026" */
function fechaCorta(iso) {
  if (!iso) return '';
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

/** "2026-08-07" → "vie 07 ago" */
function fechaEtiqueta(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const f = new Date(a, m - 1, d);
  const dias  = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${dias[f.getDay()]} ${pad2(d)} ${meses[m - 1]}`;
}

function diasDesde(iso) {
  const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  const f = new Date(a, m - 1, d);
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  return Math.round((hoy - f) / 86400000);
}

/** Lunes de la semana a la que pertenece la fecha. Agrupa el ingreso semanal. */
function lunesDeLaSemana(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const f = new Date(a, m - 1, d);
  const dia = (f.getDay() + 6) % 7;      // lunes = 0 … domingo = 6
  f.setDate(f.getDate() - dia);
  return `${f.getFullYear()}-${pad2(f.getMonth() + 1)}-${pad2(f.getDate())}`;
}

/* ---------- Números ----------------------------------------------------- */

function fmt(n) {
  return (Number(n) || 0).toLocaleString('es-GT');
}

function fmtPromedio(n) {
  return (Number(n) || 0).toLocaleString('es-GT', {
    minimumFractionDigits: 1, maximumFractionDigits: 1,
  });
}

function fmtCompacto(n) {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (Math.abs(v) >= 1e4) return (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return v.toLocaleString('es-GT', { maximumFractionDigits: 0 });
}

/** Devuelve "—" en vez de 0% cuando no hay base sobre la cual calcular. */
function porcentaje(parte, total, decimales = 1) {
  if (!total) return '—';
  return ((parte / total) * 100).toFixed(decimales) + '%';
}

/* ---------- Teléfono ---------------------------------------------------- */

/** Deja solo dígitos. Es la forma canónica para detectar duplicados. */
function soloDigitos(tel) {
  return String(tel || '').replace(/\D/g, '');
}

/** 10 dígitos → "(801) 555-0143". Cualquier otra cosa se deja como viene. */
function fmtTelefono(tel) {
  const d = soloDigitos(tel);
  if (d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 11 && d[0] === '1') {
    return `+1 (${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`;
  }
  return String(tel || '');
}

function telefonoValido(tel) {
  const d = soloDigitos(tel);
  return d.length === 10 || (d.length === 11 && d[0] === '1');
}

/* ---------- Texto ------------------------------------------------------- */

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/** Normaliza para buscar: sin acentos, sin mayúsculas. */
function normalizar(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
}

function nombreCompleto(r) {
  return `${r.nombre || ''} ${r.apellido || ''}`.trim();
}

/* ---------- DOM --------------------------------------------------------- */

const $  = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

function el(tag, attrs = {}, hijos = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const h of [].concat(hijos)) {
    if (h == null) continue;
    n.appendChild(typeof h === 'string' ? document.createTextNode(h) : h);
  }
  return n;
}

function opciones(select, lista, { vacio = null, valorActual = '' } = {}) {
  select.innerHTML = '';
  if (vacio !== null) select.appendChild(el('option', { value: '', text: vacio }));
  for (const it of lista) {
    const valor = typeof it === 'string' ? it : it.valor;
    const texto = typeof it === 'string' ? it : it.texto;
    select.appendChild(el('option', { value: valor, text: texto }));
  }
  if (valorActual) select.value = valorActual;
}

/* ---------- Avisos ------------------------------------------------------ */

let _avisoTimer = null;

function aviso(mensaje, tipo = 'ok') {
  const zona = $('#aviso');
  zona.className = `aviso aviso--${tipo} is-visible`;
  zona.textContent = mensaje;
  clearTimeout(_avisoTimer);
  _avisoTimer = setTimeout(() => zona.classList.remove('is-visible'), 4500);
}

/* ---------- Identificadores --------------------------------------------- */

function nuevoId() {
  return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
