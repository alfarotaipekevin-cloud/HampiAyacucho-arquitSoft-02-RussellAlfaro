# 03 · Dominio propio con Cloudflare (DNS y CDN)

> **Dominio: `hampiayacucho.app`** (Name.com, GitHub Student Developer Pack, gratis el primer año; 15/12/2026).
> DNS en Cloudflare (plan Free, nameservers `molly` y `pranab.ns.cloudflare.com`).
> Web: https://www.hampiayacucho.app (la raíz redirige con 308 a `www`) · API: https://api.hampiayacucho.app/salud

## Diseño

| Nombre | Tipo | Destino | Proxy de Cloudflare |
| :--- | :--- | :--- | :--- |
| `@` (raíz) | A | `76.76.21.21` (Vercel) | Activado (naranja) |
| `www` | CNAME | `cname.vercel-dns.com` | Activado (naranja) |
| `api` | CNAME | `hampi-api.onrender.com` | Activado (naranja) |

## Pasos

1. Cloudflare > **Add a site** > el dominio > plan **Free**. Cloudflare muestra dos *nameservers*.
2. En el registrador del dominio, reemplaza los *nameservers* por los de Cloudflare (tarda de minutos a horas).
3. Crea los registros de la tabla.
4. Vercel > Project > Settings > **Domains** > agrega el dominio y `www`. Render > `hampi-api` > Settings > **Custom Domains** > agrega `api.<dominio>`.
5. Cloudflare > SSL/TLS > modo **Full (strict)**. Caching > *Browser Cache TTL* = **Respect Existing Headers**
   (la API manda `no-store` y la web sus propias cabeceras: spec 011, RNU-02 a RNU-04).
6. En el código: `tecnologia/web/public/configuracion.js` apunta a `https://api.<dominio>`; en Render, `CORS_ORIGEN`
   agrega `https://<dominio>` y `https://www.<dominio>`; en GitHub, las variables `URL_API` y `URL_WEB`.

## Verificación (CA-011-11)

```bash
curl -sI https://<dominio> | grep -i -E "cf-ray|cf-cache-status|server"
curl -s  https://api.<dominio>/salud
dig +short NS <dominio>      # deben aparecer los nameservers de Cloudflare
```
