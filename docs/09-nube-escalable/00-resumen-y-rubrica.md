# 09 · Nube escalable y rúbrica del curso de teoría

> Sprint 6 del equipo · [Spec 011](../05-desarrollo-sdd/specs/011-nube-escalable/spec.md) · [ADR-010](../01-analisis-de-sistema/07-decisiones-arquitectonicas.md)

## Dónde está la evidencia de cada criterio

| N° | Criterio | Evidencia principal |
| :-: | :--- | :--- |
| 1 | Identificación del problema y requerimientos | `docs/01-analisis-de-sistema/` (necesidad, actores, historias, RF, atributos de calidad, restricciones) |
| 2 | Análisis y diseño del sistema | `docs/03-diseño-de-software/`, ADR en `docs/01-analisis-de-sistema/07-*` |
| 3 | Arquitectura de alto y bajo nivel | `docs/02-arquitectura-software/`, modelo C4 niveles 1 a 4 en `docs/04-modelo-c4/` |
| 4 | Desarrollo basado en SDD | Constitución y specs 001 a 011 en `docs/05-desarrollo-sdd/` |
| 5 | Pruebas unitarias e integración | API: Jest (unitarias, HTTP, calidad, integración con PostgreSQL y Redis, cobertura). Web: Vitest (`npm test`) |
| 6 | Pruebas End to End | Playwright en `tecnologia/web/e2e/` (paciente, admisión, administrador, celular, accesibilidad), en el CI |
| 7 | Interfaz y experiencia de usuario | Web responsiva, axe-core sin errores críticos, E2E en iPhone |
| 8 | Escalabilidad del frontend y backend | Web estática en CDN; API sin estado (JWT, caché en Redis) con 2 instancias y balanceador probados (EQ-02) |
| 9 | Escalabilidad de la base de datos | Índices parciales, `EXPLAIN ANALYZE` con 1.7 M de cupos, pool configurable, réplica de lectura (ADR-007) |
| 10 | Dominio o subdominio, DNS y CDN | Cloudflare delante de Vercel y Render ([guía](03-dominio-cloudflare.md)) |
| 11 | Implementación de caché | Redis (cupos) + caché HTTP del catálogo + CDN para estáticos ([spec 011](../05-desarrollo-sdd/specs/011-nube-escalable/plan.md)) |
| 12 | CI/CD | GitHub Actions: pruebas → web → integración y E2E → **desplegar** → humo y k6 ([guía](02-cd-y-configuracion.md)) |
| 13 | Pruebas de carga k6 | EQ-01 y EQ-02 en local (2,000 VU) y EQ-07 contra la nube ([resultados](01-pruebas-de-carga-nube.md)) |
| 14 | Código fuente y base de datos en GitHub | Este repositorio; esquema en `tecnologia/api/src/db/migraciones/` y semilla en `db/semilla.ts` |
| 15 | Informe final | `docs/10-informe-final/` (en preparación) |
| 16 | Presentación y dominio del tema | Presentación final (en preparación) |
