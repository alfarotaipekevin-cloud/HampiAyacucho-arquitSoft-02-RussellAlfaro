# 01 · Arquitectura desplegada

> Complementa el [C4 nivel 2](../04-modelo-c4/Nivel2-DiagramadeContenedores.md) y la decisión **ADR-009** (Vercel + Render + Neon). El procedimiento detallado está en la [guía de despliegue](../06-scrum/03-guia-de-despliegue.md).

## 1. Qué se implementó de la arquitectura

| Decisión | Cómo quedó en producción |
| :--- | :--- |
| ADR-001 · Monolito modular | **Un solo servicio** `hampi-api` con los módulos `identidad`, `portal` y `citas` |
| ADR-002 · Clean Architecture | Cada módulo con dominio, aplicación, infraestructura y presentación. Los adaptadores (RENIEC, SMS, PostgreSQL) se eligen en la raíz de composición (`infraestructura.ts`) según las variables de entorno |
| ADR-003 · API REST versionada | `/api/v1` con 25 operaciones y Swagger en `/api/docs` |
| ADR-004 · Caché de disponibilidad | En la nube, **caché en memoria** dentro de la API (mismo decorador). Redis queda para el entorno local y la prueba de carga, porque el plan gratuito de Render no incluye Redis persistente |
| ADR-005 · JWT + RBAC | Tokens firmados con `JWT_SECRET`, que Render genera solo. Roles `PACIENTE` y `PERSONAL_SALUD` en la demo |
| ADR-009 · Nube | Vercel + Render + Neon, todos con plan gratuito |
| Integración con el Estado | PIDE/RENIEC y SMS **simulados** como servicios aparte, con su propio contrato HTTP (spec 001). Para pasar a los reales solo cambian la URL y las credenciales |

## 2. Plataformas y componentes desplegados

![Diagrama de despliegue en la nube](../../img/despliegue-nube.png)

> Fuente editable: `img/fuentes/despliegue-nube.mmd`

| Componente | Plataforma y servicio | Tecnología | Se despliega desde |
| :--- | :--- | :--- | :--- |
| **Aplicación web** | **Vercel**, proyecto estático con CDN | Angular 21 compilado (`dist/web/browser`) | `tecnologia/web` + `vercel.json` |
| **API Hampi** (`hampi-api`) | **Render**, Web Service Docker (free) | Node.js 22 + Express + TypeScript | `tecnologia/api/Dockerfile` + `render.yaml` |
| **Simulador PIDE/RENIEC** (`hampi-mock-pide-reniec`) | **Render**, Web Service Docker (free) | Node.js + Express | `tecnologia/simuladores/mock-pide-reniec` |
| **Simulador SMS** (`hampi-mock-sms`) | **Render**, Web Service Docker (free) | Node.js + Express | `tecnologia/simuladores/mock-sms` |
| **Base de datos** | **Neon**, PostgreSQL serverless, región AWS US East 2 (Ohio) | PostgreSQL | Migraciones automáticas al iniciar la API (`src/db/migraciones`) |
| **Integración continua** | **GitHub Actions** | `ci.yml` | Cada PR y cada push a `main` |

**Cómo se comunican:**
- El navegador descarga la web desde Vercel y luego llama directo a la API por **HTTPS/JSON**, con el token **JWT** en la cabecera `Authorization`.
- La API acepta solo los orígenes de `CORS_ORIGEN`, que incluye la URL de Vercel.
- La API habla con Neon por **SQL sobre TLS** (`sslmode=require`) y con los simuladores por **HTTPS/REST**, autenticándose con `PIDE_PASSWORD` y `SMS_API_KEY`.
- La web sabe dónde está la API por `public/configuracion.js`. En `localhost` usa `http://localhost:3000` y en cualquier otro dominio usa `https://hampi-api.onrender.com`. Así el mismo código sirve para Docker local y para la nube, sin recompilar.

## 3. Configuración

### Variables de entorno de `hampi-api` (Render)

| Variable | Valor en la nube | Origen |
| :--- | :--- | :--- |
| `DATABASE_URL` | Cadena de Neon (`postgresql://…neon.tech/neondb?sslmode=require`) | Se pega a mano; **nunca va en el repositorio** |
| `JWT_SECRET` | Aleatorio | `generateValue` en `render.yaml` |
| `PIDE_URL` | `https://hampi-mock-pide-reniec.onrender.com` | A mano (URL que asigna Render) |
| `PIDE_USUARIO` / `PIDE_PASSWORD` | `40000000` / igual al del simulador | `render.yaml` (`fromService`) |
| `SMS_URL` | `https://hampi-mock-sms.onrender.com` | A mano |
| `SMS_API_KEY` | Igual a la del simulador | `render.yaml` (`fromService`) |
| `CORS_ORIGEN` | `https://hampi-ayacucho-arquit-soft-02-russe.vercel.app,http://localhost:4200` | A mano |
| `SERVICIOS_TIEMPO_MAXIMO_MS` | `60000` | `render.yaml` (los simuladores gratuitos tardan en despertar) |
| `CITAS_DEMO` | `true` | `render.yaml`: citas ficticias del día para la demo de admisión e informes |

### Vercel

Root Directory `tecnologia/web`. El resto sale de `vercel.json`: `npm ci`, `npm run build`, salida `dist/web/browser`, *rewrite* de la SPA a `index.html` y `configuracion.js` sin caché. No necesita variables de entorno.

### Neon

Proyecto `Hampi`, rama `production`, base `neondb`. La API crea las tablas (migraciones 001 a 004) y carga el catálogo, los cupos de 30 días y las cuentas del personal al iniciar. Lo hace de forma idempotente, así que reiniciar no duplica nada.

## 4. Flujo de integración

Un recorrido de punta a punta que pasa por todos los componentes desplegados:

![Secuencia de integración](../../img/secuencia-integracion.png)

> Fuente editable: `img/fuentes/secuencia-integracion.mmd`

| Paso | Componentes que intervienen | Qué demuestra |
| :--- | :--- | :--- |
| Crear cuenta | Web → API → simulador RENIEC → Neon | Integración con un servicio externo (adaptador PIDE) y persistencia |
| Ingresar | Web → API → Neon | Autenticación JWT |
| Reservar | Web → API → Neon → simulador SMS | Transacción atómica del cupo (RN-11) y notificación |
| Ver el SMS | Simulador SMS (`/mensajes`) | Que la API sí llamó al proveedor |
| Admisión con QR e informes | Web (rol personal) → API → Neon | Control de acceso por rol y lectura de los mismos datos |

## 5. Procedimiento de integración y despliegue

1. **Integración continua.** Cada cambio entra por un *pull request*. GitHub Actions (`.github/workflows/ci.yml`) ejecuta:
   - Jest de la API, los simuladores y el boilerplate;
   - la compilación de Angular;
   - un entorno completo con Docker Compose, con pruebas de integración contra PostgreSQL y pruebas de Playwright en el navegador.

   Solo se fusiona a `main` con todo en verde.
2. **Despliegue continuo.** Al fusionar a `main`:
   - **Vercel** compila y publica la web sola.
   - **Render** reconstruye los servicios cuyo código cambió (`buildFilter` de `render.yaml`).
   - La API aplica las migraciones pendientes al iniciar.
3. **Primera instalación:** pasos en la [guía de despliegue](../06-scrum/03-guia-de-despliegue.md): Neon, luego el Blueprint de Render y luego el proyecto en Vercel.
4. **Reproducir en local, sin nube:**
   ```bash
   cd tecnologia
   cp .env.example .env
   docker compose up -d --build   # web :4200 · API :3000 · PostgreSQL · Redis · simuladores
   ```

## 6. Limitaciones del plan gratuito

| Limitación | Efecto | Mitigación |
| :--- | :--- | :--- |
| Render duerme los servicios tras 15 min sin uso | La primera petición tarda de 30 a 60 s | Abrir los tres `/salud` unos minutos antes de usar la app. La API espera hasta 60 s a los simuladores |
| Una instancia de 0.1 CPU por servicio | No soporta la carga de EQ-01 (2,000 usuarios). Esa prueba se hizo en local | Documentado en el Sprint 2; para producción real se escalaría el plan o se usaría un VPS |
| Sin Redis en la nube | La caché vive en la memoria de la API | Con una sola instancia el comportamiento es el mismo (ADR-004) |
| Neon suspende el cómputo sin uso | La primera consulta tarda menos de 1 s más | Ninguna necesaria |
