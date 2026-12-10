import { Atencion } from '../../modules/citas/dominio/atencion';
import { Medico } from '../../modules/citas/dominio/medico';
import {
  Ausencia, PATRON_CANALES, TOPE_HORAS_MES, Turno, diasDelMes, horasDelMes, planificarCupos, validarAusencia, validarBloqueo, validarTurno,
} from '../../modules/citas/dominio/turnos';
import { MEDICOS_SEMILLA, tipoTurnoSemilla } from '../../db/semilla';

// Spec 012 · reglas del rol de turnos (RT-01 a RT-11) y spec 013 · registro de la atención (RM-06, RM-07).
const medico = Medico.crear({
  id: 'med-x', cmp: '012345', nombres: 'Dra. Prueba', dni: null, establecimientoId: 'hra', especialidadId: 'mg',
  consultorio: 'Consultorio 20', duracionMin: 20, activo: true,
});
const HOY = '2026-11-04';
const contexto = (extra: Partial<Parameters<typeof validarTurno>[0]> = {}) => ({
  medico, dia: '2026-11-05', tipo: 'M' as const, hoy: HOY, turnos: [] as Turno[], ausencias: [] as Ausencia[], consultorioOcupadoPor: null, ...extra,
});
const vacaciones: Ausencia = { id: 'a1', medicoId: 'med-x', tipo: 'VACACIONES', desde: '2026-11-10', hasta: '2026-11-12', motivo: '', anulada: false };

describe('Spec 012 · Medico (dominio)', () => {
  test('RT-01: valida CMP, DNI, nombre, consultorio y duración', () => {
    const base = medico.instantanea();
    for (const malo of [{ cmp: '12' }, { cmp: 'ABC123' }, { dni: '123' }, { nombres: '' }, { consultorio: ' ' }, { duracionMin: 5 }]) {
      expect(() => Medico.crear({ ...base, ...malo })).toThrow();
    }
    expect(Medico.crear({ ...base, dni: '' as unknown as null }).dni).toBeNull();
  });

  test('RT-01: un cambio inválido no modifica al médico', () => {
    const m = Medico.restaurar(medico.instantanea());
    expect(() => m.cambiar({ duracionMin: 90 })).toThrow();
    expect(m.duracionMin).toBe(20);
    m.cambiar({ consultorio: 'Consultorio 21' });
    expect(m.consultorio).toBe('Consultorio 21');
  });
});

describe('Spec 012 · reglas del rol de turnos', () => {
  test('RT-02: no se cambia un día pasado; RT-04: con ausencia solo puede ser libre', () => {
    expect(() => validarTurno(contexto({ dia: '2026-11-03' }))).toThrow(/RT-02/);
    expect(() => validarTurno(contexto({ dia: '2026-11-11', ausencias: [vacaciones] }))).toThrow(/RT-04/);
    expect(() => validarTurno(contexto({ dia: '2026-11-11', tipo: 'L', ausencias: [vacaciones] }))).not.toThrow();
    expect(() => validarTurno(contexto({ dia: '2026-11-11', ausencias: [{ ...vacaciones, anulada: true }] }))).not.toThrow();
  });

  test('RT-05: un consultorio ocupado impide un turno de consulta, pero no una guardia', () => {
    expect(() => validarTurno(contexto({ consultorioOcupadoPor: 'Dr. Otro' }))).toThrow(/RT-05.*Dr\. Otro/);
    expect(() => validarTurno(contexto({ tipo: 'GD', consultorioOcupadoPor: 'Dr. Otro' }))).not.toThrow();
  });

  test('RT-07: después de una guardia nocturna el médico descansa', () => {
    const gn: Turno = { medicoId: 'med-x', dia: '2026-11-05', tipo: 'GN' };
    expect(() => validarTurno(contexto({ dia: '2026-11-06', turnos: [gn] }))).toThrow(/RT-07/);
    expect(() => validarTurno(contexto({ dia: '2026-11-06', tipo: 'L', turnos: [gn] }))).not.toThrow();
    const manana: Turno = { medicoId: 'med-x', dia: '2026-11-06', tipo: 'M' };
    expect(() => validarTurno(contexto({ tipo: 'GN', turnos: [manana] }))).toThrow(/RT-07/);
  });

  test('RT-06: tope de horas al mes', () => {
    const guardias: Turno[] = Array.from({ length: 12 }, (_, i) => ({ medicoId: 'med-x', dia: `2026-11-${String(10 + i).padStart(2, '0')}`, tipo: 'GD' }));
    expect(horasDelMes(guardias, '2026-11')).toBe(144);
    expect(() => validarTurno(contexto({ dia: '2026-11-05', tipo: 'GD', turnos: guardias }))).toThrow(/RT-06.*156/);
    expect(() => validarTurno(contexto({ dia: '2026-11-05', tipo: 'T', turnos: guardias }))).not.toThrow(); // 150: justo el tope
    expect(TOPE_HORAS_MES).toBe(150);
  });

  test('RT-08 y RT-09: valida ausencias y bloqueos', () => {
    expect(() => validarAusencia({ tipo: 'VACACIONES', desde: '2026-11-10', hasta: '2026-11-09', motivo: '' }, HOY)).toThrow();
    expect(() => validarAusencia({ tipo: 'PASEO', desde: '2026-11-10', hasta: '2026-11-12', motivo: '' }, HOY)).toThrow();
    expect(() => validarAusencia({ tipo: 'LICENCIA', desde: '2026-11-01', hasta: '2026-11-12', motivo: '' }, HOY)).toThrow(/pasó/);
    expect(() => validarAusencia({ tipo: 'LICENCIA', desde: '2026-11-10', hasta: '2027-02-12', motivo: '' }, HOY)).toThrow(/60/);
    expect(() => validarAusencia({ tipo: 'CAPACITACION', desde: '2026-11-10', hasta: '2026-11-10', motivo: 'Curso' }, HOY)).not.toThrow();
    expect(() => validarBloqueo({ dia: '2026-11-05', horaInicio: '10:00', horaFin: '09:00', motivo: 'Junta' }, HOY)).toThrow();
    expect(() => validarBloqueo({ dia: '2026-11-05', horaInicio: '10:00', horaFin: '11:00', motivo: '' }, HOY)).toThrow();
    expect(() => validarBloqueo({ dia: '2026-11-05', horaInicio: '10:00', horaFin: '11:00', motivo: 'Junta médica' }, HOY)).not.toThrow();
  });
});

describe('Spec 012 · RT-10 y RT-11: cupos que salen del rol', () => {
  test('un turno de mañana da 18 cupos de 20 minutos: 12 web, 5 de ventanilla y 1 de referencia', () => {
    const cupos = planificarCupos(medico, '2026-11-05', 'M', [], []);
    expect(cupos).toHaveLength(18);
    expect(cupos[0]).toMatchObject({ id: 'md-med-x-20261105-0700', medicoId: 'med-x', canal: 'WEB', consultorio: 'Consultorio 20', estado: 'DISPONIBLE' });
    const cuenta = (canal: string) => cupos.filter((c) => c.canal === canal).length;
    expect([cuenta('WEB'), cuenta('ADMISION'), cuenta('REFERENCIA')]).toEqual([12, 5, 1]);
    expect(PATRON_CANALES).toHaveLength(10);
  });

  test('las guardias, los días libres, las ausencias y un médico inactivo no dan cupos', () => {
    expect(planificarCupos(medico, '2026-11-05', 'GD', [], [])).toEqual([]);
    expect(planificarCupos(medico, '2026-11-05', 'L', [], [])).toEqual([]);
    expect(planificarCupos(medico, '2026-11-05', undefined, [], [])).toEqual([]);
    expect(planificarCupos(medico, '2026-11-11', 'T', [vacaciones], [])).toEqual([]);
    expect(planificarCupos(Medico.restaurar({ ...medico.instantanea(), activo: false }), '2026-11-05', 'M', [], [])).toEqual([]);
  });

  test('un bloqueo quita solo los cupos que se cruzan con él y conserva el canal de los demás', () => {
    const bloqueo = { id: 'b', medicoId: 'med-x', dia: '2026-11-05', horaInicio: '14:00', horaFin: '15:00', motivo: 'Junta', anulado: false };
    const cupos = planificarCupos(medico, '2026-11-05', 'T', [], [bloqueo]);
    expect(cupos).toHaveLength(15);
    expect(cupos.map((c) => c.id.slice(-4))).not.toContain('1400');
    expect(cupos.find((c) => c.id.endsWith('1500'))?.canal).toBe(PATRON_CANALES[6]);
  });

  test('el rol base de la semilla respeta el tope de horas y el descanso post guardia todo el año', () => {
    for (let m = 1; m <= 12; m++) {
      const mes = `2027-${String(m).padStart(2, '0')}`;
      MEDICOS_SEMILLA.forEach((med, k) => {
        const turnos = diasDelMes(mes).map((dia) => ({ medicoId: med.id, dia, tipo: tipoTurnoSemilla(k, dia) }));
        expect(horasDelMes(turnos, mes)).toBeLessThanOrEqual(TOPE_HORAS_MES);
        turnos.forEach((t, i) => { if (t.tipo === 'GN' && turnos[i + 1]) expect(turnos[i + 1].tipo).toBe('L'); });
      });
    }
  });
});

describe('Spec 013 · Atencion (dominio)', () => {
  const base = {
    citaId: 'c1', medicoId: 'med-x', medico: 'Dra. Prueba', pacienteId: 'p1', especialidadId: 'mg', establecimientoId: 'hra',
    fechaHora: new Date('2026-11-04T10:20:00-05:00'), registradaEn: new Date('2026-11-04T10:30:00-05:00'),
  };
  const valida = {
    motivo: 'Dolor de garganta y fiebre', diagnosticos: ['J02.9', 'R50.9'], indicaciones: 'Paracetamol 500 mg cada 8 horas por 3 días',
    signos: { presionSistolica: 110, presionDiastolica: 70, temperatura: 38.4, pesoKg: 64, tallaCm: 160 }, proximoControlDias: 7,
  };

  test('RM-06: guarda los diagnósticos con su descripción y calcula el IMC', () => {
    const a = Atencion.registrar(base, valida);
    expect(a.instantanea().diagnosticos).toEqual([
      { codigo: 'J02.9', descripcion: 'Faringitis aguda' }, { codigo: 'R50.9', descripcion: 'Fiebre' },
    ]);
    expect(a.imc()).toBe(25);
    expect(Atencion.registrar(base, { ...valida, signos: {} }).imc()).toBeNull();
  });

  test('RM-06 y RM-07: rechaza datos incompletos o fuera de rango', () => {
    for (const malo of [
      { motivo: '' }, { indicaciones: ' ' }, { diagnosticos: [] }, { diagnosticos: ['X99'] }, { diagnosticos: ['A09', 'I10', 'R51', 'J00'] },
      { signos: { temperatura: 50 } }, { signos: { presionSistolica: 120 } }, { signos: { presionSistolica: 80, presionDiastolica: 90 } },
      { signos: { saturacion: '98' } }, { proximoControlDias: 0 },
    ]) {
      expect(() => Atencion.registrar(base, { ...valida, ...malo })).toThrow();
    }
  });
});
