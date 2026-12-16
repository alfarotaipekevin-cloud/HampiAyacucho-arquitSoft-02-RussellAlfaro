import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { administradorGuard, invitadoGuard, personalGuard, sesionGuard } from './sesion.guard';
import { Sesion } from './modelos';
import { SesionService } from './sesion.service';

/** Spec 011 · pruebas unitarias: cada rol solo entra a sus páginas (specs 002, 007 y 010). */
describe('guardas de ruta', () => {
  const entrarComo = (rol: string | null) => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    if (rol) TestBed.inject(SesionService).guardar({ token: 't', expiraEn: 600, usuario: { rol } } as unknown as Sesion);
  };
  const evaluar = (guarda: typeof sesionGuard) => {
    const r = TestBed.runInInjectionContext(() => guarda({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
    return r instanceof UrlTree ? TestBed.inject(Router).serializeUrl(r) : r;
  };

  it('sin sesión, las páginas privadas mandan al ingreso', () => {
    entrarComo(null);
    expect(evaluar(sesionGuard)).toBe('/ingresar');
    expect(evaluar(personalGuard)).toBe('/ingresar');
    expect(evaluar(administradorGuard)).toBe('/ingresar');
    expect(evaluar(invitadoGuard)).toBe(true);
  });

  it('un paciente entra al portal pero no a admisión ni a administración', () => {
    entrarComo('PACIENTE');
    expect(evaluar(sesionGuard)).toBe(true);
    expect(evaluar(personalGuard)).toBe('/portal');
    expect(evaluar(administradorGuard)).toBe('/portal');
    expect(evaluar(invitadoGuard)).toBe('/portal');
  });

  it('el personal de salud entra a admisión y el administrador a su panel', () => {
    entrarComo('PERSONAL_SALUD');
    expect(evaluar(personalGuard)).toBe(true);
    entrarComo('ADMINISTRADOR');
    expect(evaluar(administradorGuard)).toBe(true);
    expect(evaluar(personalGuard)).toBe('/portal');
  });
});
