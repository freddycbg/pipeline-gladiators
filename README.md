# Control de Reclutamiento · Gladiator's Team

Aplicación web para llevar el pipeline de reclutamiento: los supervisores cargan
reclutas, el administrador mueve su estatus, y todo el equipo ve el avance y las
estadísticas.

- **Frontend:** HTML, CSS y JavaScript sin dependencias externas.
- **Backend:** Google Sheets vía Google Apps Script. Sin servidor propio.
- **Arranque:** viene con datos de prueba; no requiere configuración para verlo.

---

## 1. Verlo funcionando ahora (modo de prueba)

```bash
node dev-server.js
```

Abre <http://localhost:5174>. Los datos se guardan solo en tu navegador.

| PIN de prueba | Rol | Puede |
|---|---|---|
| `4321` | Supervisor / GA / MGA / RGA | Cargar reclutas, corregir sus datos, eliminarlos |
| `1010` | Administrador | Todo lo anterior **más** cambiar el estatus y administrar agentes |
| *(sin PIN)* | Invitado | Solo ver reclutas y estadísticas |

---

## 2. Los tres niveles de acceso

Este es el corazón de la aplicación, así que conviene tenerlo claro:

- **Ver no requiere PIN.** Cualquiera con el enlace consulta el pipeline y las
  estadísticas. Es deliberado: los agentes necesitan ver en qué va su recluta.
- **Cargar y corregir requiere PIN de supervisor.** La pestaña *Cargar recluta*
  aparece bloqueada sin él.
- **Cambiar el estatus es exclusivo del administrador.** Ni siquiera un
  supervisor puede moverlo. El estatus inicial siempre es *Pendiente por llamar*
  y lo pone el sistema, no quien carga.

**Los permisos se validan en el servidor**, no solo en el navegador. Aunque
alguien manipule el JavaScript de la página, el Apps Script rechaza la operación
si el PIN no corresponde. La lista está en `REQUIERE_SUPERVISOR` y
`REQUIERE_ADMIN` dentro de `apps-script/Codigo.gs`.

---

## 3. Conectar Google Sheets

### 3.1 Crear la hoja y pegar el código

1. Crea una hoja nueva en <https://sheets.new>.
2. **Extensiones → Apps Script**.
3. Borra el contenido y pega todo [`apps-script/Codigo.gs`](apps-script/Codigo.gs).
4. Guarda y ejecuta una vez la función **`instalar`**. Google pedirá
   autorización la primera vez. Esto crea las hojas `Agentes`, `Reclutas` y
   `Config`, y deja el estatus como lista desplegable dentro del Sheet.

### 3.2 Publicar el Web App

1. **Implementar → Nueva implementación** → tipo **Aplicación web**.
2. *Ejecutar como:* **Yo**.
3. *Quién tiene acceso:* **Cualquier usuario**.
4. Copia la **URL** — termina en `/exec`.

### 3.3 Apuntar la página a la hoja

En [`assets/js/config.js`](assets/js/config.js):

```js
MODO: 'sheets',
SHEETS_URL: 'https://script.google.com/macros/s/AKfycb.../exec',
```

### 3.4 Cambiar los PINs

En la hoja `Config`, filas `pinSupervisor` y `pinAdmin`. Efecto inmediato, sin
tocar código.

> Cada vez que edites `Codigo.gs`, crea una **nueva versión** de la
> implementación (Implementar → Administrar implementaciones → ✏️ → Versión:
> Nueva). Si no, Google sigue sirviendo el código anterior.

---

## 4. Cargar el catálogo de agentes

Este proyecto tiene su **propio catálogo**, independiente del de la página de
indicadores. Dos formas de llenarlo:

- **A mano:** pestaña *Agentes* (requiere PIN de admin) → *+ Nuevo agente*.
- **Copiando:** abre el Google Sheet de indicadores, copia las filas de su hoja
  `Agentes` y pégalas en la hoja `Agentes` de este proyecto. Las columnas son
  las mismas (`id`, `nombre`, `equipo`, `activo`, `creado`).

Si un agente sale del equipo, **desactívalo** en vez de eliminarlo: así
desaparece del formulario de carga pero sus reclutas siguen contando en el
histórico.

---

## 5. Subir al hosting

Sube a la carpeta pública del sitio:

```
index.html
assets/
```

`dev-server.js`, `apps-script/`, `.claude/` y este README no hacen falta en
producción.

---

## 6. Estructura

| Archivo | Qué hace |
|---|---|
| `index.html` | Estructura de las cuatro pestañas |
| `assets/css/styles.css` | Estilos, modo claro y oscuro |
| `assets/js/config.js` | **Configuración, estatus, urgencias y estados** |
| `assets/js/util.js` | Fechas, teléfonos, formatos, ayudas de DOM |
| `assets/js/store.js` | Capa de datos y control de sesión |
| `assets/js/charts.js` | Gráficas en SVG, sin librerías |
| `assets/js/app.js` | Lógica de la interfaz |
| `apps-script/Codigo.gs` | Backend dentro del Google Sheet |
| `dev-server.js` | Servidor local para desarrollo |

---

## 7. Cambiar los estatus del pipeline

Los siete estatus están en `ESTATUS` dentro de `assets/js/config.js`. El campo
`nivel` indica qué tan lejos llegó la persona y es lo que alimenta el embudo.

Nota importante: **"Examen reprobado" comparte nivel 4 con "Agendado para el
examen"**. Es a propósito — quien reprobó sí llegó a esa etapa, y si le diéramos
nivel 5 aparecería como si hubiera aprobado.

Si cambias la lista, hay que hacerlo en **tres lugares**:

1. `ESTATUS` en `assets/js/config.js`
2. `ESTATUS_VALIDOS` en `apps-script/Codigo.gs`
3. Volver a ejecutar `instalar` para actualizar la lista desplegable del Sheet

Los reclutas ya guardados conservan el texto anterior, así que si renombras un
estatus hay que actualizar también las filas existentes en la hoja.

---

## 8. Notas de funcionamiento

- **Duplicados por teléfono:** al escribir un número ya registrado aparece un
  aviso con el nombre, el agente que lo cargó y su estatus. No bloquea el
  guardado — a veces una persona vuelve a aplicar — pero pide confirmación.
- **Teléfonos:** se guardan solo como dígitos y se muestran formateados. Así la
  búsqueda y la detección de duplicados funcionan sin importar cómo se escribió.
- **Urgencia de contacto:** campo aparte del comentario, para poder ordenar la
  cola de llamadas. Los marcados *Llamar de inmediato* muestran una insignia
  roja en el listado. El comentario libre sigue existiendo para todo lo demás.
- **Efectividad:** porcentaje de los reclutas de un agente que llegó a *Examen
  aprobado*. Solo se calcula con **3 o más reclutas** — por debajo de eso un
  porcentaje engaña más de lo que informa (1 de 1 sería "100% efectivo").
- **Bitácora de estatus:** cada cambio guarda quién lo hizo y cuándo. Se ve al
  pasar el cursor sobre la insignia de estatus.
- **Estado vs. estatus:** *Estado* es dónde vive la persona (Utah, Texas…);
  *estatus* es su etapa en el proceso. Son campos distintos.
