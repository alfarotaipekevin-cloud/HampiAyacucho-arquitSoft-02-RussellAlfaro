# Spec 012 · Turnos de médicos, ausencias y tipos de cupo

| Campo | Valor |
| :--- | :--- |
| **Cubre** | HU17 (ampliación: médicos y su rol mensual) · RF09 (parcial) · RN-01, RN-06, RN-09, RR-03 |
| **Módulo** | `citas` (API) y web Angular (`/administracion` → pestaña *Rol de turnos*; `/admision` → *Cupo de ventanilla*) |
| **Roles** | `ADMINISTRADOR` (rol de turnos) · `PERSONAL_SALUD` (cupo de ventanilla) |
| **Estado** | Implementada |
| **Versión** | 1.0 |
| **Fecha** | 10/12/2026 |

---

## 1. Contexto

Hasta la spec 010 los cupos salían de **horarios fijos** (programaciones: "lunes a sábado de 08:00 a 13:00"). Así no trabajan los médicos de un hospital del MINSA o de EsSalud: cada jefe de servicio publica un **rol de turnos mensual** donde cada médico tiene, día por día, turno de mañana, de tarde, guardia de 12 horas o descanso; además salen de vacaciones, tienen licencias y capacitaciones, y a veces se bloquean unas horas para una junta médica. Los cupos tampoco son todos para internet: una parte se entrega en la ventanilla de admisión y otra se reserva para pacientes referidos.

El 10/12/2026 Kevin aprobó: (1) rol de turnos mensual, (2) ausencias que anulan cupos y dejan las citas por reprogramar con SMS, (3) bloqueo de agenda por horas, (4) tipos de cupo web / ventanilla / referencia, (5) reglas del rol y (6) el médico como entidad con su CMP. El rol MÉDICO y la atención están en la [spec 013](../013-rol-medico/spec.md).

## 2. Alcance

**Incluye:**
- **Médicos** del servicio con CMP, nombre, DNI de su cuenta (opcional), consultorio y minutos por cita.
- **Rol de turnos mensual** en un calendario de colores: el administrador elige un "pincel" (M, T, GD, GN, L) y toca los días. Botón *Copiar mes anterior*.
- **Ausencias** (vacaciones, licencia, capacitación, otra) y **bloqueos** de unas horas.
- **Tipos de cupo**: de cada 10 cupos de consulta, 6 se ofrecen en la web, 3 en la ventanilla de admisión y 1 para referencias.
- **Cupo de ventanilla** en la pantalla de admisión: el personal elige la hora y escribe el DNI del paciente.
- Cada cambio rehace los cupos y avisa por SMS a los pacientes que pierden su horario.

**No incluye (no aprobado todavía):** lista de espera del paciente, informes de ausentismo, intercambio de turnos entre médicos.

**Convivencia con la spec 010:** los horarios fijos siguen funcionando (pestaña *Horarios fijos*). La pestaña *Rol de turnos* maneja a los médicos registrados como entidad. Un consultorio ocupado por un horario fijo también cuenta para RT-05.

## 3. Turnos

| Código | Turno | Horario (Lima) | Horas | ¿Consulta externa? |
| :--- | :--- | :--- | :--- | :--- |
| M | Mañana | 07:00–13:00 | 6 | Sí |
| T | Tarde | 13:00–19:00 | 6 | Sí |
| GD | Guardia diurna | 07:00–19:00 | 12 | No (emergencia) |
| GN | Guardia nocturna | 19:00–07:00 | 12 | No (emergencia) |
| L | Libre | — | 0 | No |

## 4. Reglas

| ID | Regla |
| :--- | :--- |
| RT-01 | Un médico tiene CMP de 4 a 6 dígitos (único), nombre (máx. 80), DNI opcional de 8 dígitos (único), consultorio (máx. 40) y cita de 10 a 60 minutos. Se registra en un servicio (establecimiento + especialidad) que ya existe. Cambiar consultorio, duración o estado rehace sus cupos. |
| RT-02 | No se cambia el turno de un día que ya pasó. |
| RT-03 | Un médico desactivado no recibe turnos; desactivarlo anula sus cupos libres. |
| RT-04 | Un día con ausencia solo puede quedar libre. |
| RT-05 | Un consultorio no lo usan dos médicos a la vez (turno M/T de otro médico u horario fijo activo en esa franja). |
| RT-06 | Tope de **150 horas** programadas por médico en un mes. |
| RT-07 | Después de una guardia nocturna (GN) el día siguiente queda libre (descanso post guardia). |
| RT-08 | Una ausencia dura de 1 a 60 días, no empieza en un día pasado ni se cruza con otra. Sus días no ofrecen cupos; las citas tomadas pasan a **por reprogramar**. Anular la ausencia devuelve los cupos y restablece las citas que aún no se movieron. |
| RT-09 | Un bloqueo quita unas horas (`HH:MM`) de un día con turno de consulta; tiene motivo (máx. 120). |
| RT-10 | Tipos de cupo según su posición en el turno (patrón W W A W W A W W A R). La web solo ofrece y reserva cupos `WEB`; un cupo `ADMISION` o `REFERENCIA` responde 409 `CUPO_DE_VENTANILLA`. |
| RT-11 | Los cupos se generan desde el rol para la ventana de reserva (hoy y 30 días, RN-06), solo los futuros, con id determinista `md-<médico>-<AAAAMMDD>-<HHMM>`. La reconciliación es atómica: crea o reactiva los que faltan, **anula** los libres que sobran y **suspende** los ocupados que sobran. Se borra la caché de cupos de esos días (Decorator, ADR-004). |
| RT-12 | Una cita cuyo cupo se suspende queda `porReprogramar` y el paciente recibe un SMS. Esa reprogramación **no cuenta** para el límite de RR-03. Si la cita se cancela o se mueve, el cupo suspendido queda `ANULADO`. |
| RT-13 | El rol del mes muestra un renglón por médico del servicio, una columna por día, sus horas del mes, ausencias y bloqueos. |
| RT-14 | *Copiar mes anterior* llena solo los días vacíos con el turno del mismo día de la semana de 4 semanas antes (5 si cae en el mismo mes). Un día que rompería una regla queda libre y se informa. |
| RT-15 | La ventanilla de admisión ve los cupos libres de su establecimiento (hoy a 7 días) por tipo y entrega cualquiera a un paciente con cuenta (por DNI); sin cuenta responde 404 `PACIENTE_SIN_CUENTA`. Se aplican las mismas reglas de la reserva (RN-01, RN-02, RN-10) y se envía el SMS. |

## 5. Contrato (OpenAPI: etiqueta *Turnos de médicos*)

| Método | Ruta | Rol | Respuesta | Errores |
| :--- | :--- | :--- | :--- | :--- |
| GET | `/citas/admin/turnos/definiciones` | ADMIN | turnos, tipos de ausencia, canales, tope de horas | — |
| GET | `/citas/admin/medicos` | ADMIN | `Medico[]` (filtros `establecimientoId`, `especialidadId`) | — |
| POST | `/citas/admin/medicos` | ADMIN | 201 · `Medico` | 400 · 404 `SERVICIO_NO_EXISTE` · 409 `CMP_EXISTENTE`, `DNI_MEDICO_EXISTENTE` |
| PATCH | `/citas/admin/medicos/{id}` | ADMIN | `{ medico, ...Sincronizacion }` | 400 · 404 |
| GET | `/citas/admin/rol` | ADMIN | `RolMensual` (`establecimientoId`, `especialidadId`, `mes=AAAA-MM`) | 400 |
| POST | `/citas/admin/rol/copiar` | ADMIN | `{ copiados, omitidos[] }` | 400 |
| PUT | `/citas/admin/medicos/{id}/turnos/{dia}` | ADMIN | `{ tipo, horasMes, ...Sincronizacion }` | 409 `DIA_PASADO`, `MEDICO_INACTIVO`, `MEDICO_AUSENTE`, `CONSULTORIO_OCUPADO`, `DESCANSO_POST_GUARDIA`, `TOPE_HORAS` |
| POST | `/citas/admin/medicos/{id}/ausencias` | ADMIN | 201 · `{ ausencia, ...Sincronizacion }` | 400 · 409 `AUSENCIA_SUPERPUESTA` |
| POST | `/citas/admin/ausencias/{id}/anular` | ADMIN | `Sincronizacion` | 404 |
| POST | `/citas/admin/medicos/{id}/bloqueos` | ADMIN | 201 · `{ bloqueo, ...Sincronizacion }` | 400 · 409 `SIN_TURNO_DE_CONSULTA` |
| POST | `/citas/admin/bloqueos/{id}/anular` | ADMIN | `Sincronizacion` | 404 |
| GET | `/citas/admision/presencial` | PERSONAL | `{ fecha, porCanal, cupos[] }` | 400 · 403 `SIN_ESTABLECIMIENTO` |
| POST | `/citas/admision/presencial` | PERSONAL | 201 · `Ficha` | 404 `PACIENTE_SIN_CUENTA` · 409 |

`Sincronizacion = { cuposOfrecidos, cuposAnulados, citasAfectadas, citasRestablecidas, avisosEnviados }`.

## 6. Criterios de aceptación

| ID | Dado / Cuando / Entonces | Prueba |
| :--- | :--- | :--- |
| CA-012-1 | Solo el administrador gestiona médicos y el rol; ve los médicos de un servicio. | `pruebas/api/turnos.test.ts` |
| CA-012-2 | El rol del mes muestra un renglón por médico con sus turnos y horas (RT-13). | ídem |
| CA-012-3 | La web solo ofrece los cupos WEB del turno; un cupo de ventanilla no se reserva por internet (RT-10). | ídem |
| CA-012-4 | Cambiar el turno de un día rehace sus cupos (RT-11). | ídem |
| CA-012-5 | Día pasado, descanso post guardia, consultorio ocupado y tope de horas se rechazan (RT-02, RT-05, RT-06, RT-07). | ídem + `unitarias/turnos.test.ts` |
| CA-012-6 | Una ausencia anula los cupos y deja la cita por reprogramar con SMS; anularla la restablece (RT-08, RT-12). | ídem + `integracion/postgres.test.ts` |
| CA-012-7 | Un bloqueo quita unas horas; la cita afectada se reprograma sin gastar su límite (RT-09, RT-12). | ídem |
| CA-012-8 | Copiar el mes anterior llena los días vacíos con el turno de 4 semanas antes (RT-14). | ídem |
| CA-012-9 | Admisión da un cupo de ventanilla a un paciente con cuenta (RT-15). | ídem |
| CA-012-10 | Desactivar a un médico anula sus cupos libres (RT-03). | ídem |
| CA-012-11 | El administrador ve el rol de turnos con la médica demo y su panel de ausencias; la pantalla no tiene errores críticos de accesibilidad. | `web/e2e/medico.spec.ts`, `web/e2e/accesibilidad.spec.ts` |

## 7. Plan técnico

| Capa | Elementos |
| :--- | :--- |
| Dominio | `Medico`, `turnos.ts` (TURNOS, `validarTurno`, `validarAusencia`, `validarBloqueo`, `planificarCupos`), `Cupo` con `medicoId`, `canal`, `suspendido`; `Cita.porReprogramar` |
| Aplicación | `TurnosMedicosUseCase`, `PlanificadorAgenda` (ventana + reconciliación), `CupoPresencialUseCase`; `ReservarCitaUseCase` recibe los canales permitidos |
| Puertos | `RepositorioTurnos` (médicos, turnos, ausencias, bloqueos, `sincronizarCupos`), `Notificador.citaPorReprogramar`, `DirectorioPacientes.buscarPorDni` |
| Infraestructura | memoria y PostgreSQL (`sincronizarCupos` en una transacción); `TurnosConInvalidacionRepository` (Decorator) borra la caché de cupos |
| Datos | migración `006_turnos_medicos.sql`: tablas `medicos`, `turnos`, `ausencias`, `bloqueos`; `cupos.medico_id`, `canal`, `suspendido`; `citas.por_reprogramar` |
| Web | `RolTurnos` (calendario con columna fija y desplazamiento lateral en el celular, pinceles, panel lateral / hoja inferior), `CupoVentanilla` en admisión, aviso *por reprogramar* en la ficha y en *Mis citas* |

**Semilla:** 4 médicos demo (3 en el H. Regional, 1 en Huanta) con su rol del mes actual y el siguiente. La semilla nunca sobrescribe un turno que el administrador cambió.
