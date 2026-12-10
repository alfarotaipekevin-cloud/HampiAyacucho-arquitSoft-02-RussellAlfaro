# 02 · CD y configuración de la nube (lo que se hace una sola vez)

Desde la spec 011, **producción solo se actualiza desde el pipeline**: si una prueba falla, no se despliega.

```
push a main ─> pruebas (Jest + cobertura) ─┐
             ─> web (Vitest + build) ──────┼─> docker-compose (integración + E2E) ─> desplegar ─> humo + k6
```

## 1. Render

1. **Redis:** en Render > **Blueprints** > *hampi* > **Manual sync** (crea `hampi-cache`, un Key Value gratuito, y
   pone `REDIS_URL` en `hampi-api`). Si los servicios no se crearon con el blueprint: **New > Key Value**, plan *Free*,
   misma región que la API; copia la *Internal Key Value URL* y pégala en `hampi-api` > Environment > `REDIS_URL`.
2. **Auto-deploy apagado:** en cada servicio, Settings > *Auto-Deploy* = **Off** (el blueprint ya lo pide).
3. **Deploy hooks:** en `hampi-api` > Settings > *Deploy Hook*, copia la URL. Haz lo mismo con los dos simuladores (opcional).
4. **Neon:** en `DATABASE_URL` usa la cadena **pooled** (el host termina en `-pooler`), y `PG_POOL_MAX=10`.
   Para la réplica de lectura: Neon > *Branches* > `main` > **Add read replica**, y pega su cadena en `DATABASE_URL_LECTURA`.

## 2. Vercel

1. Account Settings > **Tokens** > crea un token.
2. Project > Settings > General: copia el **Project ID**; en Team/Account Settings copia el **Team/Org ID**.
3. `vercel.json` ya apaga el despliegue automático de `main` (las ramas siguen teniendo vista previa).

## 3. GitHub (repositorio original)

Settings > Secrets and variables > **Actions** > *New repository secret*:

| Secreto | Valor |
| :--- | :--- |
| `RENDER_DEPLOY_HOOK_API` | Deploy hook de `hampi-api` |
| `RENDER_DEPLOY_HOOK_PIDE` / `RENDER_DEPLOY_HOOK_SMS` | Deploy hooks de los simuladores (opcionales) |
| `VERCEL_TOKEN` | Token de Vercel |
| `VERCEL_ORG_ID` | Team/Org ID |
| `VERCEL_PROJECT_ID` | Project ID |

Variables opcionales (pestaña *Variables*): `URL_API` y `URL_WEB`, cuando exista el dominio propio.

## 4. Cómo se ve

En **Actions**, cada push a `main` muestra el job **Desplegar a producción (CD)** con el entorno `produccion` y su URL.
El job espera a que `/salud` devuelva la versión (`commit`) recién publicada, verifica la web, RENIEC simulado y la
caché, corre k6 en perfil humo y guarda el resultado como artefacto `k6-humo-produccion`.
