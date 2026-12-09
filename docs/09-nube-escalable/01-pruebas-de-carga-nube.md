# 01 · Pruebas de carga contra la nube (EQ-07, k6)

Script: [`tecnologia/pruebas-calidad/k6/eq07-nube.js`](../../tecnologia/pruebas-calidad/k6/eq07-nube.js).
A diferencia de EQ-01 (2,000 usuarios en Docker local), EQ-07 mide **el sistema desplegado** de punta a punta:
Internet → Render (API, plan gratuito: 0.1 CPU y 512 MB) → Neon (PostgreSQL) y los simuladores en Render.

```bash
# Prueba de humo (la corre el CD después de cada despliegue)
k6 run -e API_URL=https://hampi-api.onrender.com -e PERFIL=humo eq07-nube.js
# Carga: sube a 100 usuarios en 2 minutos y se mantiene 2 minutos
k6 run -e API_URL=https://hampi-api.onrender.com -e PERFIL=carga -e VU_MAX=100 eq07-nube.js
```

## Flujos que se ejecutan a la vez

| Escenario | Qué hace | Por qué |
| :--- | :--- | :--- |
| `navegacion` | El paciente abre el calendario de una especialidad y mira los cupos de un día | Es el 95 % del tráfico (lecturas que la caché debe absorber) |
| `inicio_sesion` | 1 inicio de sesión cada 2 s | bcrypt es lo más costoso en CPU |
| `reserva` | Reserva un cupo libre y lo cancela enseguida | Flujo de escritura completo con RENIEC, SMS e invalidación de caché; la base queda igual |

## Resultados · 09/12/2026, antes de Redis en la nube (caché en memoria de la instancia)

| Métrica | Valor |
| :--- | ---: |
| Usuarios virtuales máximos | 107 |
| Peticiones totales | 9,420 (34 por segundo) |
| Cupos · p95 | 2,492 ms |
| Fechas · p95 | 2,564 ms |
| Reserva (con RENIEC y SMS) · p95 | 6,437 ms |
| Reservas completadas y canceladas | 47 |
| Errores 5xx | **0.00 %** |
| Checks correctos | **100 %** |
| Tasa de aciertos de la caché al final | 98.2 % |

Archivo completo: [`resultados/eq07-nube-carga-cache-memoria.md`](../../tecnologia/pruebas-calidad/k6/resultados/eq07-nube-carga-cache-memoria.md).

**Lectura:** con 100 usuarios simultáneos la API gratuita **no pierde ninguna petición** y las consultas se
mantienen bajo el umbral de 3 s. El cuello de botella es la CPU (0.1 vCPU): la reserva supera los 5 s porque
compite con bcrypt y con la generación del QR. En EQ-01 (Docker, CPU completa) la misma API sirvió 929 peticiones
por segundo con p95 de 924 ms y 2,000 usuarios. Es decir, el diseño escala; el límite actual es el plan gratuito.

## Siguiente medición

Repetir el perfil `carga` cuando `/salud` diga `"tipo": "redis"` (spec 011, T13) y comparar. Para escalar de
verdad en Render se sube el plan o el número de instancias (`numInstances`); la API ya es sin estado y la caché es
compartida, así que no hay que cambiar código (EQ-02 lo probó con 2 instancias y un balanceador).
