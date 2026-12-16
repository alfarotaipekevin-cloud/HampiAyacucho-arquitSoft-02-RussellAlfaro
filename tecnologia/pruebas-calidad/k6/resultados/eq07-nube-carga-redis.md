# EQ-07 · eq07-nube-carga-redis (https://hampi-api.onrender.com)

| Métrica | Valor |
| :--- | ---: |
| Usuarios virtuales máximos | 107 |
| Peticiones totales | 6367 |
| Peticiones por segundo | 19.4 |
| Cupos · p95 | 4598.5 ms |
| Fechas · p95 | 4943.6 ms |
| Reserva · p95 | 10066.3 ms |
| Reservas completadas (y canceladas) | 35 |
| Errores 5xx | 0.00 % |
| Checks correctos | 100.00 % |

| Métrica | Umbral | Resultado |
| :--- | :--- | :--- |
| checks | rate>0.98 | CUMPLE |
| tiempo_reserva | p(95)<5000 | NO CUMPLE |
| errores_5xx | rate<0.01 | CUMPLE |
| http_req_duration{tipo:cupos} | p(95)<3000 | NO CUMPLE |
| http_req_duration{tipo:fechas} | p(95)<3000 | NO CUMPLE |
