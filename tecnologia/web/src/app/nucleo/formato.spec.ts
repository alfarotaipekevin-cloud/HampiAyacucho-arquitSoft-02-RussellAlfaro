import { diaLargo, fechaHoraCorta, fechaHoraLarga, hora, partesDelDia, turno } from './formato';

/** Spec 011 · pruebas unitarias de la web: las fechas se muestran en hora de Lima, sin depender del navegador. */
describe('formato de fechas (hora de Lima)', () => {
  it('escribe el día completo en español', () => {
    expect(diaLargo('2026-11-05')).toBe('jueves 5 de noviembre');
    expect(diaLargo('2026-09-01')).toBe('martes 1 de setiembre');
  });

  it('respeta la hora de Lima aunque el navegador esté en otra zona', () => {
    expect(fechaHoraLarga('2026-11-05T08:00:00-05:00')).toBe('jueves 5 de noviembre, 08:00');
    expect(fechaHoraCorta('2026-11-05T23:30:00-05:00')).toBe('05/11/2026 23:30');
    expect(hora('2026-11-05T14:20:00-05:00')).toBe('14:20');
  });

  it('arma los botones tipo calendario', () => {
    expect(partesDelDia('2026-11-05')).toEqual({ semana: 'jue', dia: 5, mes: 'nov' });
  });

  it('separa las horas en turno mañana y tarde (antes y después de la 1 p. m.)', () => {
    expect(turno('2026-11-05T12:59:00-05:00')).toBe('manana');
    expect(turno('2026-11-05T13:00:00-05:00')).toBe('tarde');
  });
});
