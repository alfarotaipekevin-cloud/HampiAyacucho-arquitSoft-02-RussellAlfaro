# Sprint 6 · Nube escalable (curso de teoría)

> **Objetivo del sprint:** llevar a producción lo que el Sprint 2 del curso probó en Docker local (caché Redis, escalabilidad, carga) y cubrir los 16 criterios de la rúbrica de teoría.
> **Fecha de inicio:** 2026-12-09 · **Historias:** HT08, HT09 · **Spec:** [011](../../05-desarrollo-sdd/specs/011-nube-escalable/spec.md) · **ADR:** 010

## Historias

| ID | Historia |
| :--- | :--- |
| **HT08** | Como **equipo**, necesitamos que la nube tenga caché distribuida, réplica de lectura y CDN, para que el sistema escale fuera del laboratorio. |
| **HT09** | Como **equipo**, necesitamos que solo llegue a producción código que pasó todas las pruebas (CD), para no romper la demo en vivo. |

## Sprint backlog

| # | Historia | Tarea (spec 011) | Entregable | Estado |
| :---: | :--- | :--- | :--- | :---: |
| 1 | HT08 | T1 · Redis en la nube | `render.yaml` (Key Value `hampi-cache`) | Hecho |
| 2 | HT08 | T2 · Caché HTTP por capas | `app.ts`, `citas.routes.ts`, `vercel.json` | Hecho |
| 3 | HT08 | T4 · Réplica de lectura y pool | `server.ts`, `postgres.repositories.ts` | Hecho |
| 4 | HT09 | T3, T6, T7 · CD con prueba de humo | `ci.yml` (job `desplegar`) | Hecho |
| 5 | HT08 | T8 · k6 contra la nube (EQ-07) | `pruebas-calidad/k6/eq07-nube.js` | Hecho |
| 6 | HT09 | T9, T10 · Pruebas unitarias de la web y E2E nuevos | `web/src/**/*.spec.ts`, `web/e2e/` | Hecho |
| 7 | HT09 | T11 · Secretos y servicios en las cuentas de la nube | Manual, [guía](../../09-nube-escalable/02-cd-y-configuracion.md) | Pendiente |
| 8 | HT08 | T12 · Dominio en Cloudflare | Manual, [guía](../../09-nube-escalable/03-dominio-cloudflare.md) | Pendiente del dominio |
| 9 | HT08 | T13 · k6 en la nube con Redis | `resultados/` | Después de T11 |
| 10 | — | Informe final y presentación | `docs/10-informe-final/` | Pendiente |
