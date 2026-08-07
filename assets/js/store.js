/* =========================================================================
   store.js — Capa de datos
   Detrás puede estar localStorage (demo) o Google Sheets (Apps Script).
   El resto de la aplicación nunca sabe cuál de los dos está activo.
   ========================================================================= */

/* =========================================================================
   Sesion — nivel de acceso vigente
   'ninguno'    → solo puede mirar
   'supervisor' → carga reclutas y corrige sus datos
   'admin'      → además cambia estatus y administra agentes
   ========================================================================= */

const Sesion = (() => {
  const CLAVE_PIN  = 'rec_pin';
  const CLAVE_ROL  = 'rec_rol';

  return {
    pin()   { return sessionStorage.getItem(CLAVE_PIN) || ''; },
    rol()   { return sessionStorage.getItem(CLAVE_ROL) || 'ninguno'; },

    esAdmin()      { return this.rol() === 'admin'; },
    // Un admin puede hacer todo lo que hace un supervisor.
    puedeCargar()  { return this.rol() === 'supervisor' || this.rol() === 'admin'; },

    entrar(pin, rol) {
      sessionStorage.setItem(CLAVE_PIN, pin);
      sessionStorage.setItem(CLAVE_ROL, rol);
    },
    salir() {
      sessionStorage.removeItem(CLAVE_PIN);
      sessionStorage.removeItem(CLAVE_ROL);
    },

    etiqueta() {
      return { admin: 'Administrador', supervisor: 'Supervisor' }[this.rol()] || 'Invitado';
    },
  };
})();

const Store = (() => {

  /* =======================================================================
     BACKEND DEMO — localStorage
     ======================================================================= */

  const LS_AGENTES  = 'rec_agentes_v1';
  const LS_RECLUTAS = 'rec_reclutas_v1';

  function leerLS(clave, porDefecto) {
    try {
      const raw = localStorage.getItem(clave);
      return raw ? JSON.parse(raw) : porDefecto;
    } catch {
      return porDefecto;
    }
  }

  function escribirLS(clave, valor) {
    localStorage.setItem(clave, JSON.stringify(valor));
  }

  function sembrarDemo() {
    if (localStorage.getItem(LS_AGENTES)) return;

    const nombres = [
      ['Carlos Méndez', 'Alfa'],     ['María Fernández', 'Alfa'],
      ['José Ramírez', 'Alfa'],      ['Ana Lucía Pérez', 'Bravo'],
      ['Diego Castillo', 'Bravo'],   ['Sofía Morales', 'Bravo'],
      ['Luis Enrique Gil', 'Charlie'], ['Karla Súchite', 'Charlie'],
    ];
    const agentes = nombres.map(([nombre, equipo], i) => ({
      id: 'a' + (i + 1), nombre, equipo, activo: true, creado: hoyISO(),
    }));

    // Generador con semilla fija: los datos de prueba no cambian al recargar.
    let semilla = 20260807;
    const rnd = () => {
      semilla = (semilla * 1103515245 + 12345) % 2147483648;
      return semilla / 2147483648;
    };
    const entre = (a, b) => a + Math.floor(rnd() * (b - a + 1));
    const deLista = lista => lista[entre(0, lista.length - 1)];

    const pilaNombres = ['Jorge', 'Wendy', 'Óscar', 'Brenda', 'Kevin', 'Astrid',
      'Mario', 'Gabriela', 'Erick', 'Lucía', 'Byron', 'Silvia', 'Rodrigo',
      'Paola', 'Héctor', 'Mónica', 'Julio', 'Andrea', 'Marvin', 'Claudia'];
    const pilaApellidos = ['López', 'García', 'Hernández', 'Martínez', 'Cruz',
      'Rodríguez', 'Santos', 'Vásquez', 'Ortiz', 'Aguilar', 'Batres', 'Chacón'];
    const estadosFrec = ['Utah', 'Texas', 'Florida', 'California', 'Nevada',
      'Arizona', 'Georgia', 'North Carolina'];
    const comentarios = [
      'Muy interesado, pidió que le llamaran hoy mismo.',
      'Trabaja de noche, llamar después de las 2 pm.',
      'Ya tiene licencia de otro estado.',
      'Pidió información por escrito antes de la llamada.',
      'Referido por un cliente satisfecho.',
      '', '', '',
    ];

    const reclutas = [];
    for (let d = 62; d >= 0; d--) {
      const fecha = sumarDias(hoyISO(), -d);
      const diaSemana = new Date(fecha.replace(/-/g, '/')).getDay();
      if (diaSemana === 0) continue;

      for (let k = entre(0, 4); k > 0; k--) {
        const ag = agentes[entre(0, agentes.length - 1)];

        // Entre más viejo el recluta, más lejos suele haber llegado.
        const avance = Math.min(6, Math.floor(d / 9) + entre(0, 2));
        let estatus = ESTATUS[Math.min(avance, 5)].label;
        if (avance >= 5 && rnd() < 0.3) estatus = 'Examen reprobado';

        reclutas.push({
          id: nuevoId(),
          fecha,
          nombre: deLista(pilaNombres),
          apellido: deLista(pilaApellidos),
          telefono: `${entre(2, 9)}0${entre(1, 9)}${entre(1000000, 9999999)}`.slice(0, 10),
          agenteId: ag.id,
          agenteNombre: ag.nombre,
          estadoUbicacion: deLista(estadosFrec),
          urgencia: rnd() < 0.2 ? 'Llamar de inmediato'
                  : rnd() < 0.15 ? 'Esperar unos días' : 'Normal',
          comentario: deLista(comentarios),
          estatus,
          estatusPor: estatus === ESTATUS_INICIAL ? '' : 'Administrador',
          estatusFecha: estatus === ESTATUS_INICIAL ? '' : sumarDias(fecha, entre(1, 5)),
          creado: fecha,
        });
      }
    }

    escribirLS(LS_AGENTES, agentes);
    escribirLS(LS_RECLUTAS, reclutas);
  }

  const demo = {
    async listarAgentes() {
      return leerLS(LS_AGENTES, []);
    },

    async crearAgente({ nombre, equipo, activo }) {
      const agentes = leerLS(LS_AGENTES, []);
      if (agentes.some(a => a.nombre.toLowerCase() === nombre.toLowerCase())) {
        throw new Error('Ya existe un agente con ese nombre.');
      }
      const ag = { id: nuevoId(), nombre, equipo, activo: activo !== false, creado: hoyISO() };
      agentes.push(ag);
      escribirLS(LS_AGENTES, agentes);
      return ag;
    },

    async actualizarAgente(id, cambios) {
      const agentes = leerLS(LS_AGENTES, []);
      const i = agentes.findIndex(a => a.id === id);
      if (i < 0) throw new Error('Agente no encontrado.');

      const nombreNuevo = (cambios.nombre ?? agentes[i].nombre).toLowerCase();
      if (agentes.some((a, j) => j !== i && a.nombre.toLowerCase() === nombreNuevo)) {
        throw new Error('Ya existe otro agente con ese nombre.');
      }
      agentes[i] = { ...agentes[i], ...cambios };
      escribirLS(LS_AGENTES, agentes);

      if (cambios.nombre) {
        const recs = leerLS(LS_RECLUTAS, []);
        recs.forEach(r => { if (r.agenteId === id) r.agenteNombre = cambios.nombre; });
        escribirLS(LS_RECLUTAS, recs);
      }
      return agentes[i];
    },

    async eliminarAgente(id, { borrarReclutas = false } = {}) {
      escribirLS(LS_AGENTES, leerLS(LS_AGENTES, []).filter(a => a.id !== id));
      if (borrarReclutas) {
        escribirLS(LS_RECLUTAS, leerLS(LS_RECLUTAS, []).filter(r => r.agenteId !== id));
      }
      return true;
    },

    async listarReclutas({ desde, hasta, agenteId, estatus } = {}) {
      let recs = leerLS(LS_RECLUTAS, []);
      if (desde)    recs = recs.filter(r => r.fecha >= desde);
      if (hasta)    recs = recs.filter(r => r.fecha <= hasta);
      if (agenteId) recs = recs.filter(r => r.agenteId === agenteId);
      if (estatus)  recs = recs.filter(r => r.estatus === estatus);
      return recs.sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0));
    },

    /** Busca un teléfono ya cargado. Devuelve el recluta o null. */
    async buscarPorTelefono(telefono, exceptoId = '') {
      const d = soloDigitos(telefono);
      if (!d) return null;
      return leerLS(LS_RECLUTAS, [])
        .find(r => soloDigitos(r.telefono) === d && r.id !== exceptoId) || null;
    },

    async crearRecluta(rec) {
      const recs = leerLS(LS_RECLUTAS, []);
      const nuevo = {
        ...rec,
        id: nuevoId(),
        estatus: ESTATUS_INICIAL,
        estatusPor: '',
        estatusFecha: '',
        creado: new Date().toISOString(),
      };
      recs.push(nuevo);
      escribirLS(LS_RECLUTAS, recs);
      return nuevo;
    },

    /** Solo datos de contacto. El estatus tiene su propia función. */
    async actualizarRecluta(id, cambios) {
      const recs = leerLS(LS_RECLUTAS, []);
      const i = recs.findIndex(r => r.id === id);
      if (i < 0) throw new Error('El recluta ya no existe.');

      const permitidos = ['nombre', 'apellido', 'telefono', 'agenteId',
                          'agenteNombre', 'estadoUbicacion', 'urgencia', 'comentario'];
      for (const k of permitidos) {
        if (cambios[k] !== undefined) recs[i][k] = cambios[k];
      }
      recs[i].actualizado = new Date().toISOString();
      escribirLS(LS_RECLUTAS, recs);
      return recs[i];
    },

    async cambiarEstatus(id, estatus, quien) {
      const recs = leerLS(LS_RECLUTAS, []);
      const i = recs.findIndex(r => r.id === id);
      if (i < 0) throw new Error('El recluta ya no existe.');
      if (!ESTATUS.some(e => e.label === estatus)) throw new Error('Estatus no válido.');

      recs[i].estatus      = estatus;
      recs[i].estatusPor   = quien || 'Administrador';
      recs[i].estatusFecha = hoyISO();
      escribirLS(LS_RECLUTAS, recs);
      return recs[i];
    },

    async eliminarRecluta(id) {
      const recs = leerLS(LS_RECLUTAS, []);
      const quedan = recs.filter(r => r.id !== id);
      if (quedan.length === recs.length) throw new Error('El recluta ya no existe.');
      escribirLS(LS_RECLUTAS, quedan);
      return true;
    },

    /** Devuelve el rol que corresponde al PIN, o 'ninguno'. */
    async validarPin(pin) {
      if (pin && pin === CONFIG.PIN_ADMIN_DEMO)      return 'admin';
      if (pin && pin === CONFIG.PIN_SUPERVISOR_DEMO) return 'supervisor';
      return 'ninguno';
    },

    async reiniciarDemo() {
      localStorage.removeItem(LS_AGENTES);
      localStorage.removeItem(LS_RECLUTAS);
      sembrarDemo();
      return true;
    },
  };

  /* =======================================================================
     BACKEND SHEETS — Google Apps Script
     POST con Content-Type text/plain para evitar el preflight CORS que
     Apps Script no responde.
     ======================================================================= */

  async function llamar(accion, datos = {}) {
    if (!CONFIG.SHEETS_URL) {
      throw new Error('Falta configurar CONFIG.SHEETS_URL en assets/js/config.js');
    }
    const res = await fetch(CONFIG.SHEETS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ accion, ...datos, pin: Sesion.pin() }),
    });
    if (!res.ok) throw new Error(`Error de red (${res.status})`);
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Error en el servidor.');
    return json.data;
  }

  const sheets = {
    listarAgentes:      ()              => llamar('listarAgentes'),
    crearAgente:        (a)             => llamar('crearAgente', { agente: a }),
    actualizarAgente:   (id, cambios)   => llamar('actualizarAgente', { id, cambios }),
    eliminarAgente:     (id, o = {})    => llamar('eliminarAgente', { id, ...o }),

    listarReclutas:     (f = {})        => llamar('listarReclutas', f),
    buscarPorTelefono:  (t, e = '')     => llamar('buscarPorTelefono', { telefono: t, exceptoId: e }),
    crearRecluta:       (r)             => llamar('crearRecluta', { recluta: r }),
    actualizarRecluta:  (id, cambios)   => llamar('actualizarRecluta', { id, cambios }),
    cambiarEstatus:     (id, e, quien)  => llamar('cambiarEstatus', { id, estatus: e, quien }),
    eliminarRecluta:    (id)            => llamar('eliminarRecluta', { id }),

    validarPin:         (pin)           => llamar('validarPin', { pinPrueba: pin }),
    reiniciarDemo:      async ()        => { throw new Error('No disponible en modo Sheets.'); },
  };

  if (CONFIG.MODO === 'demo') sembrarDemo();

  const backend = CONFIG.MODO === 'sheets' ? sheets : demo;
  return { ...backend, esDemo: CONFIG.MODO === 'demo' };
})();
