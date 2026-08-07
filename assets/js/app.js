/* =========================================================================
   app.js — Lógica de la aplicación
   Control de Reclutamiento · Gladiator's Team
   ========================================================================= */

const App = {
  agentes: [],       // catálogo completo
  reclutas: [],      // todos los reclutas, cargados una vez
  statsFiltrados: [],// subconjunto del periodo en Estadísticas
  editando: null,    // recluta cargado en el formulario, si lo hay
  filtros: { agenteId: '', estatus: '', estado: '', texto: '' },
};

/* =========================================================================
   TEMA
   ========================================================================= */

function iniciarTema() {
  const guardado = localStorage.getItem('rec_tema');
  if (guardado) document.documentElement.setAttribute('data-theme', guardado);

  $('#btnTema').addEventListener('click', () => {
    const nuevo = Charts.paleta().oscuro ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', nuevo);
    localStorage.setItem('rec_tema', nuevo);
    Charts.notificarTema();
  });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (!document.documentElement.hasAttribute('data-theme')) Charts.notificarTema();
  });
}

/* =========================================================================
   PESTAÑAS
   ========================================================================= */

function iniciarPestanas() {
  $$('.pestana').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('.pestana').forEach(b => {
        b.classList.remove('is-activa');
        b.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('is-activa');
      btn.setAttribute('aria-selected', 'true');

      $$('.panel').forEach(p => p.classList.remove('is-activa'));
      $('#' + btn.dataset.panel).classList.add('is-activa');

      if (btn.dataset.panel === 'panel-estadisticas') refrescarStats();
      if (btn.dataset.panel === 'panel-agentes')      refrescarPanelAgentes();
    });
  });
}

function irAPestana(panel) {
  $(`.pestana[data-panel="${panel}"]`).click();
}

/* =========================================================================
   SESIÓN Y PERMISOS
   ========================================================================= */

function iniciarSesion() {
  $('#btnSesion').addEventListener('click', () => {
    if (Sesion.rol() === 'ninguno') abrirDlgSesion();
    else {
      Sesion.salir();
      aplicarPermisos();
      aviso('Sesión cerrada.', 'info');
    }
  });

  $('#btnEntrarDesdeCarga').addEventListener('click', abrirDlgSesion);
  $('#btnEntrarDesdeAgentes').addEventListener('click', abrirDlgSesion);

  $('#formSesion').addEventListener('submit', async e => {
    e.preventDefault();
    const pin = $('#s_pin').value.trim();
    if (!pin) return aviso('Escribe el PIN.', 'error');

    try {
      const rol = await Store.validarPin(pin);
      if (rol === 'ninguno') return aviso('PIN incorrecto.', 'error');

      Sesion.entrar(pin, rol);
      $('#s_pin').value = '';
      $('#dlgSesion').close();
      aplicarPermisos();
      aviso(`Entraste como ${Sesion.etiqueta().toLowerCase()}.`);
    } catch (err) {
      aviso(err.message, 'error');
    }
  });
}

function abrirDlgSesion() {
  if (Store.esDemo) {
    const pista = $('#pistaPines');
    pista.hidden = false;
    pista.textContent = `Modo de prueba — supervisor: ${CONFIG.PIN_SUPERVISOR_DEMO} · ` +
                        `administrador: ${CONFIG.PIN_ADMIN_DEMO}. Cámbialos en assets/js/config.js.`;
  }
  $('#dlgSesion').showModal();
  $('#s_pin').focus();
}

/** Refleja el rol vigente en toda la interfaz. */
function aplicarPermisos() {
  const rol = Sesion.rol();

  $('#sesionRol').textContent    = Sesion.etiqueta();
  $('#sesionAccion').textContent = rol === 'ninguno' ? 'Entrar' : 'Salir';
  $('#btnSesion').classList.toggle('is-activa', rol !== 'ninguno');

  $('#bloqueoCarga').hidden = Sesion.puedeCargar();
  $('#zonaCarga').hidden    = !Sesion.puedeCargar();

  $('#bloqueoAgentes').hidden = Sesion.esAdmin();
  $('#zonaAgentes').hidden    = !Sesion.esAdmin();

  // Las acciones de las tablas dependen del rol: hay que repintarlas.
  pintarRecientes();
  pintarListado();
  if ($('#panel-agentes').classList.contains('is-activa')) refrescarPanelAgentes();
}

/* =========================================================================
   PANEL CARGAR RECLUTA
   ========================================================================= */

function iniciarFormRecluta() {
  opciones($('#r_estado'), ESTADOS_US, { vacio: 'Selecciona el estado…' });
  opciones($('#r_urgencia'), URGENCIAS.map(u => u.label), { valorActual: URGENCIA_INICIAL });
  $('#r_fecha').value = hoyISO();
  $('#r_fecha').max   = hoyISO();

  // Aviso de duplicado al salir del campo de teléfono.
  $('#r_telefono').addEventListener('blur', revisarDuplicado);
  $('#r_telefono').addEventListener('input', () => {
    $('#avisoTelefono').hidden = true;
    $('#r_telefono').closest('.campo').classList.remove('tiene-error');
  });

  $('#formRecluta').addEventListener('submit', async e => {
    e.preventDefault();
    await guardarRecluta();
  });

  $('#btnLimpiarRecluta').addEventListener('click', () => limpiarFormRecluta());
  $('#btnCancelarEdicion').addEventListener('click', () => limpiarFormRecluta());
}

/** Marca un campo como inválido y devuelve false. */
function exigir(idCampo, condicion, mensaje) {
  const campo = $(idCampo).closest('.campo');
  campo.classList.toggle('tiene-error', !condicion);
  if (!condicion) {
    aviso(mensaje, 'error');
    $(idCampo).focus();
  }
  return condicion;
}

async function revisarDuplicado() {
  const tel = $('#r_telefono').value.trim();
  const zona = $('#avisoTelefono');
  if (!tel || !telefonoValido(tel)) return;

  const previo = await Store.buscarPorTelefono(tel, App.editando ? App.editando.id : '');
  if (!previo) { zona.hidden = true; return; }

  zona.hidden = false;
  zona.innerHTML = `⚠️ Este teléfono ya fue cargado el ${esc(fechaCorta(previo.fecha))} ` +
                   `por <strong>${esc(previo.agenteNombre)}</strong> ` +
                   `(${esc(nombreCompleto(previo))} — ${esc(previo.estatus)}).`;
}

async function guardarRecluta() {
  const btn = $('#btnGuardarRecluta');

  const nombre   = $('#r_nombre').value.trim();
  const apellido = $('#r_apellido').value.trim();
  const telefono = $('#r_telefono').value.trim();
  const agenteId = $('#r_agente').value;
  const estado   = $('#r_estado').value;

  if (!exigir('#r_nombre',   nombre,   'Escribe el nombre del recluta.')) return;
  if (!exigir('#r_apellido', apellido, 'Escribe el apellido del recluta.')) return;
  if (!exigir('#r_telefono', telefonoValido(telefono),
      'El teléfono debe tener 10 dígitos.')) return;
  if (!exigir('#r_agente',   agenteId, 'Selecciona el agente que refiere.')) return;
  if (!exigir('#r_estado',   estado,   'Selecciona el estado donde vive.')) return;

  // Duplicado: se avisa y se pide confirmación, no se bloquea. A veces una
  // misma persona vuelve a aplicar y el equipo quiere el registro nuevo.
  const previo = await Store.buscarPorTelefono(telefono, App.editando ? App.editando.id : '');
  if (previo) {
    const ok = await confirmar({
      titulo: 'Teléfono duplicado',
      texto: `Ese número ya está registrado a nombre de ${nombreCompleto(previo)}, ` +
             `cargado por ${previo.agenteNombre} el ${fechaCorta(previo.fecha)}. ` +
             `¿Aun así quieres guardarlo?`,
      etiquetaOk: 'Guardar de todos modos',
    });
    if (!ok) return;
  }

  const agente = App.agentes.find(a => a.id === agenteId);
  const datos = {
    fecha: $('#r_fecha').value || hoyISO(),
    nombre, apellido,
    telefono: soloDigitos(telefono),
    agenteId,
    agenteNombre: agente ? agente.nombre : '',
    estadoUbicacion: estado,
    urgencia: $('#r_urgencia').value,
    comentario: $('#r_comentario').value.trim(),
  };

  btn.disabled = true;
  try {
    if (App.editando) {
      await Store.actualizarRecluta(App.editando.id, datos);
      aviso(`Datos de ${nombre} ${apellido} corregidos.`);
    } else {
      await Store.crearRecluta(datos);
      aviso(`${nombre} ${apellido} cargado como pendiente por llamar.`);
    }
    limpiarFormRecluta();
    await recargarReclutas();
  } catch (err) {
    aviso(err.message, 'error');
  } finally {
    btn.disabled = false;
  }
}

function limpiarFormRecluta() {
  ['#r_nombre', '#r_apellido', '#r_telefono', '#r_comentario'].forEach(s => { $(s).value = ''; });
  $('#r_agente').value   = '';
  $('#r_estado').value   = '';
  $('#r_urgencia').value = URGENCIA_INICIAL;
  $('#r_fecha').value    = hoyISO();
  $('#avisoTelefono').hidden = true;
  $$('.campo').forEach(c => c.classList.remove('tiene-error'));

  App.editando = null;
  $('#tituloFormRecluta').textContent  = 'Nuevo recluta';
  $('#btnGuardarRecluta').textContent  = 'Cargar recluta';
  $('#btnCancelarEdicion').hidden      = true;
}

/** Carga un recluta existente en el formulario para corregir sus datos. */
function editarRecluta(rec) {
  if (!Sesion.puedeCargar()) return aviso('Necesitas PIN de supervisor.', 'error');

  irAPestana('panel-cargar');
  App.editando = rec;

  $('#r_nombre').value     = rec.nombre;
  $('#r_apellido').value   = rec.apellido;
  $('#r_telefono').value   = fmtTelefono(rec.telefono);
  $('#r_estado').value     = rec.estadoUbicacion;
  $('#r_urgencia').value   = rec.urgencia || URGENCIA_INICIAL;
  $('#r_comentario').value = rec.comentario || '';
  $('#r_fecha').value      = rec.fecha;

  $('#r_agente').value = rec.agenteId;
  // Un agente inactivo no está en el desplegable: se agrega temporalmente.
  if ($('#r_agente').value !== rec.agenteId) {
    $('#r_agente').appendChild(el('option', {
      value: rec.agenteId, text: rec.agenteNombre + ' (inactivo)',
    }));
    $('#r_agente').value = rec.agenteId;
  }

  $('#tituloFormRecluta').textContent = `Corrigiendo a ${nombreCompleto(rec)}`;
  $('#btnGuardarRecluta').textContent = 'Guardar cambios';
  $('#btnCancelarEdicion').hidden     = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function eliminarRecluta(rec) {
  if (!Sesion.puedeCargar()) return aviso('Necesitas PIN de supervisor.', 'error');

  const ok = await confirmar({
    titulo: 'Eliminar recluta',
    texto: `Se eliminará a ${nombreCompleto(rec)}, cargado por ${rec.agenteNombre} ` +
           `el ${fechaCorta(rec.fecha)}. Esta acción no se puede deshacer.`,
    etiquetaOk: 'Eliminar',
  });
  if (!ok) return;

  try {
    await Store.eliminarRecluta(rec.id);
    aviso('Recluta eliminado.');
    if (App.editando && App.editando.id === rec.id) limpiarFormRecluta();
    await recargarReclutas();
  } catch (err) {
    aviso(err.message, 'error');
  }
}

function pintarRecientes() {
  const tabla = $('#tablaRecientes');
  if (!tabla) return;
  tabla.innerHTML = '';

  const recs = App.reclutas.slice(0, 10);
  if (!recs.length) {
    tabla.appendChild(el('tbody', {}, [
      el('tr', {}, [el('td', { class: 'vacio', text: 'Todavía no hay reclutas cargados.' })]),
    ]));
    return;
  }

  tabla.appendChild(el('thead', {}, [
    el('tr', {}, [
      el('th', { text: 'Fecha' }), el('th', { text: 'Recluta' }),
      el('th', { text: 'Teléfono' }), el('th', { text: 'Agente' }),
      el('th', { text: 'Estatus' }), el('th', { class: 'acc', text: '' }),
    ]),
  ]));

  tabla.appendChild(el('tbody', {}, recs.map(r =>
    el('tr', {}, [
      el('td', { text: fechaCorta(r.fecha) }),
      el('td', { text: nombreCompleto(r) }),
      el('td', { text: fmtTelefono(r.telefono) }),
      el('td', { text: r.agenteNombre }),
      el('td', {}, [insigniaEstatus(r)]),
      el('td', { class: 'acc' }, accionesRecluta(r, { conEstatus: false })),
    ])
  )));
}

/* =========================================================================
   PANEL RECLUTAS
   ========================================================================= */

function iniciarListado() {
  opciones($('#f_estatus'), ESTATUS.map(e => e.label), { vacio: 'Todos los estatus' });
  opciones($('#f_estado'),  ESTADOS_US,                { vacio: 'Todos los estados' });

  $('#f_agente').addEventListener('change',  e => { App.filtros.agenteId = e.target.value; pintarListado(); });
  $('#f_estatus').addEventListener('change', e => { App.filtros.estatus  = e.target.value; pintarListado(); });
  $('#f_estado').addEventListener('change',  e => { App.filtros.estado   = e.target.value; pintarListado(); });
  $('#f_buscar').addEventListener('input',   e => { App.filtros.texto    = e.target.value; pintarListado(); });
  $('#chkAgrupar').addEventListener('change', pintarListado);
  $('#btnCSV').addEventListener('click', exportarCSV);
}

function reclutasFiltrados() {
  const f = App.filtros;
  const texto = normalizar(f.texto);
  const digitos = soloDigitos(f.texto);

  return App.reclutas.filter(r => {
    if (f.agenteId && r.agenteId !== f.agenteId) return false;
    if (f.estatus  && r.estatus  !== f.estatus)  return false;
    if (f.estado   && r.estadoUbicacion !== f.estado) return false;
    if (!texto) return true;

    const coincideNombre = normalizar(nombreCompleto(r)).includes(texto);
    const coincideTel = digitos.length >= 3 && soloDigitos(r.telefono).includes(digitos);
    return coincideNombre || coincideTel;
  });
}

/** Fichas de conteo por estatus. Además de informar, filtran al hacer clic. */
function pintarResumenEstatus() {
  const cont = $('#resumenEstatus');
  cont.innerHTML = '';

  // El conteo ignora el filtro de estatus, pero respeta los demás.
  const guardado = App.filtros.estatus;
  App.filtros.estatus = '';
  const base = reclutasFiltrados();
  App.filtros.estatus = guardado;

  const fichas = [{ label: 'Todos', conteo: base.length, valor: '' }].concat(
    ESTATUS.map(e => ({
      label: e.label,
      conteo: base.filter(r => r.estatus === e.label).length,
      valor: e.label,
    }))
  );

  for (const f of fichas) {
    cont.appendChild(el('button', {
      class: 'ficha' + (App.filtros.estatus === f.valor ? ' is-activa' : ''),
      type: 'button',
      onclick: () => {
        App.filtros.estatus = f.valor;
        $('#f_estatus').value = f.valor;
        pintarListado();
      },
    }, [
      el('span', { class: 'ficha-num', text: fmt(f.conteo) }),
      el('span', { class: 'ficha-etq', text: f.label }),
    ]));
  }
}

function insigniaEstatus(rec) {
  const est = estatusPorLabel(rec.estatus);
  const puede = Sesion.esAdmin();

  const attrs = {
    class: `insignia insignia--${est.tono}` + (puede ? ' insignia-boton' : ''),
    text: est.label,
    title: rec.estatusFecha
      ? `Cambiado el ${fechaCorta(rec.estatusFecha)}${rec.estatusPor ? ' por ' + rec.estatusPor : ''}`
      : 'Sin cambios de estatus todavía',
  };

  if (!puede) return el('span', attrs);
  return el('button', { ...attrs, type: 'button', onclick: () => abrirDlgEstatus(rec) });
}

function insigniaUrgencia(rec) {
  const u = URGENCIAS.find(x => x.label === rec.urgencia);
  if (!u || u.label === 'Normal') return null;
  return el('span', { class: `insignia insignia--${u.tono}`, text: u.label });
}

function accionesRecluta(rec, { conEstatus = true } = {}) {
  const botones = [];

  if (conEstatus && Sesion.esAdmin()) {
    botones.push(el('button', {
      class: 'btn-mini btn-mini--acento', type: 'button', text: 'Estatus',
      onclick: () => abrirDlgEstatus(rec),
    }));
  }
  if (Sesion.puedeCargar()) {
    botones.push(el('button', {
      class: 'btn-mini', type: 'button', text: 'Editar',
      onclick: () => editarRecluta(rec),
    }));
    botones.push(el('button', {
      class: 'btn-mini btn-mini--peligro', type: 'button', text: 'Eliminar',
      onclick: () => eliminarRecluta(rec),
    }));
  }
  if (!botones.length) return [el('span', { class: 'ayuda', text: '—' })];
  return botones;
}

function pintarListado() {
  const tabla = $('#tablaReclutas');
  if (!tabla) return;

  pintarResumenEstatus();

  const recs = reclutasFiltrados();
  const agrupar = $('#chkAgrupar').checked;

  $('#subtituloListado').textContent =
    `${recs.length} de ${App.reclutas.length} reclutas` +
    (Sesion.esAdmin() ? ' · haz clic en el estatus para cambiarlo'
                      : ' · cambiar el estatus requiere PIN de administrador');

  tabla.innerHTML = '';

  if (!recs.length) {
    tabla.appendChild(el('tbody', {}, [
      el('tr', {}, [el('td', { class: 'vacio', text: 'Ningún recluta coincide con los filtros.' })]),
    ]));
    return;
  }

  tabla.appendChild(el('thead', {}, [
    el('tr', {}, [
      el('th', { text: 'Fecha' }),
      el('th', { text: 'Recluta' }),
      el('th', { text: 'Teléfono' }),
      el('th', { text: 'Estado' }),
      agrupar ? null : el('th', { text: 'Agente' }),
      el('th', { text: 'Estatus' }),
      el('th', { text: 'Comentario' }),
      el('th', { class: 'acc no-imprimir', text: 'Acciones' }),
    ].filter(Boolean)),
  ]));

  const cuerpo = el('tbody');
  const columnas = agrupar ? 7 : 8;

  const filaRecluta = r => el('tr', {}, [
    el('td', { text: fechaCorta(r.fecha) }),
    el('td', {}, [
      document.createTextNode(nombreCompleto(r)),
      insigniaUrgencia(r) ? el('div', {}, [insigniaUrgencia(r)]) : null,
    ].filter(Boolean)),
    el('td', { text: fmtTelefono(r.telefono) }),
    el('td', { text: r.estadoUbicacion }),
    agrupar ? null : el('td', { text: r.agenteNombre }),
    el('td', {}, [insigniaEstatus(r)]),
    el('td', { class: 'comentario', text: r.comentario || '—' }),
    el('td', { class: 'acc no-imprimir' }, accionesRecluta(r)),
  ].filter(Boolean));

  if (!agrupar) {
    recs.forEach(r => cuerpo.appendChild(filaRecluta(r)));
  } else {
    // Agrupado por agente, de mayor a menor volumen.
    const porAgente = new Map();
    recs.forEach(r => {
      if (!porAgente.has(r.agenteNombre)) porAgente.set(r.agenteNombre, []);
      porAgente.get(r.agenteNombre).push(r);
    });

    [...porAgente.entries()]
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'es'))
      .forEach(([nombre, lista]) => {
        const aprobados = lista.filter(r => r.estatus === 'Examen aprobado').length;
        cuerpo.appendChild(el('tr', { class: 'fila-grupo' }, [
          el('td', { colspan: columnas }, [
            document.createTextNode(nombre),
            el('span', {
              class: 'conteo-grupo',
              text: `${lista.length} recluta(s) · ${aprobados} aprobado(s)`,
            }),
          ]),
        ]));
        lista.forEach(r => cuerpo.appendChild(filaRecluta(r)));
      });
  }

  tabla.appendChild(cuerpo);
}

/* --- Cambio de estatus (solo administrador) ---------------------------- */

function abrirDlgEstatus(rec) {
  if (!Sesion.esAdmin()) {
    return aviso('Solo un administrador puede cambiar el estatus.', 'error');
  }

  App.estatusObjetivo = rec;
  $('#estatusRecluta').innerHTML =
    `<strong>${esc(nombreCompleto(rec))}</strong> — referido por ${esc(rec.agenteNombre)}, ` +
    `cargado el ${esc(fechaCorta(rec.fecha))}.`;

  opciones($('#e_estatus'), ESTATUS.map(e => e.label), { valorActual: rec.estatus });

  $('#estatusHistorial').textContent = rec.estatusFecha
    ? `Último cambio: ${fechaCorta(rec.estatusFecha)}${rec.estatusPor ? ' por ' + rec.estatusPor : ''}.`
    : 'Este recluta no ha tenido cambios de estatus.';

  $('#dlgEstatus').showModal();
}

function iniciarDlgEstatus() {
  $('#formEstatus').addEventListener('submit', async e => {
    e.preventDefault();
    const rec = App.estatusObjetivo;
    if (!rec) return;

    const nuevo = $('#e_estatus').value;
    if (nuevo === rec.estatus) { $('#dlgEstatus').close(); return; }

    try {
      await Store.cambiarEstatus(rec.id, nuevo, Sesion.etiqueta());
      $('#dlgEstatus').close();
      aviso(`${nombreCompleto(rec)} → ${nuevo}`);
      await recargarReclutas();
    } catch (err) {
      aviso(err.message, 'error');
    }
  });
}

function exportarCSV() {
  const recs = reclutasFiltrados();
  if (!recs.length) return aviso('No hay reclutas que exportar.', 'error');

  const cab = ['Fecha', 'Nombre', 'Apellido', 'Telefono', 'Agente', 'Estado',
               'Urgencia', 'Estatus', 'Fecha estatus', 'Comentario'];
  const filas = recs.map(r => [
    r.fecha, r.nombre, r.apellido, fmtTelefono(r.telefono), r.agenteNombre,
    r.estadoUbicacion, r.urgencia || '', r.estatus, r.estatusFecha || '', r.comentario || '',
  ]);

  const csv = [cab, ...filas]
    .map(f => f.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\r\n');

  // BOM para que Excel reconozca los acentos.
  const a = el('a', {
    href: URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })),
    download: `reclutas_${hoyISO()}.csv`,
  });
  document.body.appendChild(a);
  a.click();
  a.remove();
  aviso(`${recs.length} recluta(s) exportados.`);
}

/* =========================================================================
   PANEL ESTADÍSTICAS
   ========================================================================= */

function iniciarStats() {
  $('#s_hasta').value = hoyISO();
  $('#s_desde').value = sumarDias(hoyISO(), -29);

  $('#s_preset').addEventListener('change', e => {
    const v = e.target.value;
    if (v === 'custom') return;
    $('#s_hasta').value = hoyISO();
    $('#s_desde').value = v === 'todo' ? '2000-01-01' : sumarDias(hoyISO(), -(parseInt(v, 10) - 1));
    refrescarStats();
  });

  ['#s_desde', '#s_hasta'].forEach(sel => {
    $(sel).addEventListener('change', () => {
      $('#s_preset').value = 'custom';
      refrescarStats();
    });
  });

  $('#btnImprimir').addEventListener('click', () => window.print());

  Charts.alCambiarTema(() => {
    if ($('#panel-estadisticas').classList.contains('is-activa')) pintarGraficas();
  });
}

function refrescarStats() {
  const desde = $('#s_desde').value;
  const hasta = $('#s_hasta').value;

  if (desde && hasta && desde > hasta) {
    return aviso('La fecha "Desde" no puede ser posterior a "Hasta".', 'error');
  }

  App.statsFiltrados = App.reclutas.filter(r =>
    (!desde || r.fecha >= desde) && (!hasta || r.fecha <= hasta));

  pintarKPIs();
  pintarGraficas();
  pintarTablaAgentes();

  $('#reporteSub').textContent =
    `${fechaCorta(desde)} — ${fechaCorta(hasta)} · ${App.statsFiltrados.length} recluta(s)`;
}

/** Consolida los reclutas de un agente. */
function agruparPorAgente(recs) {
  const mapa = new Map();
  for (const r of recs) {
    if (!mapa.has(r.agenteId)) {
      mapa.set(r.agenteId, {
        agenteId: r.agenteId, nombre: r.agenteNombre,
        total: 0, activos: 0, aprobados: 0, reprobados: 0, examen: 0, pendientes: 0,
      });
    }
    const a = mapa.get(r.agenteId);
    const est = estatusPorLabel(r.estatus);
    a.total++;
    if (r.estatus === 'Examen aprobado')      a.aprobados++;
    else if (r.estatus === 'Examen reprobado') a.reprobados++;
    else a.activos++;
    if (est.nivel >= 4) a.examen++;
    if (r.estatus === ESTATUS_INICIAL) a.pendientes++;
  }
  return [...mapa.values()];
}

function pintarKPIs() {
  const cont = $('#kpis');
  cont.innerHTML = '';
  const recs = App.statsFiltrados;

  const total      = recs.length;
  const aprobados  = recs.filter(r => r.estatus === 'Examen aprobado').length;
  const reprobados = recs.filter(r => r.estatus === 'Examen reprobado').length;
  const enProceso  = total - aprobados - reprobados;
  const pendientes = recs.filter(r => r.estatus === ESTATUS_INICIAL).length;

  const semanas = new Set(recs.map(r => lunesDeLaSemana(r.fecha))).size || 1;
  const reclutadores = new Set(recs.map(r => r.agenteId)).size;
  const activos = App.agentes.filter(a => a.activo !== false).length;

  // Contexto de participación primero: da sentido a todo lo demás.
  cont.appendChild(el('div', {
    class: 'kpi kpi--contexto',
    title: `${Math.max(0, activos - reclutadores)} agente(s) activos no enviaron ningún recluta en el periodo.`,
  }, [
    el('div', { class: 'kpi-etq', text: 'Agentes reclutando' }),
    el('div', { class: 'kpi-val', text: fmt(reclutadores) }),
    el('div', { class: 'kpi-sub', text: activos ? `de ${activos} activo(s)` : 'sin catálogo' }),
  ]));

  const tarjetas = [
    ['Reclutas',        fmt(total),      `${fmtPromedio(total / semanas)} por semana`],
    ['Por llamar',      fmt(pendientes), 'sin contactar todavía'],
    ['En proceso',      fmt(enProceso),  'siguen en el pipeline'],
    ['Aprobados',       fmt(aprobados),  `${porcentaje(aprobados, total)} del total`],
    ['Tasa de examen',  porcentaje(aprobados, aprobados + reprobados),
                        `${aprobados} de ${aprobados + reprobados} presentados`],
  ];

  for (const [etq, val, sub] of tarjetas) {
    cont.appendChild(el('div', { class: 'kpi' }, [
      el('div', { class: 'kpi-etq', text: etq }),
      el('div', { class: 'kpi-val', text: val }),
      el('div', { class: 'kpi-sub', text: sub }),
    ]));
  }
}

function pintarGraficas() {
  const recs = App.statsFiltrados;

  /* --- Ingreso semanal: cargados vs. aprobados -------------------------- */
  const semanas = [...new Set(recs.map(r => lunesDeLaSemana(r.fecha)))].sort();
  Charts.lineas($('#graficaSemanal'), {
    etiquetas: semanas,
    formatoX: s => fechaCorta(s).slice(0, 5),
    series: [
      {
        nombre: 'Cargados',
        tituloX: s => 'Semana del ' + fechaEtiqueta(s),
        valores: semanas.map(s => recs.filter(r => lunesDeLaSemana(r.fecha) === s).length),
      },
      {
        nombre: 'Aprobados',
        valores: semanas.map(s => recs.filter(r =>
          lunesDeLaSemana(r.fecha) === s && r.estatus === 'Examen aprobado').length),
      },
    ],
  });

  /* --- Embudo: cuántos alcanzaron cada etapa ---------------------------- */
  const total = recs.length;
  Charts.barrasH($('#graficaEmbudo'), {
    ordenFijo: true,
    anchoEtiqueta: 140,
    items: ETAPAS_EMBUDO.map(etapa => {
      const n = recs.filter(r => estatusPorLabel(r.estatus).nivel >= etapa.nivel).length;
      return {
        label: etapa.label,
        valor: n,
        detalle: `${porcentaje(n, total)} de los ${total} cargados`,
      };
    }),
  });

  /* --- Volumen por agente ----------------------------------------------- */
  const porAgente = agruparPorAgente(recs);
  Charts.barrasH($('#graficaVolumen'), {
    items: porAgente
      .sort((a, b) => b.total - a.total)
      .slice(0, 12)
      .map(a => ({
        label: a.nombre, valor: a.total,
        detalle: `${a.aprobados} aprobado(s) · ${a.activos} en proceso`,
      })),
  });

  /* --- Efectividad: solo con base suficiente para que el % signifique algo */
  const conBase = porAgente.filter(a => a.total >= 3);
  Charts.barrasH($('#graficaEfectividad'), {
    sufijo: '%',
    items: conBase
      .map(a => ({
        label: a.nombre,
        valor: Number(((a.aprobados / a.total) * 100).toFixed(1)),
        detalle: `${a.aprobados} de ${a.total} reclutas`,
      }))
      .sort((a, b) => b.valor - a.valor)
      .slice(0, 12),
  });

  if (!conBase.length) {
    $('#graficaEfectividad').innerHTML = '';
    $('#graficaEfectividad').appendChild(el('p', {
      class: 'vacio',
      text: 'Ningún agente tiene 3 o más reclutas en el periodo.',
    }));
  }
}

function pintarTablaAgentes() {
  const tabla = $('#tablaAgentesStats');
  tabla.innerHTML = '';
  const filas = agruparPorAgente(App.statsFiltrados).sort((a, b) => b.total - a.total);

  if (!filas.length) {
    tabla.appendChild(el('tbody', {}, [
      el('tr', {}, [el('td', { class: 'vacio', text: 'Sin reclutas en el periodo.' })]),
    ]));
    return;
  }

  tabla.appendChild(el('thead', {}, [
    el('tr', {}, [
      el('th', { text: 'Agente' }),
      el('th', { class: 'num', text: 'Reclutas' }),
      el('th', { class: 'num', text: 'Por llamar' }),
      el('th', { class: 'num', text: 'En proceso' }),
      el('th', { class: 'num', text: 'Aprobados' }),
      el('th', { class: 'num', text: 'Reprobados' }),
      el('th', { class: 'num', text: 'Efectividad' }),
    ]),
  ]));

  tabla.appendChild(el('tbody', {}, filas.map(f =>
    el('tr', {}, [
      el('td', { text: f.nombre }),
      el('td', { class: 'num', text: fmt(f.total) }),
      el('td', { class: 'num' + (f.pendientes ? '' : ' cero'), text: fmt(f.pendientes) }),
      el('td', { class: 'num' + (f.activos ? '' : ' cero'),    text: fmt(f.activos) }),
      el('td', { class: 'num' + (f.aprobados ? '' : ' cero'),  text: fmt(f.aprobados) }),
      el('td', { class: 'num' + (f.reprobados ? '' : ' cero'), text: fmt(f.reprobados) }),
      el('td', {
        class: 'num',
        // Con menos de 3 reclutas un porcentaje engaña más de lo que informa.
        text: f.total >= 3 ? porcentaje(f.aprobados, f.total) : '—',
        title: f.total >= 3 ? '' : 'Necesita al menos 3 reclutas para calcular un porcentaje útil',
      }),
    ])
  )));

  const t = filas.reduce((acc, f) => ({
    total: acc.total + f.total, pendientes: acc.pendientes + f.pendientes,
    activos: acc.activos + f.activos, aprobados: acc.aprobados + f.aprobados,
    reprobados: acc.reprobados + f.reprobados,
  }), { total: 0, pendientes: 0, activos: 0, aprobados: 0, reprobados: 0 });

  tabla.appendChild(el('tfoot', {}, [
    el('tr', {}, [
      el('td', { text: 'TOTAL' }),
      el('td', { class: 'num', text: fmt(t.total) }),
      el('td', { class: 'num', text: fmt(t.pendientes) }),
      el('td', { class: 'num', text: fmt(t.activos) }),
      el('td', { class: 'num', text: fmt(t.aprobados) }),
      el('td', { class: 'num', text: fmt(t.reprobados) }),
      el('td', { class: 'num', text: porcentaje(t.aprobados, t.total) }),
    ]),
  ]));
}

/* =========================================================================
   PANEL AGENTES
   ========================================================================= */

function iniciarAgentes() {
  $('#btnNuevoAgente').addEventListener('click', () => abrirDlgAgente(null));

  $('#formAgente').addEventListener('submit', async e => {
    e.preventDefault();
    const id     = $('#ag_id').value;
    const nombre = $('#ag_nombre').value.trim();
    const equipo = $('#ag_equipo').value.trim();
    const activo = $('#ag_activo').checked;

    if (!nombre) return aviso('El nombre del agente es obligatorio.', 'error');

    try {
      if (id) { await Store.actualizarAgente(id, { nombre, equipo, activo }); aviso('Agente actualizado.'); }
      else    { await Store.crearAgente({ nombre, equipo, activo });          aviso('Agente creado.'); }
      $('#dlgAgente').close();
      await cargarAgentes();
      await recargarReclutas();
      await refrescarPanelAgentes();
    } catch (err) {
      aviso(err.message, 'error');
    }
  });

  $('#btnReiniciar').addEventListener('click', async () => {
    const ok = await confirmar({
      titulo: 'Reiniciar datos de prueba',
      texto: 'Se borrarán todos los agentes y reclutas actuales y se recrearán los de ejemplo.',
      etiquetaOk: 'Reiniciar',
    });
    if (!ok) return;
    await Store.reiniciarDemo();
    await cargarAgentes();
    await recargarReclutas();
    await refrescarPanelAgentes();
    aviso('Datos de prueba restablecidos.');
  });
}

function abrirDlgAgente(agente) {
  $('#dlgAgenteTitulo').textContent = agente ? 'Editar agente' : 'Nuevo agente';
  $('#ag_id').value       = agente ? agente.id : '';
  $('#ag_nombre').value   = agente ? agente.nombre : '';
  $('#ag_equipo').value   = agente ? (agente.equipo || '') : '';
  $('#ag_activo').checked = agente ? agente.activo !== false : true;
  $('#dlgAgente').showModal();
  $('#ag_nombre').focus();
}

async function refrescarPanelAgentes() {
  $('#zonaPeligro').hidden = !Store.esDemo;
  if (!Sesion.esAdmin()) return;

  await cargarAgentes();
  const conteo = App.reclutas.reduce((m, r) => (m[r.agenteId] = (m[r.agenteId] || 0) + 1, m), {});
  const activos = App.agentes.filter(a => a.activo !== false).length;

  $('#conteoAgentes').textContent =
    `${App.agentes.length} agente(s) · ${activos} activo(s) · ${App.agentes.length - activos} inactivo(s)`;

  const tabla = $('#tablaAgentes');
  tabla.innerHTML = '';

  if (!App.agentes.length) {
    tabla.appendChild(el('tbody', {}, [
      el('tr', {}, [el('td', { class: 'vacio', text: 'No hay agentes. Crea el primero.' })]),
    ]));
    return;
  }

  tabla.appendChild(el('thead', {}, [
    el('tr', {}, [
      el('th', { text: 'Agente' }), el('th', { text: 'Equipo' }),
      el('th', { text: 'Estado' }), el('th', { class: 'num', text: 'Reclutas' }),
      el('th', { class: 'acc', text: 'Acciones' }),
    ]),
  ]));

  const filas = [...App.agentes].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  tabla.appendChild(el('tbody', {}, filas.map(a =>
    el('tr', {}, [
      el('td', { text: a.nombre }),
      el('td', { text: a.equipo || '—' }),
      el('td', {}, [el('span', {
        class: 'marca-estado marca-estado--' + (a.activo !== false ? 'on' : 'off'),
        text: a.activo !== false ? 'Activo' : 'Inactivo',
      })]),
      el('td', { class: 'num', text: conteo[a.id] || 0 }),
      el('td', { class: 'acc' }, [
        el('button', { class: 'btn-mini', type: 'button', text: 'Editar',
          onclick: () => abrirDlgAgente(a) }),
        el('button', {
          class: 'btn-mini', type: 'button',
          text: a.activo !== false ? 'Desactivar' : 'Activar',
          onclick: async () => {
            await Store.actualizarAgente(a.id, { activo: a.activo === false });
            await cargarAgentes();
            await refrescarPanelAgentes();
          },
        }),
        el('button', {
          class: 'btn-mini btn-mini--peligro', type: 'button', text: 'Eliminar',
          onclick: () => eliminarAgente(a, conteo[a.id] || 0),
        }),
      ]),
    ])
  )));
}

async function eliminarAgente(agente, numReclutas) {
  const ok = await confirmar({
    titulo: `Eliminar a ${agente.nombre}`,
    texto: numReclutas
      ? `Este agente tiene ${numReclutas} recluta(s) registrados. Si no marcas la casilla, ` +
        `los reclutas se conservan para las estadísticas y solo se elimina al agente del catálogo.`
      : 'El agente se eliminará del catálogo. No tiene reclutas registrados.',
    etiquetaOk: 'Eliminar',
    extra: numReclutas ? 'Eliminar también sus reclutas' : null,
  });
  if (!ok) return;

  await Store.eliminarAgente(agente.id, { borrarReclutas: ok.extra });
  await cargarAgentes();
  await recargarReclutas();
  await refrescarPanelAgentes();
  aviso(`${agente.nombre} fue eliminado.`);
}

/* =========================================================================
   CONFIRMACIÓN
   ========================================================================= */

function confirmar({ titulo, texto, etiquetaOk = 'Eliminar', extra = null }) {
  return new Promise(resolve => {
    const dlg = $('#dlgConfirmar');
    $('#confTitulo').textContent = titulo;
    $('#confTexto').textContent  = texto;
    $('#confOk').textContent     = etiquetaOk;
    $('#confExtraZona').hidden   = !extra;
    $('#confExtraTexto').textContent = extra || '';
    $('#conf_extra').checked = false;

    const alOk = () => { limpiar(); dlg.close(); resolve({ extra: !!extra && $('#conf_extra').checked }); };
    const alCerrar = () => { limpiar(); resolve(false); };
    const limpiar = () => {
      $('#confOk').removeEventListener('click', alOk);
      dlg.removeEventListener('close', alCerrar);
    };

    $('#confOk').addEventListener('click', alOk);
    dlg.addEventListener('close', alCerrar);
    dlg.showModal();
  });
}

/* =========================================================================
   ARRANQUE
   ========================================================================= */

async function cargarAgentes() {
  App.agentes = await Store.listarAgentes();

  const activos = App.agentes
    .filter(a => a.activo !== false)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    .map(a => ({ valor: a.id, texto: a.equipo ? `${a.nombre} · ${a.equipo}` : a.nombre }));

  const todos = [...App.agentes]
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
    .map(a => ({ valor: a.id, texto: a.nombre }));

  opciones($('#r_agente'), activos, { vacio: 'Selecciona un agente…' });
  opciones($('#f_agente'), todos,   { vacio: 'Todos los agentes', valorActual: App.filtros.agenteId });
}

async function recargarReclutas() {
  App.reclutas = await Store.listarReclutas();
  pintarRecientes();
  pintarListado();
  if ($('#panel-estadisticas').classList.contains('is-activa')) refrescarStats();
}

async function iniciar() {
  iniciarTema();
  iniciarPestanas();
  iniciarSesion();
  iniciarFormRecluta();
  iniciarListado();
  iniciarDlgEstatus();
  iniciarStats();
  iniciarAgentes();

  $$('[data-cerrar]').forEach(b =>
    b.addEventListener('click', () => b.closest('dialog').close()));

  $('#marcaEquipo').textContent = CONFIG.EQUIPO;
  $('#pastillaModo').hidden = !Store.esDemo;
  $('#pieModo').textContent = Store.esDemo
    ? 'Modo de prueba — los datos se guardan solo en este navegador. Cambia CONFIG.MODO a "sheets" en assets/js/config.js para conectar Google Sheets.'
    : 'Conectado a Google Sheets.';

  try {
    await cargarAgentes();
    await recargarReclutas();
    aplicarPermisos();
  } catch (err) {
    aviso('No se pudieron cargar los datos: ' + err.message, 'error');
  }
}

document.addEventListener('DOMContentLoaded', iniciar);
