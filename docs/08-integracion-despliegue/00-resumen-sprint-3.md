# Sprint 3 del curso · Integración y despliegue

> **Proyecto:** Hampi Ayacucho · **Curso:** Arquitectura de Software (IS-488) · **Fecha:** 30/11/2026
> **Alcance desplegado:** módulos Identidad, Portal y Citas (reserva, ficha QR, reprogramación, admisión con QR, sala de espera e informes del personal).

## 1. Dónde está la aplicación

| Qué | URL pública |
| :--- | :--- |
| **Aplicación web** | <https://hampi-ayacucho-arquit-soft-02-russe.vercel.app> |
| API REST | <https://hampi-api.onrender.com/api/v1> · salud: [/salud](https://hampi-api.onrender.com/salud) |
| Documentación de la API (Swagger) | <https://hampi-api.onrender.com/api/docs> |
| Simulador PIDE/RENIEC | <https://hampi-mock-pide-reniec.onrender.com/salud> |
| Simulador SMS (bandeja de mensajes) | <https://hampi-mock-sms.onrender.com/mensajes> |
| Repositorio (público) | <https://github.com/alfarotaipekevin-cloud/HampiAyacucho-arquitSoft-02-RussellAlfaro> |

Cuentas de prueba (datos ficticios, constitución P6):

| Rol | Usuario (DNI) | Contraseña |
| :--- | :--- | :--- |
| Personal de salud · Hospital Regional | 70000099 | Hampi2026 |
| Personal de salud · Hospital de Huanta | 70000096 | Hampi2026 |
| Paciente | 70000001 (nacimiento 15/04/1990) · 70000002 (02/11/1985) · 70000003 (20/07/2015) | La que se elija al crear la cuenta |
| Paciente rechazado por RENIEC (fallecido) | 70000004 (30/01/1970) | — |

## 2. Entregables de la guía

| N.º | Entregable | Cómo se cumple | Evidencia |
| :--- | :--- | :--- | :--- |
| 1 | **Proyecto integrado y desplegado** | La web, la API, los dos simuladores y la base de datos corren en la nube y se comunican por HTTPS y SQL sobre TLS | URLs de la sección 1 · [flujo de integración](01-arquitectura-desplegada.md#4-flujo-de-integración) |
| 2 | **Plataforma de despliegue** | **Vercel** (web), **Render** (API y simuladores en Docker) y **Neon** (PostgreSQL). Decisión en ADR-009 | [01-arquitectura-desplegada.md §2](01-arquitectura-desplegada.md#2-plataformas-y-componentes-desplegados) |
| 3 | **Documentación técnica actualizada** | Arquitectura implementada, diagrama de despliegue, secuencia de integración, C4 nivel 2 actualizado, variables de entorno y procedimiento paso a paso | [01-arquitectura-desplegada.md](01-arquitectura-desplegada.md) · [C4 nivel 2](../04-modelo-c4/Nivel2-DiagramadeContenedores.md) · [guía de despliegue](../06-scrum/03-guia-de-despliegue.md) |
| 4 | **Repositorio Git actualizado** | Código, documentación, archivos de configuración (`render.yaml`, `tecnologia/web/vercel.json`, `tecnologia/docker-compose.yml`, `.github/workflows/ci.yml`) y scripts para reproducir todo | Repositorio público (sección 1) |

## 3. Presentación (5 minutos)

Guion paso a paso: [02-guia-de-exposicion.md](02-guia-de-exposicion.md).
