/**
 * EQ-07 · Prueba de carga contra la NUBE (spec 011, criterio 13 de la rúbrica de teoría).
 * A diferencia de EQ-01 (2,000 VU en Docker local), aquí se mide el sistema desplegado:
 * Vercel/Cloudflare → Render (API) → Redis (Key Value) → Neon (PostgreSQL), con flujos completos.
 *
 *   k6 run -e API_URL=https://hampi-api.onrender.com -e PERFIL=carga eq07-nube.js
 *   k6 run -e API_URL=https://hampi-api.onrender.com -e PERFIL=humo  eq07-nube.js   (lo usa el CD)
 *
 * PERFIL: humo (5 VU, 30 s) · carga (hasta VU_MAX, por defecto 100) · estres (hasta 3 × VU_MAX).
 * El plan gratuito de Render tiene 0.1 CPU: por eso los umbrales son de la nube, no los de EQ-01.
 * Flujos: navegación del paciente (fechas + cupos), inicio de sesión, y reserva + cancelación
 * (deja la base como estaba). Usa la paciente ficticia 70000003 del simulador RENIEC.
 */
import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

const API = __ENV.API_URL || 'http://localhost:3000';
const PERFIL = __ENV.PERFIL || 'carga';
const VU_MAX = Number(__ENV.VU_MAX || 100);
const ETIQUETA = __ENV.ETIQUETA || `eq07-nube-${PERFIL}`;

const erroresServidor = new Rate('errores_5xx');
const reservasOk = new Counter('reservas_completadas');
const tiempoReserva = new Trend('tiempo_reserva', true);

const PERFILES = {
  humo: {
    navegacion: { executor: 'constant-vus', vus: 5, duration: '30s' },
    reserva: { executor: 'per-vu-iterations', vus: 1, iterations: 1, startTime: '5s', exec: 'reservaYCancelacion' },
  },
  carga: {
    navegacion: {
      executor: 'ramping-vus', startVUs: 0, gracefulRampDown: '10s',
      stages: [
        { duration: '1m', target: Math.round(VU_MAX * 0.5) },
        { duration: '1m', target: VU_MAX },
        { duration: '2m', target: VU_MAX }, // meseta
        { duration: '30s', target: 0 },
      ],
    },
    inicio_sesion: { executor: 'constant-arrival-rate', rate: 1, timeUnit: '2s', duration: '4m', preAllocatedVUs: 5, exec: 'inicioSesion' },
    reserva: { executor: 'constant-vus', vus: 2, duration: '4m', exec: 'reservaYCancelacion' },
  },
  estres: {
    navegacion: {
      executor: 'ramping-vus', startVUs: 0, gracefulRampDown: '10s',
      stages: [
        { duration: '1m', target: VU_MAX },
        { duration: '1m', target: VU_MAX * 2 },
        { duration: '1m', target: VU_MAX * 3 },
        { duration: '30s', target: 0 },
      ],
    },
  },
};

export const options = {
  scenarios: PERFILES[PERFIL],
  thresholds: {
    errores_5xx: ['rate<0.01'],
    checks: ['rate>0.98'],
    'http_req_duration{tipo:cupos}': ['p(95)<3000'],
    'http_req_duration{tipo:fechas}': ['p(95)<3000'],
    ...(PERFIL === 'estres' ? {} : { tiempo_reserva: ['p(95)<5000'] }),
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

const json = { headers: { 'Content-Type': 'application/json' } };
const PACIENTE = { numeroDocumento: '70000003', contrasena: 'Hampi2026' };

function entrar() {
  const r = http.post(`${API}/api/v1/identidad/sesion`, JSON.stringify(PACIENTE), { ...json, tags: { tipo: 'sesion' } });
  erroresServidor.add(r.status >= 500);
  return r;
}

export function setup() {
  // Despierta los servicios del plan gratuito (pueden tardar ~1 minuto) antes de medir.
  for (let i = 0; i < 12 && http.get(`${API}/salud`, { timeout: '90s' }).status !== 200; i++) sleep(5);
  http.post(`${API}/api/v1/identidad/registro`, JSON.stringify({
    dni: '70000003', fechaNacimiento: '2015-07-20', celular: '987000333', contrasena: 'Hampi2026', aceptaTratamientoDatos: true,
  }), { ...json, timeout: '90s' }); // 409 si ya existe: no importa
  const sesion = entrar();
  if (sesion.status !== 200) throw new Error(`No se pudo iniciar sesión: ${sesion.status} ${sesion.body}`);
  const auth = { headers: { Authorization: `Bearer ${sesion.json('token')}` } };

  const ofertas = [];
  for (const esp of http.get(`${API}/api/v1/citas/especialidades`, auth).json()) {
    for (const est of http.get(`${API}/api/v1/citas/establecimientos?especialidadId=${esp.id}`, auth).json()) {
      ofertas.push({ esp: esp.id, est: est.id });
    }
  }
  const datos = { token: sesion.json('token'), ofertas, saludAntes: http.get(`${API}/salud`).json() };
  reservar(datos, false); // calienta RENIEC y SMS (plan gratuito: se duermen) sin contar en las métricas
  return datos;
}

const azar = (lista) => lista[Math.floor(Math.random() * lista.length)];

/** Navegación del paciente: abre el calendario y mira los cupos de un día con cupos. */
export default function (datos) {
  const auth = { headers: { Authorization: `Bearer ${datos.token}` } };
  const o = azar(datos.ofertas);
  group('navegacion', () => {
    const rf = http.get(`${API}/api/v1/citas/cupos/fechas?especialidadId=${o.esp}&establecimientoId=${o.est}`, { ...auth, tags: { tipo: 'fechas' } });
    erroresServidor.add(rf.status >= 500);
    check(rf, { 'fechas responde 200': (r) => r.status === 200 });
    const dias = rf.status === 200 ? rf.json() : [];
    if (!Array.isArray(dias) || !dias.length) return;
    const dia = azar(dias);
    const fecha = typeof dia === 'string' ? dia : dia.fecha;
    const rc = http.get(`${API}/api/v1/citas/cupos?especialidadId=${o.esp}&establecimientoId=${o.est}&fecha=${fecha}`, { ...auth, tags: { tipo: 'cupos' } });
    erroresServidor.add(rc.status >= 500);
    check(rc, { 'cupos responde 200': (r) => r.status === 200 });
  });
  sleep(1 + Math.random() * 2);
}

/** Inicio de sesión (bcrypt): la operación más costosa en CPU. */
export function inicioSesion() {
  check(entrar(), { 'sesión responde 200': (r) => r.status === 200 });
}

/** Flujo de escritura completo: reservar un cupo libre y cancelarlo enseguida (la base queda igual). */
export function reservaYCancelacion(datos) {
  reservar(datos, true);
  sleep(3);
}

function reservar(datos, medir) {
  const auth = { headers: { Authorization: `Bearer ${datos.token}`, 'Content-Type': 'application/json' } };
  group('reserva', () => {
    for (let intento = 0; intento < 5; intento++) {
      const o = azar(datos.ofertas);
      const rf = http.get(`${API}/api/v1/citas/cupos/fechas?especialidadId=${o.esp}&establecimientoId=${o.est}`, { ...auth, tags: { tipo: 'fechas' } });
      const dias = rf.status === 200 ? rf.json() : [];
      if (!Array.isArray(dias) || !dias.length) continue;
      const dia = azar(dias);
      const fecha = typeof dia === 'string' ? dia : dia.fecha;
      const rc = http.get(`${API}/api/v1/citas/cupos?especialidadId=${o.esp}&establecimientoId=${o.est}&fecha=${fecha}`, { ...auth, tags: { tipo: 'cupos' } });
      const cupos = rc.status === 200 ? rc.json() : [];
      if (!Array.isArray(cupos) || !cupos.length) continue;

      const rr = http.post(`${API}/api/v1/citas`, JSON.stringify({ cupoId: azar(cupos).id }), { ...auth, timeout: '90s', tags: { tipo: 'reserva' } });
      erroresServidor.add(rr.status >= 500);
      if (rr.status !== 201) continue; // 409: otro usuario lo tomó o regla de negocio (RN-02/RN-10)
      if (medir) tiempoReserva.add(rr.timings.duration);
      const rx = http.patch(`${API}/api/v1/citas/${rr.json('citaId')}/cancelar`, null, { ...auth, tags: { tipo: 'cancelar' } });
      erroresServidor.add(rx.status >= 500);
      if (!medir) break;
      check(rx, { 'reserva y cancelación correctas': (r) => r.status === 200 });
      reservasOk.add(1);
      break;
    }
  });
}

export function teardown(datos) {
  console.log(`Salud antes: ${JSON.stringify(datos.saludAntes)} · después: ${JSON.stringify(http.get(`${API}/salud`).json())}`);
}

export function handleSummary(data) {
  const m = data.metrics;
  const v = (nombre, campo) => (m[nombre] && m[nombre].values[campo] !== undefined ? m[nombre].values[campo] : NaN);
  const ms = (x) => (Number.isNaN(x) ? '—' : `${x.toFixed(1)} ms`);
  const umbrales = Object.entries(m)
    .flatMap(([nombre, met]) => Object.entries(met.thresholds || {}).map(([t, r]) => `| ${nombre} | ${t} | ${r.ok ? 'CUMPLE' : 'NO CUMPLE'} |`));
  const md = `# EQ-07 · ${ETIQUETA} (${API})

| Métrica | Valor |
| :--- | ---: |
| Usuarios virtuales máximos | ${v('vus_max', 'max')} |
| Peticiones totales | ${v('http_reqs', 'count')} |
| Peticiones por segundo | ${v('http_reqs', 'rate').toFixed(1)} |
| Cupos · p95 | ${ms(v('http_req_duration{tipo:cupos}', 'p(95)'))} |
| Fechas · p95 | ${ms(v('http_req_duration{tipo:fechas}', 'p(95)'))} |
| Reserva · p95 | ${ms(v('tiempo_reserva', 'p(95)'))} |
| Reservas completadas (y canceladas) | ${v('reservas_completadas', 'count')} |
| Errores 5xx | ${(v('errores_5xx', 'rate') * 100).toFixed(2)} % |
| Checks correctos | ${(v('checks', 'rate') * 100).toFixed(2)} % |

| Métrica | Umbral | Resultado |
| :--- | :--- | :--- |
${umbrales.join('\n')}
`;
  return {
    [`resultados/${ETIQUETA}.json`]: JSON.stringify(data, null, 2),
    [`resultados/${ETIQUETA}.md`]: md,
    stdout: md,
  };
}
