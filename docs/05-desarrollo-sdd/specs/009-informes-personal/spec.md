# Spec 009 · Informes de citas para el personal de salud

| Campo | Valor |
| :--- | :--- |
| **Cubre** | HU16 (informe de citas de mi servicio) · RF08 (parcial: reportes de atención) · RA-01, RA-04 |
| **Módulo** | `citas` (API) y web Angular (`/admision/informes`) |
| **Rol** | `PERSONAL_SALUD` |
| **Estado** | Implementada |
| **Versión** | 1.0 |
| **Sprint objetivo** | Sprint 5 del equipo (después de la entrega del Sprint 2 del curso) |

---

## 1. Contexto

La admisión (spec 007) muestra las citas de hoy, pero el personal no tenía cómo ver **cuántas** citas hubo en la semana, cuántas se atendieron o a qué hora hay más pacientes. La propuesta de Kevin (30/11/2026) fue separar los informes por rol:

- el **personal de salud** ve informes **pequeños**: solo de su servicio y su establecimiento;
- los informes **mayores** (todo el establecimiento, comparación entre servicios, por mes) quedan para un rol superior (jefatura o `ESPECIALISTA_GERESA`), en una spec futura.

## 2. Alcance

**Incluye:**
- Pantalla **Informes** (enlace en la barra y botón en Admisión) con el servicio y el periodo: Hoy, Últimos 7 días, Últimos 30 días, Próximos 7 días o fechas a elección.
- Cifras: citas, atendidas, no llegaron, canceladas, asistencia (%) y hora con más citas.
- Barra "¿En qué quedaron las citas?", citas por día y citas por hora.
- Descarga en CSV para Excel e impresión o PDF desde el navegador.

**No incluye:**
- Informes de todo el establecimiento, comparación entre servicios o indicadores GERESA (rol superior, spec futura).
- Listas con nombres o DNI de pacientes.
- Envío automático del informe por correo.

## 3. Reglas

| ID | Regla |
| :--- | :--- |
| RI-01 | El establecimiento sale de la cuenta del personal (RA-01), nunca de la petición. El servicio debe ser uno de los que atiende ese establecimiento. |
| RI-02 | El periodo va de `desde` a `hasta` (ambos incluidos), con **31 días como máximo**, entre **un año atrás** y **7 días adelante** (igual que la agenda, RA-06). Sin fechas, son los últimos 7 días hasta hoy. |
| RI-03 | El informe lleva **solo cifras agregadas**: ningún nombre, DNI ni código de cita (mínimo privilegio, Ley 29733). |
| RI-04 | Cada cita se cuenta con el mismo criterio de la agenda de admisión: atendida, no llegó (incluida la que pasó la tolerancia de 20 minutos, RA-04), en espera, por llegar o cancelada. Las canceladas se cuentan aparte y no suman en "citas". |
| RI-05 | Asistencia = atendidas ÷ (atendidas + no llegaron), en %, con un decimal. Si ninguna cita terminó, es `null` y la web muestra "—". |
| RI-06 | El CSV tiene los mismos datos que la pantalla, separados por `;` y con BOM UTF-8 para que Excel muestre bien las tildes. |

## 4. Contrato (OpenAPI: etiqueta *Admisión*)

| Método | Ruta | Parámetros | Respuesta | Errores |
| :--- | :--- | :--- | :--- | :--- |
| GET | `/citas/admision/informe` | `especialidadId` (obligatorio), `desde`, `hasta` | 200 · `InformeCitas` | 400 `ESPECIALIDAD_REQUERIDA`, `DATOS_INVALIDOS`, `RANGO_INVALIDO`, `RANGO_DEMASIADO_LARGO`, `FECHA_FUERA_DE_RANGO` · 403 `SIN_ESTABLECIMIENTO` · 404 `SERVICIO_NO_EXISTE` |
| GET | `/citas/admision/informe.csv` | los mismos | 200 · `text/csv` | los mismos |

Solo el rol `PERSONAL_SALUD` puede usarlas. EQ-04 lo comprueba con todos los roles y credenciales (150 de 150 intentos no autorizados rechazados).

```json
{
  "establecimiento": { "id": "hra", "nombre": "Hospital Regional de Ayacucho" },
  "servicio": { "id": "ped", "nombre": "Pediatría" },
  "desde": "2026-11-04", "hasta": "2026-11-06", "generadoEn": "2026-11-04T10:41:00-05:00",
  "totales": { "citas": 3, "atendidas": 1, "noLlegaron": 1, "enEspera": 0, "porLlegar": 1, "canceladas": 1, "reprogramadas": 1 },
  "asistencia": 50,
  "horaPico": { "hora": "10:00", "citas": 3 },
  "porDia": [{ "fecha": "2026-11-04", "citas": 2, "atendidas": 1, "noLlegaron": 1, "enEspera": 0, "porLlegar": 0, "canceladas": 0 }],
  "porHora": [{ "hora": "10:00", "citas": 3 }]
}
```

## 5. Criterios de aceptación

| ID | Dado / Cuando / Entonces | Prueba |
| :--- | :--- | :--- |
| CA-009-1 | Dadas citas atendidas, no llegadas, canceladas y reprogramadas, cuando pide el informe, entonces cada una se cuenta en su estado, con asistencia y hora pico (RI-04, RI-05). | `pruebas/api/informes.test.ts` |
| CA-009-2 | Sin fechas, el informe abarca los últimos 7 días hasta hoy y omite el domingo sin citas (RI-02). | ídem |
| CA-009-3 | Un rango invertido, de más de 31 días, fuera de los límites o con formato incorrecto responde 400 con su código. 31 días exactos sí se aceptan (RI-02). | ídem |
| CA-009-4 | El personal de otro establecimiento no ve esas citas, un servicio que no atiende da 404 y un paciente recibe 403 (RI-01). | ídem + `calidad/eq04-seguridad.test.ts` |
| CA-009-5 | El informe no contiene nombres, DNI ni códigos de cita (RI-03). | ídem + `web/e2e/admision.spec.ts` |
| CA-009-6 | El CSV se descarga con el nombre `informe-<servicio>-<desde>-al-<hasta>.csv`, BOM UTF-8 y separador `;` (RI-06). | ídem |
| CA-009-7 | La recepcionista abre Informes desde Admisión, cambia el periodo y descarga el CSV. La pantalla no tiene errores de accesibilidad (EQ-05) y se ve bien a 390, 768 y 1440 px. | `web/e2e/admision.spec.ts` + `web/e2e/accesibilidad.spec.ts` |

## 6. Plan técnico

- **Caso de uso** (`aplicacion/informe-citas.use-case.ts`): `InformeCitasUseCase.generar()` y `.csv()`. Reutiliza el puerto `RepositorioCitas.delDia()` de la spec 007 (una consulta por día, con el índice existente), así que **no hay migración** ni puerto nuevo.
- **Presentación**: dos rutas `GET` en `citas.routes.ts`, protegidas con `soloPersonal`.
- **OpenAPI**: esquemas `ConteoCitas` e `InformeCitas`. El contrato pasa a **25 operaciones**.
- **Web**: página `paginas/informes` (ruta `/admision/informes`, `personalGuard`). Gráficos hechos con CSS, sin librerías. Descarga del CSV como `Blob` porque necesita el token. Estilos de impresión que ocultan la barra y los botones.
- **Futuro (rol superior)**: el mismo caso de uso puede recibir varios servicios para armar el informe de jefatura sin cambiar el dominio.
