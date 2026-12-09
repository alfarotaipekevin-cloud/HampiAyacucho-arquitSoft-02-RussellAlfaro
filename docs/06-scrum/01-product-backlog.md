# 01. Product Backlog - Hampi Ayacucho (módulo de citas)

> **Product Owner:** Russell Kevin Alfaro Taipe · **Versión:** 1.0 · Sprint 0
> **Priorización:** MoSCoW (M = debe, S = debería, C = podría, W = no por ahora) · **Estimación:** puntos de historia (Fibonacci).

Las historias HU01–HU08 vienen de `docs/01-analisis-de-sistema/02-historias-del-usuario.md`. Las nuevas (HU09–HU15) nacen de la decisión de entrar por un login y un portal. Las HT son historias técnicas.

---

## 1. Historias nuevas

| ID | Historia de usuario |
| :--- | :--- |
| **HU09** | Como **paciente**, quiero crear una cuenta validando mi DNI, para acceder al portal de Hampi de forma segura. |
| **HU10** | Como **usuario**, quiero iniciar sesión con mi número de documento y contraseña, para usar los servicios que me corresponden. |
| **HU11** | Como **usuario**, quiero recuperar mi contraseña con un código enviado a mi celular, para no perder el acceso a mi cuenta. |
| **HU12** | Como **usuario**, quiero ver un portal con los servicios disponibles para mi rol, para elegir a dónde ir. |
| **HU13** | Como **paciente**, quiero ver mis citas reservadas y su ficha QR, para recordarlas y presentarlas el día de la atención. |
| **HU14** | Como **personal de admisión** de un piso, quiero elegir mi servicio, ver las citas de hoy y leer la ficha QR del paciente, para registrar su llegada y su atención. |
| **HU15** | Como **paciente**, quiero cambiar la fecha u hora de mi cita sin perder mi código QR, para no tener que cancelar y volver a reservar. |
| **HT01** | Como **equipo**, necesitamos un simulador de la PIDE/RENIEC, para probar la validación de identidad sin acceso al servicio real. |
| **HT02** | Como **equipo**, necesitamos un simulador del proveedor de SMS, para probar las notificaciones sin enviar mensajes reales. |
| **HT03** | Como **equipo**, necesitamos levantar todo el sistema con Docker Compose y validar cada PR con CI, para trabajar y demostrar sin configuraciones manuales. |
| **HT04** | Como **equipo**, necesitamos desplegar el sistema en la nube con HTTPS, para presentarlo desde una URL pública. |
| **HT05** | Como **paciente**, quiero que la consulta de cupos responda rápido aunque miles de personas consulten a la vez (caché Redis, ADR-004). |
| **HT06** | Como **equipo**, necesitamos la API documentada con OpenAPI/Swagger, para que la web y otros sistemas la usen sin leer el código. |
| **HT07** | Como **equipo**, necesitamos demostrar con pruebas que la arquitectura cumple los atributos de calidad (EQ-01 a EQ-06). |
| **HT08** | Como **equipo**, necesitamos que la nube tenga caché distribuida, réplica de lectura y CDN, para que el sistema escale fuera del laboratorio (spec 011). |
| **HT09** | Como **equipo**, necesitamos que solo llegue a producción código que pasó todas las pruebas (CD), para no romper la demo en vivo (spec 011). |

---

## 2. Backlog priorizado

| Orden | ID | Título | Spec | RF | MoSCoW | Puntos | Sprint |
| :---: | :--- | :--- | :--- | :--- | :---: | :---: | :---: |
| 1 | HT01 | Simulador PIDE/RENIEC | [001](../05-desarrollo-sdd/specs/001-apis-simuladas/spec.md) | RF02 | M | 3 | 1 |
| 2 | HT02 | Simulador SMS | [001](../05-desarrollo-sdd/specs/001-apis-simuladas/spec.md) | RF03 | M | 2 | 1 |
| 3 | HT03 | Docker Compose + CI | [Roadmap](00-roadmap-y-despliegue.md) | — | M | 5 | 1 |
| 4 | HU09 | Crear cuenta con DNI | [002](../05-desarrollo-sdd/specs/002-identidad-acceso/spec.md) | RF02 | M | 5 | 2 |
| 5 | HU10 | Iniciar sesión y roles (JWT) | [002](../05-desarrollo-sdd/specs/002-identidad-acceso/spec.md) | RF09 (parcial) | M | 5 | 2 |
| 6 | HU01 | Consultar disponibilidad de citas | [004](../05-desarrollo-sdd/specs/004-consulta-disponibilidad/spec.md) | RF01 | M | 5 | 2 |
| 7 | HU02 | Reservar cita y recibir ficha QR | [005](../05-desarrollo-sdd/specs/005-reserva-cita/spec.md) | RF02, RF03 | M | 8 | 2 |
| 8 | HU12 | Portal de inicio por módulos | [003](../05-desarrollo-sdd/specs/003-portal-paciente/spec.md) | — | M | 3 | 2–3 |
| 9 | HU13 | Mis citas y descarga de ficha | [005](../05-desarrollo-sdd/specs/005-reserva-cita/spec.md) | RF03 | S | 3 | 3 |
| 10 | HU11 | Recuperar contraseña por SMS | [002](../05-desarrollo-sdd/specs/002-identidad-acceso/spec.md) | — | S | 3 | 3 |
| 11 | HT04 | Despliegue en la nube | [Roadmap](00-roadmap-y-despliegue.md) | — | S | 3 | 2–3 |
| 12 | HU02-b | Cancelar cita (RN-03, RN-15) | [005](../05-desarrollo-sdd/specs/005-reserva-cita/spec.md) | — | C | 2 | 3 |
| 13 | HT05 | Caché Redis de disponibilidad | [006](../05-desarrollo-sdd/specs/006-cache-y-validacion/spec.md) | RF01 | M | 5 | 4 |
| 14 | HT06 | Documentación OpenAPI/Swagger | [006](../05-desarrollo-sdd/specs/006-cache-y-validacion/spec.md) | — | M | 3 | 4 |
| 15 | HT07 | Pruebas Jest con cobertura y validación EQ-01…EQ-06 (k6, axe) | [006](../05-desarrollo-sdd/specs/006-cache-y-validacion/spec.md) | — | M | 8 | 4 |
| 16 | HU14 | Admisión con QR por servicio (recepción) | [007](../05-desarrollo-sdd/specs/007-admision-qr/spec.md) | RF03 | S | 5 | 4 |
| 17 | HU14-b | Pantalla de sala de espera para el televisor | [007](../05-desarrollo-sdd/specs/007-admision-qr/spec.md) | — | C | 3 | 4 |
| 18 | HU15 | Reprogramar cita conservando el QR | [008](../05-desarrollo-sdd/specs/008-reprogramar-cita/spec.md) | RF02 | S | 5 | 4 |
| 19 | HU14-c | Admisión: consultar los próximos 7 días (RA-06) | [007](../05-desarrollo-sdd/specs/007-admision-qr/spec.md) | — | C | 2 | 4 |
| 20 | HU16 | Informes de citas de mi servicio (personal de salud) | [009](../05-desarrollo-sdd/specs/009-informes-personal/spec.md) | RF08 (parcial) | S | 3 | 5 |
| 21 | HU17 | Rol administrador: usuarios, personal, médicos y horarios | [010](../05-desarrollo-sdd/specs/010-rol-administrador/spec.md) | RF09 (parcial) | S | 8 | 5 |
| — | HU16-b | Informes del establecimiento para un rol superior (jefatura) | — | RF08 | C | — | Futuro |
| — | HU03–HU08 | HCE, referencias, dashboard, reportes, auditoría | — | RF04–RF09 | W | — | Futuro |

**Total comprometido (M + S):** 45 puntos en 3 sprints de desarrollo, más 21 puntos del Sprint 4 (Sprint 2 del curso: implementación y validación de la arquitectura).

---

## 3. Mapa de trazabilidad

| HU | RF | Spec | Criterios de aceptación |
| :--- | :--- | :--- | :--- |
| HU01 | RF01 | 004 | CA-004-1 … CA-004-7 |
| HU02 | RF02, RF03 | 005 | CA-005-1 … CA-005-11 |
| HU09 | RF02 | 002 | CA-002-1 … CA-002-5 |
| HU10 | RF09 (parcial) | 002 | CA-002-6 … CA-002-9, CA-002-12, CA-002-13 |
| HU11 | — | 002 | CA-002-10, CA-002-11 |
| HU12 | — | 003 | CA-003-1 … CA-003-5 |
| HU13 | RF03 | 005 | CA-005-9, CA-005-10 |
| HU14 | RF03 | 007 | CA-007-1 … CA-007-10 |
| HU15 | RF02 | 008 | CA-008-1 … CA-008-10 |
| HU16 | RF08 (parcial) | 009 | CA-009-1 … CA-009-7 |
| HU17 | RF09 (parcial) | 010 | CA-010-1 … CA-010-12 |
| HT01, HT02 | RF02, RF03 | 001 | CA-001-1 … CA-001-8 |
