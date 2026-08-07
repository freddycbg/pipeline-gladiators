/* =========================================================================
   config.js — Configuración central
   Control de Reclutamiento · Gladiator's Team
   ========================================================================= */

const CONFIG = {
  /* -----------------------------------------------------------------------
     MODO DE DATOS
     'demo'   → datos de prueba en el navegador (localStorage). Sin servidor.
     'sheets' → datos reales en Google Sheets vía Google Apps Script.
     ----------------------------------------------------------------------- */
  MODO: 'sheets',

  // URL del Web App de Apps Script (termina en /exec)
  SHEETS_URL: 'https://script.google.com/macros/s/AKfycbyUUMLxzmn572EDVI2a104zSdzKXCR_QO0vg9YMBr2yhgslWRpK52-imFxvjIQ845TYlQ/exec',

  /* -----------------------------------------------------------------------
     PINES DE ACCESO (solo modo demo — en 'sheets' viven en la hoja Config)

     SUPERVISOR → cargar reclutas nuevos y corregir sus datos.
                  Lo usan supervisores, GA, MGA y RGA.
     ADMIN      → cambiar el estatus del pipeline y administrar agentes.
                  Ni siquiera los supervisores pueden hacer esto.

     Un admin puede hacer todo lo que hace un supervisor.
     ----------------------------------------------------------------------- */
  PIN_SUPERVISOR_DEMO: '4321',
  PIN_ADMIN_DEMO:      '1010',

  EQUIPO: "Gladiator's Team",
};

/* =========================================================================
   ESTATUS DEL PIPELINE — fuente única de verdad

   `nivel` = qué tan lejos llegó la persona en el proceso. Sirve para el
   embudo: alguien que reprobó el examen SÍ llegó a presentarlo, por eso
   comparte nivel con "Agendado para el examen".
   ========================================================================= */
const ESTATUS = [
  { label: 'Pendiente por llamar',    nivel: 0, tono: 'neutro' },
  { label: 'Agendado para Webinar',   nivel: 1, tono: 'proceso' },
  { label: 'Agendado para entrevista',nivel: 2, tono: 'proceso' },
  { label: 'En proceso de estudio',   nivel: 3, tono: 'proceso' },
  { label: 'Agendado para el examen', nivel: 4, tono: 'proceso' },
  { label: 'Examen aprobado',         nivel: 5, tono: 'bien',   terminal: true },
  { label: 'Examen reprobado',        nivel: 4, tono: 'mal',    terminal: true },
];

const ESTATUS_INICIAL = 'Pendiente por llamar';

/* Etapas del embudo, en orden. "Examen reprobado" no es una etapa: es un
   desenlace de la etapa "Agendado para el examen". */
const ETAPAS_EMBUDO = [
  { label: 'Cargados',            nivel: 0 },
  { label: 'Webinar',             nivel: 1 },
  { label: 'Entrevista',          nivel: 2 },
  { label: 'En estudio',          nivel: 3 },
  { label: 'Agendado a examen',   nivel: 4 },
  { label: 'Examen aprobado',     nivel: 5 },
];

function estatusPorLabel(label) {
  return ESTATUS.find(e => e.label === label) || ESTATUS[0];
}

/* =========================================================================
   URGENCIA DE CONTACTO
   El mensaje de reclutamiento suele decir "que le llamen ya" o "que espere".
   Guardarlo como campo aparte permite ordenar la cola de llamadas; el
   comentario libre se conserva igual para todo lo demás.
   ========================================================================= */
const URGENCIAS = [
  { label: 'Llamar de inmediato', peso: 0, tono: 'mal' },
  { label: 'Normal',              peso: 1, tono: 'neutro' },
  { label: 'Esperar unos días',   peso: 2, tono: 'proceso' },
];

const URGENCIA_INICIAL = 'Normal';

/* =========================================================================
   ESTADOS DE ESTADOS UNIDOS
   ========================================================================= */
const ESTADOS_US = [
  'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado',
  'Connecticut', 'Delaware', 'District of Columbia', 'Florida', 'Georgia',
  'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky',
  'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota',
  'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire',
  'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota',
  'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island',
  'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont',
  'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming',
];
