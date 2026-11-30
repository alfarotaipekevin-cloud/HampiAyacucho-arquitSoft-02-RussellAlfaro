# 02 · Guía de exposición del Sprint 3 (5 minutos)

> La app debe estar **desplegada y operativa en vivo**. No bastan capturas.

## Antes de entrar (5 a 10 minutos antes)

Desde cualquier PC o celular, abre estas direcciones y espera a que respondan. Así Render "despierta" los servicios:
1. <https://hampi-api.onrender.com/salud>: debe decir `"estado":"ok"`.
2. <https://hampi-mock-pide-reniec.onrender.com/salud>
3. <https://hampi-mock-sms.onrender.com/salud>
4. <https://hampi-ayacucho-arquit-soft-02-russe.vercel.app>

Ten abiertas cinco pestañas: la web, la bandeja de SMS (`/mensajes`), Swagger (`/api/docs`), el repositorio en GitHub y el panel de Render o Vercel.

**Plan B:** si internet falla, en tu PC ejecuta `cd tecnologia` y luego `docker compose up -d`, y abre <http://localhost:4200>. Es el mismo código.

## Guion

| Tiempo | Qué muestras | Qué dices |
| :--- | :--- | :--- |
| 0:00 a 0:40 | **La web en Vercel** (URL en la barra del navegador) | "Hampi Ayacucho está desplegado y cualquiera puede entrar desde esta URL pública, también desde el celular." |
| 0:40 a 1:30 | **Despliegue:** el diagrama `img/despliegue-nube.png`, o los paneles de Vercel, Render y Neon | "La web está en **Vercel**. La API y los simuladores de RENIEC y SMS están en **Render** como contenedores Docker. La base de datos PostgreSQL está en **Neon**. Es la decisión ADR-009 y todo es gratuito." |
| 1:30 a 3:30 | **Integración, flujo en vivo:**<br>1. **Crear cuenta** con 70000002 (02/11/1985).<br>2. **Reservar** una cita.<br>3. Abrir `/mensajes` del simulador SMS.<br>4. Entrar como **70000099**, ir a **Admisión**, buscar el código de la cita y registrar la llegada.<br>5. Abrir **Informes** | "Al crear la cuenta, la web llama a la API y la API consulta al simulador de RENIEC. Al reservar, la API guarda la cita en Neon en una sola transacción y envía el SMS, que aquí se ve que llegó. Con el rol de personal, la misma cita aparece en admisión y en los informes. Así los cinco componentes se comunican." |
| 3:30 a 4:30 | **Evidencias en Git:** el repositorio, la pestaña *Actions* en verde y los archivos `render.yaml` y `vercel.json` | "El repositorio es público y tiene el código, la documentación y la configuración para reproducir el despliegue. Cada cambio pasa por la integración continua en GitHub Actions antes de llegar a `main`, y al fusionar, Vercel y Render despliegan solos." |
| 4:30 a 5:00 | Cierre | "En resumen: arquitectura de monolito modular con Clean Architecture, desplegada en tres plataformas en la nube, integrada de punta a punta y con despliegue continuo desde GitHub." |

## Si algo falla en vivo

| Síntoma | Causa probable | Qué hacer |
| :--- | :--- | :--- |
| "No pudimos conectarnos con el servidor" | La API está dormida | Esperar 30 s y reintentar; abrir `/salud` |
| "No pudimos validar tu identidad con RENIEC" | El simulador está dormido o `PIDE_URL` está mal | Abrir `hampi-mock-pide-reniec…/salud` y reintentar |
| El DNI ya tiene cuenta | Ya se creó antes (Neon guarda los datos) | Usar otro DNI de prueba o ingresar con esa cuenta |
| No hay citas en Admisión | Es domingo o la cita es de otro día | Usar el selector de días o los informes |
