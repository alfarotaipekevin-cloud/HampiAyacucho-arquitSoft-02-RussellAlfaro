import { Programacion, diaIsoDe } from '../../modules/citas/dominio/programacion';
import { Usuario } from '../../modules/identidad/dominio/usuario';
import { AHORA } from '../ayudantes';

// Spec 010 · reglas de dominio de los horarios (RAD-07 a RAD-09) y de las cuentas (RAD-04, RAD-05).
const base = {
  id: 'hra-ped', establecimientoId: 'hra', especialidadId: 'ped', medico: 'Dra. Ana Torres', consultorio: 'Consultorio 3',
  dias: [1, 2, 3, 4, 5, 6], horaInicio: '08:00', horaFin: '13:00', duracionMin: 20, activa: true,
};

describe('Spec 010 · Programacion (dominio)', () => {
  test('genera un cupo cada duracionMin minutos sin pasarse de la hora de fin', () => {
    expect(Programacion.crear(base).horas()).toHaveLength(15);
    expect(Programacion.crear({ ...base, horaFin: '09:10', duracionMin: 30 }).horas()).toEqual(['08:00', '08:30']);
  });

  test('genera 31 días de cupos solo en los días elegidos, con ids deterministas', () => {
    const p = Programacion.crear({ ...base, dias: [7] }); // solo domingos
    const cupos = p.cuposDesde(AHORA);
    const dias = new Set(cupos.map((c) => c.id.split('-')[2]));
    expect([...dias]).toEqual(['20261108', '20261115', '20261122', '20261129']);
    expect(cupos[0]).toMatchObject({ id: 'hra-ped-20261108-0800', programacionId: 'hra-ped', estado: 'DISPONIBLE' });
    expect(p.cuposDesde(AHORA).map((c) => c.id)).toEqual(cupos.map((c) => c.id));
  });

  test('una programación inactiva no genera cupos', () => {
    expect(Programacion.crear({ ...base, activa: false }).cuposDesde(AHORA)).toEqual([]);
  });

  test('RAD-07: rechaza horarios inválidos y ordena los días', () => {
    for (const malo of [{ horaFin: '08:10' }, { horaInicio: '25:00' }, { dias: [] }, { dias: [0] }, { duracionMin: 90 }, { consultorio: ' ' }]) {
      expect(() => Programacion.crear({ ...base, ...malo })).toThrow();
    }
    expect(Programacion.crear({ ...base, dias: [5, 1, 5] }).instantanea().dias).toEqual([1, 5]);
  });

  test('RAD-08: un cambio inválido no modifica la programación', () => {
    const p = Programacion.crear(base);
    expect(() => p.cambiar({ horaFin: '07:00' })).toThrow();
    expect(p.instantanea().horaFin).toBe('13:00');
    p.cambiar({ medico: '  Dr. Nuevo ' });
    expect(p.instantanea().medico).toBe('Dr. Nuevo');
  });

  test('diaIsoDe: lunes = 1 y domingo = 7', () => {
    expect(diaIsoDe('2026-11-02')).toBe(1);
    expect(diaIsoDe('2026-11-08')).toBe(7);
  });
});

describe('Spec 010 · Usuario creado por el administrador', () => {
  test('nace activo, sin bloqueo y con el rol elegido; se puede desactivar y cambiar de rol', () => {
    const u = Usuario.crearPorAdministrador({ dni: '70000080', nombres: 'Rosa', apellidoPaterno: 'Demo', apellidoMaterno: '', celular: '999999999', correo: null, rol: 'PERSONAL_SALUD' }, 'hash');
    expect(u.activo).toBe(true);
    expect(u.rol).toBe('PERSONAL_SALUD');
    u.cambiarActivo(false);
    u.cambiarRol('ADMINISTRADOR');
    expect(u.activo).toBe(false);
    expect(u.rol).toBe('ADMINISTRADOR');
  });
});
