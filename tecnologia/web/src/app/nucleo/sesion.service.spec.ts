import { TestBed } from '@angular/core/testing';
import { Sesion } from './modelos';
import { SesionService } from './sesion.service';

/** Spec 011 · pruebas unitarias: sesión en el navegador (CA-002-12, RI-10). */
describe('SesionService', () => {
  const sesion = (expiraEn = 1800) => ({ token: 'jwt-de-prueba', expiraEn, usuario: { rol: 'PACIENTE' } }) as unknown as Sesion;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('guarda la sesión y la recupera al recargar la página', () => {
    TestBed.inject(SesionService).guardar(sesion());
    TestBed.resetTestingModule();
    const recargada = TestBed.inject(SesionService);
    expect(recargada.haySesion()).toBe(true);
    expect(recargada.token).toBe('jwt-de-prueba');
  });

  it('descarta una sesión vencida al recargar', () => {
    TestBed.inject(SesionService).guardar(sesion(-1));
    TestBed.resetTestingModule();
    expect(TestBed.inject(SesionService).haySesion()).toBe(false);
  });

  it('cerrar sesión borra el token del navegador', () => {
    const s = TestBed.inject(SesionService);
    s.guardar(sesion());
    s.cerrar();
    expect(s.haySesion()).toBe(false);
    expect(localStorage.getItem('hampi.sesion')).toBeNull();
  });

  it('RI-10: "Recordar cuenta" guarda solo el documento, nunca la contraseña', () => {
    const s = TestBed.inject(SesionService);
    s.recordarDocumento('70000001', true);
    expect(s.documentoRecordado).toBe('70000001');
    expect(JSON.stringify(localStorage)).not.toContain('Hampi2026');
    s.recordarDocumento('70000001', false);
    expect(s.documentoRecordado).toBe('');
  });
});
