# EQ-07 · eq07-nube-carga-cache-memoria (https://hampi-api.onrender.com)

| Métrica | Valor |
| :--- | ---: |
| Usuarios virtuales máximos | 107 |
| Peticiones totales | 9420 |
| Peticiones por segundo | 34.0 |
| Cupos · p95 | 2492.5 ms |
| Fechas · p95 | 2563.8 ms |
| Reserva · p95 | 6437.1 ms |
| Reservas completadas (y canceladas) | 47 |
| Errores 5xx | 0.00 % |
| Checks correctos | 100.00 % |

| Métrica | Umbral | Resultado |
| :--- | :--- | :--- |
| http_req_duration{tipo:fechas} | p(95)<3000 | CUMPLE |
| tiempo_reserva | p(95)<5000 | NO CUMPLE |
| errores_5xx | rate<0.01 | CUMPLE |
| http_req_duration{tipo:cupos} | p(95)<3000 | CUMPLE |
| checks | rate>0.98 | CUMPLE |
