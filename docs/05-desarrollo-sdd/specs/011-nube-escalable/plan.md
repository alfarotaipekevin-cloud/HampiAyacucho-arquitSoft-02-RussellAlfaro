# Plan · Spec 011 (nube escalable)

## Diseño

```
Navegador ──HTTPS──> Cloudflare (DNS + CDN + WAF)  ──>  Vercel (web estática, CDN propia)
                          │
                          └──> api.<dominio> ──> Render: hampi-api ──> Render Key Value (Redis)   [caché de cupos]
                                                     │            └──> Neon primario (escrituras)
                                                     │            └──> Neon réplica (lecturas, opcional)
                                                     └──> hampi-mock-pide-reniec, hampi-mock-sms
GitHub Actions: pruebas → web → docker-compose (integración + E2E) → desplegar (Render hooks + Vercel CLI) → humo + k6
```

**Capas de caché:**

| Capa | Qué guarda | Duración | Dónde se configura |
| :--- | :--- | :--- | :--- |
| Navegador | Catálogo | 5 min (privado) | `citas.routes.ts` |
| CDN (Vercel y Cloudflare) | JS y CSS con huella, imágenes | 1 año / 7 días | `web/vercel.json` |
| Servidor (Redis) | Cupos y fechas disponibles | TTL de ADR-004, se invalida al reservar | `cache-cupos.ts`, `cache-redis.ts` |

## Tareas

| # | Tarea | Archivos | Estado |
| :---: | :--- | :--- | :---: |
| T1 | Render Key Value en el blueprint y `REDIS_URL` para la API | `render.yaml` | Hecho |
| T2 | `Cache-Control` por defecto `no-store` y caché privada del catálogo | `app.ts`, `citas.routes.ts` | Hecho |
| T3 | Versión en `/salud` | `app.ts` | Hecho |
| T4 | Pool de lectura opcional (`DATABASE_URL_LECTURA`) | `server.ts`, `infraestructura.ts`, `postgres.repositories.ts` | Hecho |
| T5 | Pruebas CA-011-1 a CA-011-5 | `nube.test.ts`, `replica-lectura.test.ts` | Hecho |
| T6 | Job `desplegar` del CD con prueba de humo y k6 | `ci.yml` | Hecho |
| T7 | Caché de archivos estáticos y despliegue de Vercel desde el CD | `web/vercel.json` | Hecho |
| T8 | k6 EQ-07 contra la nube y resultados | `pruebas-calidad/k6/eq07-nube.js` | Hecho |
| T9 | Vitest en la web y pruebas unitarias del núcleo | `angular.json`, `tsconfig.spec.json`, `*.spec.ts` | Hecho |
| T10 | E2E del administrador y en celular | `e2e/administracion-y-movil.spec.ts` | Hecho |
| T11 | Configurar secretos, Key Value y réplica en las cuentas de la nube | Manual (Kevin), ver `docs/09-nube-escalable/02-*` | Pendiente |
| T12 | Dominio propio en Cloudflare (DNS, proxy, SSL estricto) | Manual + `configuracion.js` | Pendiente del dominio |
| T13 | Repetir k6 en la nube con Redis y comparar | `resultados/` | Después de T11 |
