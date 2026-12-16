# Spec 013 · Rol médico: agenda del día y registro de la atención

| Campo | Valor |
| :--- | :--- |
| **Cubre** | HU nueva *"Como médico quiero ver mis pacientes del día y registrar su atención"* · RF09 (parcial) · RA-05 |
| **Módulo** | `citas` (API) y web Angular (`/medico`; ficha de la cita del paciente) |
| **Rol** | `MEDICO` (nuevo) |
| **Estado** | Implementada |
| **Versión** | 1.0 |
| **Fecha** | 10/12/2026 |

---

## 1. Contexto

Una observación al proyecto fue que el sistema "solo saca citas": el médico no tenía módulo, así que no revisaba ni registraba nada de la consulta. El 10/12/2026 Kevin aprobó un rol `MEDICO` con *Mi agenda del día* y una **atención básica con historial**: signos vitales, motivo, diagnóstico CIE-10 e indicaciones; el médico ve las atenciones anteriores del paciente y el paciente ve sus indicaciones en la ficha de su cita.

## 2. Alcance

**Incluye:** tarjeta *Mi agenda* en el portal; agenda por día (7 días atrás a 30 adelante) con su turno, ausencia y bloqueos; resumen (citas, en sala de espera, atendidos, no llegaron); pacientes por hora; *Atender* / *Ver atención*; *No se presentó*; mini calendario *Mi rol del mes*; ficha del paciente con lo indicado por el médico.

**No incluye:** receta electrónica, órdenes de laboratorio o imágenes, interconsultas, firma digital, historia clínica completa (antecedentes, alergias). Los datos son ficticios (constitución, P6).

## 3. Reglas

| ID | Regla |
| :--- | :--- |
| RM-01 | La cuenta `MEDICO` se vincula a un médico (spec 012) por su DNI; lo hace el administrador. Sin vínculo responde 403 `SIN_MEDICO`. |
| RM-02 | El médico solo ve y atiende las citas de sus propios cupos; una cita de otro médico responde 404. |
| RM-03 | La agenda va de 7 días atrás a 30 días adelante (400 `FECHA_FUERA_DE_RANGO`). |
| RM-04 | *No se presentó* solo para una cita reservada, sin llegada y con la tolerancia de 20 minutos vencida (409 `AUN_EN_TOLERANCIA`, `LLEGADA_YA_REGISTRADA`). |
| RM-05 | El médico ve su rol del mes (solo lectura). |
| RM-06 | La atención se registra el día de la cita y cuando el paciente ya llegó (RA-05: 409 `SIN_LLEGADA`; `CITA_FUTURA` si falta más de una hora). Tiene motivo (máx. 300), 1 a 3 diagnósticos del catálogo CIE-10, indicaciones (máx. 1000) y próximo control opcional (1 a 180 días). La atención y el estado `ATENDIDA` se guardan juntos. |
| RM-07 | Signos vitales opcionales con rangos: presión sistólica 60–260 y diastólica 30–160 (las dos juntas, sistólica mayor), frecuencia cardiaca 30–220, temperatura 33–43 °C, saturación 50–100 %, peso 1–300 kg, talla 30–230 cm. Se calcula el IMC. |
| RM-08 | La atención se corrige solo el mismo día de la cita (409 `ATENCION_CERRADA`). |
| RM-09 | La ficha de atención muestra hasta 10 atenciones anteriores del paciente (de cualquier médico de la red). |
| RM-10 | El paciente ve en la ficha de su cita atendida el diagnóstico, las indicaciones, el próximo control y sus signos. |

## 4. Contrato (OpenAPI: etiqueta *Médico*)

| Método | Ruta | Respuesta | Errores |
| :--- | :--- | :--- | :--- |
| GET | `/citas/medico/agenda?fecha=AAAA-MM-DD` | `{ medico, fecha, hoy, turno, ausencia, bloqueos, resumen, citas[] }` | 400 · 403 `SIN_MEDICO` |
| GET | `/citas/medico/rol?mes=AAAA-MM` | `{ mes, horas, dias[{ dia, turno, ausencia }] }` | 403 |
| GET | `/citas/medico/citas/{id}/atencion` | `{ cita, atencion, historial[], cie10[] }` | 404 |
| PUT | `/citas/medico/citas/{id}/atencion` | `{ cita, atencion }` | 400 · 404 · 409 `SIN_LLEGADA`, `CITA_FUTURA`, `ATENCION_CERRADA` |
| POST | `/citas/medico/citas/{id}/no-asistio` | `CitaAgendaMedico` | 404 · 409 |

Estado de cada cita en la agenda: `POR_LLEGAR`, `EN_ESPERA` (llegó), `ATENDIDA`, `NO_ASISTIO` (marcada por el médico), `NO_LLEGO` (venció la tolerancia).

## 5. Criterios de aceptación

| ID | Dado / Cuando / Entonces | Prueba |
| :--- | :--- | :--- |
| CA-013-1 | El médico ve la tarjeta *Mi agenda* y solo él entra a sus rutas. | `pruebas/api/medico.test.ts`, `calidad/eq04-seguridad.test.ts` |
| CA-013-2 | La agenda de hoy muestra el turno, el resumen y los pacientes por hora (RM-03). | ídem |
| CA-013-3 | No se registra la atención si el paciente no llegó (RA-05, RM-06). | ídem |
| CA-013-4 | Con la llegada registrada, el médico registra la atención y la cita queda `ATENDIDA` (RM-06, RM-07). | ídem + `unitarias/turnos.test.ts` |
| CA-013-5 | El paciente ve el diagnóstico y las indicaciones en su ficha (RM-10). | ídem |
| CA-013-6 | La atención se corrige el mismo día, pero no al día siguiente (RM-08). | ídem |
| CA-013-7 | *No se presentó* solo después de la tolerancia (RM-04). | ídem |
| CA-013-8 | Una cita de otro médico responde 404 (RM-02). | ídem |
| CA-013-9 | El historial muestra las atenciones previas del paciente (RM-09). | ídem + `integracion/postgres.test.ts` |
| CA-013-10 | Una cuenta `MEDICO` sin vincular recibe 403; el administrador la vincula por DNI (RM-01). | ídem |
| CA-013-11 | La médica demo ve su agenda, su rol del mes y lo que registró; la pantalla no tiene errores críticos de accesibilidad. | `web/e2e/medico.spec.ts`, `web/e2e/accesibilidad.spec.ts` |

## 6. Plan técnico

| Capa | Elementos |
| :--- | :--- |
| Dominio | `Atencion` (valida RM-06/07, IMC), catálogo `CIE10` (27 diagnósticos frecuentes en el primer nivel), `Cita.esDelMedico`, `Cita.marcarNoAsistio` |
| Aplicación | `AgendaMedicoUseCase`; `ConsultarMisCitasUseCase` añade la atención a la ficha |
| Puertos | `RepositorioAtenciones` (`registrar`, `deCita`, `delPaciente`), `RepositorioCitas.delMedico` |
| Infraestructura | memoria y PostgreSQL (`registrar` guarda la atención y el estado de la cita en una transacción) |
| Datos | migración `006_turnos_medicos.sql`: rol `MEDICO` y tabla `atenciones` (signos y diagnósticos en `jsonb`) |
| Web | `AgendaMedicoPagina` (`/medico`, `medicoGuard`): tira de días, tarjeta del turno, pacientes, panel de atención (hoja inferior en el celular) con buscador CIE-10 y historial; sección *Lo que indicó tu médico* en la ficha |

**Demo:** médica **70000094** / `Hampi2026` (Dra. Rocío Quispe Huamán, Medicina general del H. Regional, CMP 045821). Con `CITAS_DEMO=true`, cada día con turno de consulta tiene 6 pacientes; los que ya pasaron quedan atendidos con su registro de atención.
