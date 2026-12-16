# EQ-07 · eq07-nube-humo-antes (https://hampi-api.onrender.com)

| Métrica | Valor |
| :--- | ---: |
| Usuarios virtuales máximos | 6 |
| Peticiones totales | 131 |
| Peticiones por segundo | 3.3 |
| Cupos · p95 | 343.0 ms |
| Fechas · p95 | 503.6 ms |
| Reserva · p95 | 1389.0 ms |
| Reservas completadas (y canceladas) | 1 |
| Errores 5xx | 0.00 % |
| Checks correctos | 100.00 % |

| Métrica | Umbral | Resultado |
| :--- | :--- | :--- |
| tiempo_reserva | p(95)<5000 | CUMPLE |
| checks | rate>0.98 | CUMPLE |
| http_req_duration{tipo:cupos} | p(95)<3000 | CUMPLE |
| http_req_duration{tipo:fechas} | p(95)<3000 | CUMPLE |
| errores_5xx | rate<0.01 | CUMPLE |
