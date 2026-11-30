# Spec 010 · Rol administrador

| Campo | Valor |
| :--- | :--- |
| **Cubre** | HU17 (administrar cuentas, personal y horarios) · RF09 (parcial: gestión de accesos) · RN-06, RN-08, RI-05, RI-08 |
| **Módulo** | `identidad` (cuentas) y `citas` (personal, médicos y horarios) en la API; web Angular (`/administracion`) |
| **Rol** | `ADMINISTRADOR` |
| **Estado** | Implementada |
| **Versión** | 1.0 |
| **Sprint objetivo** | Sprint 5 del equipo (30/11/2026) |

---

## 1. Contexto

El rol `ADMINISTRADOR` existía desde el esquema inicial (cuenta demo **70000097**), pero al ingresar solo veía la tarjeta "Auditoría · Próximamente". Las cuentas del personal, el establecimiento donde trabaja cada uno y los horarios de los médicos estaban fijos en la semilla (`db/semilla.ts`): para cambiar un médico o un horario había que modificar el código.

El 30/11/2026 Kevin aprobó cuatro funciones para el administrador: (1) resumen del sistema, (2) gestión de usuarios, (3) establecimiento del personal de salud y (4) médicos y horarios.

## 2. Alcance

**Incluye:**
- Tarjeta **Administración** en el portal y enlace en la barra para el rol `ADMINISTRADOR`.
- **Resumen:** cuentas por rol, bloqueadas y desactivadas; citas de hoy de toda la red por estado; citas reservadas de los próximos 7 días; ocupación de cupos de los próximos 7 días por establecimiento; horarios activos y médicos.
- **Usuarios:** buscar por DNI o nombre y filtrar por rol; crear cuentas del personal o de otros administradores; cambiar el rol; activar o desactivar; desbloquear; restablecer la contraseña.
- **Personal:** asignar o quitar el establecimiento de cada persona del personal de salud (lo que usa la admisión, spec 007).
- **Médicos y horarios:** crear, editar, activar y desactivar horarios de atención (programaciones). De ellos salen los cupos de los próximos 30 días.

**No incluye (pendiente, opcional):**
- Alta de especialidades o establecimientos nuevos.
- Registro de auditoría (quién cambió qué y cuándo); la tarjeta "Auditoría" sigue como *Próximamente*.
- Borrar cuentas (solo se desactivan, para conservar el historial de citas).

## 3. Reglas

| ID | Regla |
| :--- | :--- |
| RAD-01 | El resumen solo muestra cifras agregadas; no lista pacientes ni sus citas. |
| RAD-02 | La búsqueda acepta DNI o parte del nombre, sin importar mayúsculas ni tildes, y devuelve como máximo 50 cuentas (con el total). Nunca devuelve el hash de la contraseña. |
| RAD-03 | El administrador crea cuentas con DNI (8 dígitos), nombres, apellido paterno, apellido materno opcional, celular (RI-06), correo opcional, rol y contraseña inicial (RI-05). No consulta RENIEC: los pacientes siguen creando su cuenta con RENIEC (spec 002). Un DNI con cuenta da 409 `CUENTA_EXISTENTE`. |
| RAD-04 | Una cuenta **desactivada** no puede iniciar sesión (403 `CUENTA_DESACTIVADA`); sus datos y citas se conservan. El aviso se da solo después de comprobar la contraseña, para no revelar el estado a quien no la sabe (RI-07). Un token ya emitido sigue vigente hasta que vence (30 minutos). |
| RAD-05 | El administrador puede cambiar el rol, desbloquear una cuenta bloqueada por RI-08 y fijar una contraseña nueva (que también la desbloquea). Nadie puede desactivarse ni quitarse el rol de administrador a sí mismo (409 `PROPIA_CUENTA`). |
| RAD-06 | El establecimiento del personal se guarda en el módulo Citas por DNI (`personal_establecimiento`, P3). Sin establecimiento, la admisión responde 403 `SIN_ESTABLECIMIENTO`. |
| RAD-07 | Un horario (programación) tiene establecimiento, especialidad, médico (máx. 80), consultorio (máx. 40), días (1 = lunes … 7 = domingo), hora de inicio y de fin (`HH:MM`, hora de Lima) y duración de cada cita (10 a 60 minutos). Debe caber al menos una cita. |
| RAD-08 | Al editar, el establecimiento y la especialidad no cambian (para eso se crea otro horario). |
| RAD-09 | Guardar un horario rehace sus cupos futuros en una sola transacción: crea o reactiva los del horario nuevo hasta 30 días adelante (RN-06), **anula** los cupos libres que ya no corresponden y actualiza médico y consultorio en todos sus cupos futuros. **Las citas reservadas nunca se tocan.** Un cupo anulado no se ofrece ni se reserva; si una cita de un horario desactivado se cancela, su cupo queda anulado. Se borra la caché de cupos (ADR-004) de ese servicio. |
| RAD-10 | Un horario nuevo en un establecimiento que no atendía esa especialidad la habilita (RN-08). |

## 4. Contrato (OpenAPI: etiqueta *Administración*)

Todas exigen `Authorization: Bearer` con rol `ADMINISTRADOR` (401 sin token, 403 `ROL_NO_AUTORIZADO` con otro rol).

| Método | Ruta | Cuerpo / parámetros | Respuesta | Errores |
| :--- | :--- | :--- | :--- | :--- |
| GET | `/identidad/admin/resumen` | — | `{ porRol, bloqueadas, desactivadas }` | — |
| GET | `/identidad/admin/usuarios` | `buscar`, `rol` | `{ total, usuarios: UsuarioAdmin[] }` | 400 `ROL_INVALIDO` |
| POST | `/identidad/admin/usuarios` | `dni, nombres, apellidoPaterno, apellidoMaterno?, celular, correo?, rol, contrasena` | 201 · `UsuarioAdmin` | 400 `DATOS_INVALIDOS`, `ROL_INVALIDO` · 409 `CUENTA_EXISTENTE` |
| PATCH | `/identidad/admin/usuarios/{id}` | `rol?`, `activo?` | `UsuarioAdmin` | 404 `USUARIO_NO_EXISTE` · 409 `PROPIA_CUENTA` |
| POST | `/identidad/admin/usuarios/{id}/desbloquear` | — | `UsuarioAdmin` | 404 |
| POST | `/identidad/admin/usuarios/{id}/contrasena` | `contrasena` | `UsuarioAdmin` | 400 · 404 |
| GET | `/citas/admin/resumen` | — | `{ hoy, proximos7Dias, horariosActivos, medicos, ocupacion[] }` | — |
| GET | `/citas/admin/catalogo` | — | `{ especialidades, establecimientos }` | — |
| GET | `/citas/admin/personal` | — | `[{ dni, establecimientoId }]` | — |
| PUT | `/citas/admin/personal/{dni}` | `establecimientoId` o `null` | `{ dni, establecimientoId }` | 400 · 404 `ESTABLECIMIENTO_NO_EXISTE` |
| GET | `/citas/admin/programaciones` | `establecimientoId?` | `Programacion[]` | — |
| POST | `/citas/admin/programaciones` | `establecimientoId, especialidadId, medico, consultorio, dias, horaInicio, horaFin, duracionMin` | 201 · `Programacion` | 400 · 404 `ESTABLECIMIENTO_NO_EXISTE`, `ESPECIALIDAD_NO_EXISTE` |
| PATCH | `/citas/admin/programaciones/{id}` | `medico?, consultorio?, dias?, horaInicio?, horaFin?, duracionMin?, activa?` | `Programacion` | 400 · 404 `PROGRAMACION_NO_EXISTE` |

```json
{
  "id": "hah-car-c72114",
  "establecimiento": { "id": "hah", "nombre": "H. Apoyo Huanta" },
  "especialidad": { "id": "car", "nombre": "Cardiología" },
  "medico": "Dr. Mario Huamán", "consultorio": "Consultorio 6",
  "dias": [2, 4], "diasTexto": "Martes, Jueves",
  "horaInicio": "14:00", "horaFin": "17:00", "duracionMin": 30, "cuposPorDia": 6,
  "activa": true, "cuposLibres": 54, "citasReservadas": 0
}
```

## 5. Criterios de aceptación

| ID | Dado / Cuando / Entonces | Prueba |
| :--- | :--- | :--- |
| CA-010-1 | Un paciente o el personal recibe 403 en las rutas de administración; el administrador ve la tarjeta *Administración* en el portal. | `pruebas/api/administracion.test.ts` |
| CA-010-2 | El resumen cuenta cuentas por rol, citas de hoy, reservadas de 7 días, horarios activos y ocupación de los 4 establecimientos (RAD-01). | ídem |
| CA-010-3 | El administrador crea una cuenta del personal que ya puede ingresar; DNI repetido, contraseña débil o rol inválido se rechazan; el apellido materno es opcional (RAD-03). | ídem |
| CA-010-4 | "naupari" encuentra a "Ñaupari"; el filtro por rol solo devuelve ese rol (RAD-02). | ídem |
| CA-010-5 | Una cuenta desactivada recibe `CUENTA_DESACTIVADA` con la contraseña correcta y `CREDENCIALES_INVALIDAS` con otra; reactivada, vuelve a entrar (RAD-04). | ídem |
| CA-010-6 | El cambio de rol se refleja en el siguiente ingreso; el administrador no puede desactivarse ni quitarse el rol (RAD-05). | ídem |
| CA-010-7 | Una cuenta bloqueada por 5 intentos se desbloquea; la contraseña restablecida reemplaza a la anterior (RAD-05). | ídem |
| CA-010-8 | Al asignar Huanta a una persona del personal, su admisión muestra Huanta; al quitarlo, la admisión responde 403 (RAD-06). | ídem |
| CA-010-9 | Un horario nuevo (martes y jueves, 14:00 a 17:00, 30 min) genera 54 cupos en 30 días y habilita Cardiología en Huanta (RAD-07, RAD-10). | ídem |
| CA-010-10 | Horas invertidas, días vacíos o fuera de 1..7, duración fuera de 10..60 o médico vacío dan 400 (RAD-07). | ídem + `unitarias/programacion.test.ts` |
| CA-010-11 | Cambiar Pediatría del H. Regional a 09:00–12:00 cada 30 min anula los cupos libres sobrantes, ofrece los nuevos y conserva la cita reservada de las 08:00 con el médico actualizado (RAD-09). | ídem |
| CA-010-12 | Desactivar un horario deja 0 cupos libres y sus citas reservadas; reactivarlo los devuelve. En PostgreSQL, el cupo de una cita cancelada de un horario inactivo queda `ANULADO` y la semilla periódica no lo revive (RAD-09). | ídem + `integracion/postgres.test.ts` |

## 6. Plan técnico

| Capa | Identidad | Citas |
| :--- | :--- | :--- |
| Dominio | `Usuario`: `activo`, `crearPorAdministrador`, `cambiarRol`, `cambiarActivo`, `desbloquear` | `Programacion` (valida RAD-07, genera cupos), `EstadoCupo` + `ANULADO` |
| Aplicación | `AdministrarUsuariosUseCase` | `AdministracionCitasUseCase` |
| Puertos | `RepositorioUsuarios.listar/contar` | `RepositorioProgramaciones`, `RepositorioResumenAdmin`, `RepositorioPersonal.asignar/asignaciones`, `RepositorioCatalogo.establecimientos` |
| Infraestructura | memoria y PostgreSQL | memoria y PostgreSQL; `ProgramacionesConInvalidacionRepository` borra la caché (Decorator, ADR-004) |
| Datos | migración `005_administracion.sql`: `usuarios.activo` | tabla `programaciones`, `cupos.programacion_id`, estado `ANULADO` |
| Web | `/administracion` (pestañas Resumen, Usuarios, Médicos y horarios; paneles laterales que en el celular suben desde abajo), `administradorGuard` | |

**Despliegue:** la API aplica la migración 005 al arrancar (`migrador.ts`) y la semilla crea las programaciones iniciales a partir de los horarios que antes estaban fijos (lunes a sábado, 08:00 a 13:00, citas de 20 minutos). Sus ids (`hra-ped`, …) coinciden con el prefijo de los cupos ya sembrados, así que los cupos existentes quedan enlazados sin duplicarse. La semilla nunca sobrescribe un horario que el administrador cambió.
