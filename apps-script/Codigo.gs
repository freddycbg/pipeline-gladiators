/**
 * =========================================================================
 * Codigo.gs — Backend en Google Apps Script
 * Control de Reclutamiento · Gladiator's Team
 *
 * Este archivo se pega en el editor de Apps Script del Google Sheet.
 * Instrucciones completas en README.md.
 *
 * Las columnas se leen por NOMBRE de encabezado, no por posición: puedes
 * reordenarlas en la hoja, y agregar campos con sincronizarColumnas().
 * =========================================================================
 */

/* ---- Hojas y columnas -------------------------------------------------- */

var HOJA_AGENTES  = 'Agentes';
var HOJA_RECLUTAS = 'Reclutas';
var HOJA_CONFIG   = 'Config';

var COL_AGENTES = ['id', 'nombre', 'equipo', 'activo', 'creado'];

var COL_RECLUTAS = [
  'id', 'fecha', 'nombre', 'apellido', 'telefono',
  'agenteId', 'agenteNombre', 'estadoUbicacion', 'urgencia', 'comentario',
  'estatus', 'estatusPor', 'estatusFecha', 'creado', 'actualizado'
];

/* Debe coincidir con ESTATUS en assets/js/config.js */
var ESTATUS_VALIDOS = [
  'Pendiente por llamar',
  'Agendado para Webinar',
  'Agendado para entrevista',
  'En proceso de estudio',
  'Agendado para el examen',
  'Examen aprobado',
  'Examen reprobado'
];

var ESTATUS_INICIAL = 'Pendiente por llamar';

/* =========================================================================
   PERMISOS

   Esta es la validación real. La del navegador solo evita que la gente vea
   botones que no le sirven; cualquiera puede manipular el JavaScript de una
   página, así que el permiso se decide aquí.
   ========================================================================= */

/* Acciones que exigen PIN de supervisor (un admin también pasa) */
var REQUIERE_SUPERVISOR = ['crearRecluta', 'actualizarRecluta', 'eliminarRecluta'];

/* Acciones exclusivas del administrador — ni los supervisores entran */
var REQUIERE_ADMIN = ['cambiarEstatus', 'crearAgente', 'actualizarAgente', 'eliminarAgente'];

/* =========================================================================
   PUNTOS DE ENTRADA HTTP
   ========================================================================= */

function doPost(e) {
  try {
    var peticion = JSON.parse(e.postData.contents);
    return responder({ ok: true, data: despachar(peticion.accion, peticion) });
  } catch (err) {
    return responder({ ok: false, error: String(err.message || err) });
  }
}

function doGet() {
  return responder({ ok: true, data: 'Control de Reclutamiento · API activa' });
}

function responder(objeto) {
  return ContentService
    .createTextOutput(JSON.stringify(objeto))
    .setMimeType(ContentService.MimeType.JSON);
}

function despachar(accion, p) {
  var rol = rolDelPin(p.pin);

  if (REQUIERE_ADMIN.indexOf(accion) >= 0 && rol !== 'admin') {
    throw new Error('No autorizado: esta acción es exclusiva del administrador.');
  }
  if (REQUIERE_SUPERVISOR.indexOf(accion) >= 0 && rol === 'ninguno') {
    throw new Error('No autorizado: se requiere PIN de supervisor.');
  }

  switch (accion) {
    case 'listarAgentes':     return listarAgentes();
    case 'crearAgente':       return crearAgente(p.agente);
    case 'actualizarAgente':  return actualizarAgente(p.id, p.cambios);
    case 'eliminarAgente':    return eliminarAgente(p.id, p.borrarReclutas === true);

    case 'listarReclutas':    return listarReclutas(p);
    case 'buscarPorTelefono': return buscarPorTelefono(p.telefono, p.exceptoId);
    case 'crearRecluta':      return crearRecluta(p.recluta);
    case 'actualizarRecluta': return actualizarRecluta(p.id, p.cambios);
    case 'cambiarEstatus':    return cambiarEstatus(p.id, p.estatus, p.quien);
    case 'eliminarRecluta':   return eliminarRecluta(p.id);

    case 'validarPin':        return rolDelPin(p.pinPrueba);
    default: throw new Error('Acción desconocida: ' + accion);
  }
}

/* =========================================================================
   ACCESO A LAS HOJAS
   ========================================================================= */

function libro() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function hoja(nombre, columnas) {
  var hj = libro().getSheetByName(nombre);
  if (!hj) {
    hj = libro().insertSheet(nombre);
    hj.appendRow(columnas);
    hj.setFrozenRows(1);
    hj.getRange(1, 1, 1, columnas.length).setFontWeight('bold');
  }
  return hj;
}

function encabezados(hj) {
  var ancho = hj.getLastColumn();
  if (ancho < 1) return [];
  return hj.getRange(1, 1, 1, ancho).getValues()[0]
           .map(function (h) { return String(h).trim(); })
           .filter(function (h) { return h !== ''; });
}

function leerTodo(nombre, columnasPorDefecto) {
  var hj = hoja(nombre, columnasPorDefecto);
  var cols = encabezados(hj);
  var ultima = hj.getLastRow();
  if (ultima < 2 || !cols.length) return [];

  var valores = hj.getRange(2, 1, ultima - 1, cols.length).getValues();
  var salida = [];
  for (var i = 0; i < valores.length; i++) {
    if (valores[i][0] === '' || valores[i][0] === null) continue;
    var obj = { _fila: i + 2 };
    for (var c = 0; c < cols.length; c++) obj[cols[c]] = valores[i][c];
    salida.push(obj);
  }
  return salida;
}

function aFila(obj, cols) {
  return cols.map(function (c) {
    return obj[c] === undefined || obj[c] === null ? '' : obj[c];
  });
}

/* =========================================================================
   UTILIDADES
   ========================================================================= */

function aFechaISO(valor) {
  if (valor instanceof Date) {
    return Utilities.formatDate(valor, libro().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  }
  return String(valor || '').slice(0, 10);
}

function hoyISO() {
  return Utilities.formatDate(new Date(), libro().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
}

function ahora() {
  return Utilities.formatDate(new Date(), libro().getSpreadsheetTimeZone(),
                              "yyyy-MM-dd'T'HH:mm:ss");
}

function nuevoId() {
  return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function esVerdadero(v) {
  return v === true || v === 'TRUE' || v === 'true' || v === 1 || v === 'SI' || v === 'SÍ';
}

/** Solo dígitos: forma canónica del teléfono, para comparar duplicados. */
function soloDigitos(tel) {
  return String(tel || '').replace(/\D/g, '');
}

function conBloqueo(fn) {
  var candado = LockService.getScriptLock();
  candado.waitLock(20000);
  try { return fn(); } finally { candado.releaseLock(); }
}

/* =========================================================================
   PINES

   Viven en la hoja "Config": filas con clave 'pinSupervisor' y 'pinAdmin'.
   ========================================================================= */

function leerConfig(clave) {
  var hj = hoja(HOJA_CONFIG, ['clave', 'valor']);
  if (hj.getLastRow() < 2) return '';
  var filas = hj.getRange(2, 1, hj.getLastRow() - 1, 2).getValues();
  for (var i = 0; i < filas.length; i++) {
    if (String(filas[i][0]).trim() === clave) return String(filas[i][1]).trim();
  }
  return '';
}

/** Devuelve 'admin', 'supervisor' o 'ninguno'. */
function rolDelPin(pin) {
  var p = String(pin || '').trim();
  if (!p) return 'ninguno';
  if (p === leerConfig('pinAdmin'))      return 'admin';
  if (p === leerConfig('pinSupervisor')) return 'supervisor';
  return 'ninguno';
}

/* =========================================================================
   AGENTES
   ========================================================================= */

function listarAgentes() {
  return leerTodo(HOJA_AGENTES, COL_AGENTES).map(function (a) {
    return {
      id: String(a.id), nombre: String(a.nombre),
      equipo: String(a.equipo || ''), activo: esVerdadero(a.activo),
      creado: aFechaISO(a.creado),
    };
  });
}

function crearAgente(agente) {
  return conBloqueo(function () {
    var nombre = String(agente.nombre || '').trim();
    if (!nombre) throw new Error('El nombre del agente es obligatorio.');

    var existentes = listarAgentes();
    for (var i = 0; i < existentes.length; i++) {
      if (existentes[i].nombre.toLowerCase() === nombre.toLowerCase()) {
        throw new Error('Ya existe un agente con ese nombre.');
      }
    }
    var hj = hoja(HOJA_AGENTES, COL_AGENTES);
    var nuevo = {
      id: nuevoId(), nombre: nombre,
      equipo: String(agente.equipo || '').trim(),
      activo: agente.activo !== false, creado: hoyISO(),
    };
    hj.appendRow(aFila(nuevo, encabezados(hj)));
    return nuevo;
  });
}

function actualizarAgente(id, cambios) {
  return conBloqueo(function () {
    var hj = hoja(HOJA_AGENTES, COL_AGENTES);
    var cols = encabezados(hj);
    var agentes = leerTodo(HOJA_AGENTES, COL_AGENTES);

    var objetivo = null;
    for (var i = 0; i < agentes.length; i++) {
      if (String(agentes[i].id) === String(id)) objetivo = agentes[i];
    }
    if (!objetivo) throw new Error('Agente no encontrado.');

    var nombreNuevo = cambios.nombre !== undefined
      ? String(cambios.nombre).trim() : String(objetivo.nombre);

    for (var j = 0; j < agentes.length; j++) {
      if (String(agentes[j].id) !== String(id) &&
          String(agentes[j].nombre).toLowerCase() === nombreNuevo.toLowerCase()) {
        throw new Error('Ya existe otro agente con ese nombre.');
      }
    }

    var fila = {};
    for (var c = 0; c < cols.length; c++) fila[cols[c]] = objetivo[cols[c]];
    fila.nombre = nombreNuevo;
    if (cambios.equipo !== undefined) fila.equipo = String(cambios.equipo).trim();
    if (cambios.activo !== undefined) fila.activo = cambios.activo === true;

    hj.getRange(objetivo._fila, 1, 1, cols.length).setValues([aFila(fila, cols)]);

    // Mantener el nombre desnormalizado sincronizado en los reclutas
    if (cambios.nombre !== undefined) {
      var hr = hoja(HOJA_RECLUTAS, COL_RECLUTAS);
      var colNombre = encabezados(hr).indexOf('agenteNombre') + 1;
      if (colNombre > 0) {
        var recs = leerTodo(HOJA_RECLUTAS, COL_RECLUTAS);
        for (var k = 0; k < recs.length; k++) {
          if (String(recs[k].agenteId) === String(id)) {
            hr.getRange(recs[k]._fila, colNombre).setValue(nombreNuevo);
          }
        }
      }
    }
    return { id: String(fila.id), nombre: fila.nombre,
             equipo: String(fila.equipo || ''), activo: esVerdadero(fila.activo) };
  });
}

function eliminarAgente(id, borrarReclutas) {
  return conBloqueo(function () {
    var hj = hoja(HOJA_AGENTES, COL_AGENTES);
    var agentes = leerTodo(HOJA_AGENTES, COL_AGENTES);
    for (var i = 0; i < agentes.length; i++) {
      if (String(agentes[i].id) === String(id)) { hj.deleteRow(agentes[i]._fila); break; }
    }
    if (borrarReclutas) {
      var hr = hoja(HOJA_RECLUTAS, COL_RECLUTAS);
      var recs = leerTodo(HOJA_RECLUTAS, COL_RECLUTAS);
      // De abajo hacia arriba: borrar filas no desplaza las que faltan.
      for (var j = recs.length - 1; j >= 0; j--) {
        if (String(recs[j].agenteId) === String(id)) hr.deleteRow(recs[j]._fila);
      }
    }
    return true;
  });
}

/* =========================================================================
   RECLUTAS
   ========================================================================= */

function normalizarRecluta(r) {
  return {
    id: String(r.id),
    fecha: aFechaISO(r.fecha),
    nombre: String(r.nombre || ''),
    apellido: String(r.apellido || ''),
    telefono: String(r.telefono || ''),
    agenteId: String(r.agenteId || ''),
    agenteNombre: String(r.agenteNombre || ''),
    estadoUbicacion: String(r.estadoUbicacion || ''),
    urgencia: String(r.urgencia || 'Normal'),
    comentario: String(r.comentario || ''),
    estatus: String(r.estatus || ESTATUS_INICIAL),
    estatusPor: String(r.estatusPor || ''),
    estatusFecha: r.estatusFecha ? aFechaISO(r.estatusFecha) : '',
  };
}

function listarReclutas(filtro) {
  var recs = leerTodo(HOJA_RECLUTAS, COL_RECLUTAS).map(normalizarRecluta);

  if (filtro && filtro.desde)    recs = recs.filter(function (r) { return r.fecha >= filtro.desde; });
  if (filtro && filtro.hasta)    recs = recs.filter(function (r) { return r.fecha <= filtro.hasta; });
  if (filtro && filtro.agenteId) recs = recs.filter(function (r) { return r.agenteId === filtro.agenteId; });
  if (filtro && filtro.estatus)  recs = recs.filter(function (r) { return r.estatus === filtro.estatus; });

  recs.sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0; });
  return recs;
}

/** Busca un teléfono ya cargado. Devuelve el recluta o null. */
function buscarPorTelefono(telefono, exceptoId) {
  var d = soloDigitos(telefono);
  if (!d) return null;
  var recs = leerTodo(HOJA_RECLUTAS, COL_RECLUTAS);
  for (var i = 0; i < recs.length; i++) {
    if (soloDigitos(recs[i].telefono) === d && String(recs[i].id) !== String(exceptoId || '')) {
      return normalizarRecluta(recs[i]);
    }
  }
  return null;
}

function crearRecluta(recluta) {
  return conBloqueo(function () {
    var nombre   = String(recluta.nombre || '').trim();
    var apellido = String(recluta.apellido || '').trim();
    var telefono = soloDigitos(recluta.telefono);
    if (!nombre || !apellido) throw new Error('Nombre y apellido son obligatorios.');
    if (telefono.length < 10) throw new Error('El teléfono debe tener al menos 10 dígitos.');
    if (!String(recluta.agenteId || '')) throw new Error('Falta el agente que refiere.');

    var hj = hoja(HOJA_RECLUTAS, COL_RECLUTAS);
    var nuevo = {
      id: nuevoId(),
      fecha: aFechaISO(recluta.fecha) || hoyISO(),
      nombre: nombre, apellido: apellido, telefono: telefono,
      agenteId: String(recluta.agenteId),
      agenteNombre: String(recluta.agenteNombre || ''),
      estadoUbicacion: String(recluta.estadoUbicacion || ''),
      urgencia: String(recluta.urgencia || 'Normal'),
      comentario: String(recluta.comentario || ''),
      // El estatus inicial nunca lo decide quien carga.
      estatus: ESTATUS_INICIAL, estatusPor: '', estatusFecha: '',
      creado: ahora(), actualizado: ahora(),
    };
    hj.appendRow(aFila(nuevo, encabezados(hj)));
    return normalizarRecluta(nuevo);
  });
}

/**
 * Corrige datos de contacto. El estatus NO se puede tocar por aquí, aunque
 * venga en el objeto: para eso está cambiarEstatus, que exige admin.
 */
function actualizarRecluta(id, cambios) {
  return conBloqueo(function () {
    var hj = hoja(HOJA_RECLUTAS, COL_RECLUTAS);
    var cols = encabezados(hj);
    var recs = leerTodo(HOJA_RECLUTAS, COL_RECLUTAS);

    var objetivo = null;
    for (var i = 0; i < recs.length; i++) {
      if (String(recs[i].id) === String(id)) objetivo = recs[i];
    }
    if (!objetivo) throw new Error('El recluta ya no existe.');

    var fila = {};
    for (var c = 0; c < cols.length; c++) fila[cols[c]] = objetivo[cols[c]];

    var permitidos = ['fecha', 'nombre', 'apellido', 'telefono', 'agenteId',
                      'agenteNombre', 'estadoUbicacion', 'urgencia', 'comentario'];
    for (var k = 0; k < permitidos.length; k++) {
      var campo = permitidos[k];
      if (cambios[campo] === undefined) continue;
      fila[campo] = campo === 'telefono' ? soloDigitos(cambios[campo])
                  : campo === 'fecha'    ? aFechaISO(cambios[campo])
                  : String(cambios[campo]);
    }
    fila.actualizado = ahora();

    hj.getRange(objetivo._fila, 1, 1, cols.length).setValues([aFila(fila, cols)]);
    return normalizarRecluta(fila);
  });
}

function cambiarEstatus(id, estatus, quien) {
  return conBloqueo(function () {
    if (ESTATUS_VALIDOS.indexOf(estatus) < 0) throw new Error('Estatus no válido: ' + estatus);

    var hj = hoja(HOJA_RECLUTAS, COL_RECLUTAS);
    var cols = encabezados(hj);
    var recs = leerTodo(HOJA_RECLUTAS, COL_RECLUTAS);

    for (var i = 0; i < recs.length; i++) {
      if (String(recs[i].id) !== String(id)) continue;

      var fila = {};
      for (var c = 0; c < cols.length; c++) fila[cols[c]] = recs[i][cols[c]];
      fila.estatus      = estatus;
      fila.estatusPor   = String(quien || 'Administrador');
      fila.estatusFecha = hoyISO();
      fila.actualizado  = ahora();

      hj.getRange(recs[i]._fila, 1, 1, cols.length).setValues([aFila(fila, cols)]);
      return normalizarRecluta(fila);
    }
    throw new Error('El recluta ya no existe.');
  });
}

function eliminarRecluta(id) {
  return conBloqueo(function () {
    var hj = hoja(HOJA_RECLUTAS, COL_RECLUTAS);
    var recs = leerTodo(HOJA_RECLUTAS, COL_RECLUTAS);
    for (var i = 0; i < recs.length; i++) {
      if (String(recs[i].id) === String(id)) { hj.deleteRow(recs[i]._fila); return true; }
    }
    throw new Error('El recluta ya no existe.');
  });
}

/* =========================================================================
   MANTENIMIENTO
   ========================================================================= */

/**
 * Agrega a la hoja Reclutas las columnas de COL_RECLUTAS que falten.
 * Ejecútala cada vez que agregues un campo nuevo.
 */
function sincronizarColumnas() {
  var hr = hoja(HOJA_RECLUTAS, COL_RECLUTAS);
  var actuales = encabezados(hr);
  var agregadas = [];

  for (var i = 0; i < COL_RECLUTAS.length; i++) {
    if (actuales.indexOf(COL_RECLUTAS[i]) < 0) {
      hr.getRange(1, actuales.length + agregadas.length + 1)
        .setValue(COL_RECLUTAS[i]).setFontWeight('bold');
      agregadas.push(COL_RECLUTAS[i]);
    }
  }

  SpreadsheetApp.getUi().alert(agregadas.length
    ? 'Columnas agregadas a "Reclutas": ' + agregadas.join(', ')
    : 'La hoja "Reclutas" ya tiene todas las columnas. No hubo cambios.');
  return agregadas;
}

/** Ejecuta esta función UNA VEZ para dejar la hoja lista. */
function instalar() {
  hoja(HOJA_AGENTES, COL_AGENTES);
  var hr = hoja(HOJA_RECLUTAS, COL_RECLUTAS);

  var cfg = hoja(HOJA_CONFIG, ['clave', 'valor']);
  if (cfg.getLastRow() < 2) {
    cfg.appendRow(['pinSupervisor', '4321']);
    cfg.appendRow(['pinAdmin', '1010']);
  }

  // Fecha y teléfono como texto plano: evita que Sheets reinterprete el
  // formato y que se pierdan los ceros a la izquierda del número.
  var cols = encabezados(hr);
  ['fecha', 'estatusFecha', 'telefono'].forEach(function (nombre) {
    var i = cols.indexOf(nombre) + 1;
    if (i > 0) hr.getRange(2, i, hr.getMaxRows() - 1).setNumberFormat('@');
  });

  // Lista desplegable de estatus dentro de la hoja, para que quien mire
  // directo el Sheet no pueda escribir un estatus inventado.
  var iEst = cols.indexOf('estatus') + 1;
  if (iEst > 0) {
    hr.getRange(2, iEst, hr.getMaxRows() - 1).setDataValidation(
      SpreadsheetApp.newDataValidation()
        .requireValueInList(ESTATUS_VALIDOS, true)
        .setAllowInvalid(false).build()
    );
  }

  SpreadsheetApp.getUi().alert(
    'Listo. Se crearon las hojas Agentes, Reclutas y Config.\n\n' +
    'PIN de supervisor: 4321 · PIN de administrador: 1010\n' +
    'Cámbialos en la hoja Config antes de usar esto en serio.'
  );
}
