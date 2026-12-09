# Spec 011 · Nube escalable: caché, CD, réplica de lectura, CDN y carga en producción

| Campo | Valor |
| :--- | :--- |
| **Cubre** | HT08 (nube escalable) · HT09 (entrega continua) · ADR-004, ADR-007, ADR-009, ADR-010 · EQ-01, EQ-02, EQ-07 |
| **Módulo** | Transversal: `api` (infraestructura y HTTP), `web` (pruebas y caché), `render.yaml`, `.github/workflows/ci.yml` |
| **Estado** | Implementada (el dominio propio con Cloudflare espera la compra del dominio) |
| **Versión** | 1.0 |
| **Sprint objetivo** | Sprint 6 del equipo · curso de teoría (09/12/2026) |

---

## 1. Contexto

El curso de teoría evalúa el proyecto con una rúbrica de 16 criterios. La revisión del 09/12/2026 mostró que lo
probado en Docker local (Redis, dos instancias, k6 con 2,000 usuarios) **no estaba en la nube**:

- `/salud` en Render respondía `"cache": {"tipo": "memoria"}`: la caché distribuida de ADR-004 no existía en producción.
- Render y Vercel desplegaban solos con cada push, **aunque el CI fallara**: había CI, pero no CD.
- ADR-007 (réplica de lectura) estaba solo en papel.
- No había medición de carga contra la nube ni dominio propio con DNS y CDN.

## 2. Alcance

**Incluye:**
1. **Caché en la nube:** Redis (Render Key Value) para los cupos, más caché HTTP por capas (navegador, CDN, servidor).
2. **CD:** el despliegue a producción es un job del pipeline que solo corre si todo el CI pasó, seguido de una prueba de humo.
3. **Escalabilidad de la BD:** pool de conexiones configurable y réplica de lectura opcional para las lecturas masivas.
4. **k6 en la nube (EQ-07):** perfiles humo, carga y estrés con los flujos reales (navegar, iniciar sesión, reservar y cancelar).
5. **Pruebas de la web:** pruebas unitarias con Vitest y dos E2E nuevos (administrador y celular).
6. **Dominio y CDN (ADR-010):** Cloudflare como DNS y CDN delante de Vercel y Render.

**No incluye:** planes de pago (autoescalado de Render, más instancias); la arquitectura queda lista para ellos.

## 3. Reglas

| ID | Regla |
| :--- | :--- |
| RNU-01 | Si existe `REDIS_URL`, la API usa Redis; si Redis cae, lee de la base de datos y sigue respondiendo (EQ-02). |
| RNU-02 | Ninguna respuesta de `/api/v1` con datos de pacientes se guarda en navegadores, proxies ni CDN: `Cache-Control: no-store`. |
| RNU-03 | El catálogo (especialidades y establecimientos) se guarda 5 minutos solo en el navegador: `private, max-age=300`. |
| RNU-04 | Los archivos de la web con huella en el nombre (`main-XXXX.js`, `chunk-XXXX.js`, `styles-XXXX.css`) se guardan un año (`immutable`) en la CDN; `configuracion.js` nunca. |
| RNU-05 | `/salud` informa la versión desplegada (`RENDER_GIT_COMMIT`); el CD la compara con el commit para saber que el despliegue terminó. |
| RNU-06 | Con `DATABASE_URL_LECTURA`, la búsqueda de cupos y el catálogo leen de la réplica. Lo que decide una reserva (`buscarPorId`, reglas RN-02 y RN-10, la transacción) **siempre** usa el primario. |
| RNU-07 | Producción solo se actualiza desde `main` del repositorio original y solo si pasaron las pruebas unitarias, de integración, E2E y la compilación. |
| RNU-08 | La prueba de carga contra la nube deja la base como estaba: cada reserva se cancela enseguida. |

## 4. Criterios de aceptación

| ID | Criterio | Prueba |
| :--- | :--- | :--- |
| CA-011-1 | `/salud` informa `version` y responde `no-store`. | `api/src/pruebas/api/nube.test.ts` |
| CA-011-2 | El catálogo responde `private, max-age=300`. | Ídem |
| CA-011-3 | Mis citas, mi perfil y los errores responden `no-store`. | Ídem |
| CA-011-4 | Con réplica, cupos y catálogo leen de ella y no del primario. | `api/src/pruebas/unitarias/replica-lectura.test.ts` |
| CA-011-5 | `buscarPorId` (reserva) lee del primario. | Ídem |
| CA-011-6 | El job `desplegar` depende de `pruebas`, `web` y `docker-compose`, y termina con prueba de humo y k6. | `.github/workflows/ci.yml` |
| CA-011-7 | k6 con 100 usuarios contra la nube: 0 % de errores 5xx y p95 de cupos menor a 3 s. | `pruebas-calidad/k6/resultados/eq07-*` |
| CA-011-8 | En producción, `/salud` dice `"tipo": "redis"`. | Prueba de humo del CD |
| CA-011-9 | La sesión, las guardas de ruta, el interceptor y el formato de fechas tienen pruebas unitarias. | `web/src/app/nucleo/*.spec.ts` |
| CA-011-10 | El administrador crea una cuenta de personal y esa persona entra a Admisión; en un iPhone no hay desborde horizontal. | `web/e2e/administracion-y-movil.spec.ts` |
| CA-011-11 | La web y la API responden en el dominio propio con el proxy de Cloudflare activo (`cf-ray` en las cabeceras). | Pendiente del dominio |
