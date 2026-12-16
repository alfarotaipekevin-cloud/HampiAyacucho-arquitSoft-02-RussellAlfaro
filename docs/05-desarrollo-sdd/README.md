# Desarrollo guiado por especificaciones (SDD)

Las reglas del proceso están en la [constitución](00-constitucion.md). Cada funcionalidad tiene su carpeta en `specs/`, numerada en el orden en que se implementa.

| Spec | Funcionalidad | HU | Sprint | Estado |
| :--- | :--- | :--- | :---: | :--- |
| [001](specs/001-apis-simuladas/spec.md) | APIs simuladas (PIDE/RENIEC y SMS) | HT01, HT02 | 1 | Implementada |
| [002](specs/002-identidad-acceso/spec.md) | Identidad y acceso al portal | HU09, HU10, HU11 | 2–3 | Implementada |
| [003](specs/003-portal-paciente/spec.md) | Portal de inicio por módulos | HU12 | 2–3 | Implementada |
| [004](specs/004-consulta-disponibilidad/spec.md) | Consulta de disponibilidad | HU01 | 2–3 | Implementada |
| [005](specs/005-reserva-cita/spec.md) | Reserva de cita y ficha QR | HU02, HU13 | 2–3 | Implementada |
| [006](specs/006-cache-y-validacion/spec.md) | Caché de disponibilidad (ADR-004), OpenAPI y validación de calidad | HT05, HT06, HT07 | 4 (Sprint 2 del curso) | Implementada |
| [007](specs/007-admision-qr/spec.md) | Admisión con QR: la recepción elige su servicio, lee la ficha y registra la llegada; pantalla de sala de espera para el televisor | HU14 | 4 (Sprint 2 del curso) | Implementada |
| [008](specs/008-reprogramar-cita/spec.md) | Reprogramar cita a otro horario del mismo servicio, conservando el QR | HU15 | 4 (Sprint 2 del curso) | Implementada |
| [009](specs/009-informes-personal/spec.md) | Informes de citas del servicio para el personal de salud (cifras, CSV, impresión) | HU16 | 5 | Implementada |
| [010](specs/010-rol-administrador/spec.md) | Rol administrador: resumen, usuarios, personal por establecimiento, médicos y horarios | HU17 | 5 | Implementada |
| [011](specs/011-nube-escalable/spec.md) | Nube escalable: Redis en la nube, caché HTTP, réplica de lectura, CD, k6 en producción y Cloudflare | HT08, HT09 | 6 (curso de teoría) | Implementada |
| [012](specs/012-turnos-medicos/spec.md) | Turnos de médicos: rol mensual, ausencias, bloqueos y cupos de ventanilla | HU17 | 6 | Implementada |
| [013](specs/013-rol-medico/spec.md) | Rol médico: agenda del día y registro de la atención con historial | HU nueva | 6 | Implementada |
