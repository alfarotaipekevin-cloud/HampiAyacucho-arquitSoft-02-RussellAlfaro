import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Sesion } from './modelos';
import { sesionInterceptor } from './sesion.interceptor';
import { SesionService } from './sesion.service';

/** Spec 011 · pruebas unitarias: el token viaja en cada llamada y un 401 cierra la sesión (CA-002-12). */
describe('sesionInterceptor', () => {
  let http: HttpClient;
  let api: HttpTestingController;
  let sesion: SesionService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(withInterceptors([sesionInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    api = TestBed.inject(HttpTestingController);
    sesion = TestBed.inject(SesionService);
    sesion.guardar({ token: 'jwt-123', expiraEn: 600, usuario: { rol: 'PACIENTE' } } as unknown as Sesion);
  });

  it('añade el token Bearer a las llamadas a la API', () => {
    http.get('/api/v1/citas/mias').subscribe();
    expect(api.expectOne('/api/v1/citas/mias').request.headers.get('Authorization')).toBe('Bearer jwt-123');
  });

  it('si la API responde 401, cierra la sesión y avisa que expiró', () => {
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    http.get('/api/v1/citas/mias').subscribe({ error: () => undefined });
    api.expectOne('/api/v1/citas/mias').flush({}, { status: 401, statusText: 'No autorizado' });
    expect(sesion.haySesion()).toBe(false);
    expect(navegar).toHaveBeenCalledWith(['/ingresar'], { queryParams: { expirada: '1' } });
  });

  it('el 401 del propio ingreso (contraseña incorrecta) no cierra nada', () => {
    http.post('/api/v1/identidad/sesion', {}).subscribe({ error: () => undefined });
    api.expectOne('/api/v1/identidad/sesion').flush({}, { status: 401, statusText: 'No autorizado' });
    expect(sesion.haySesion()).toBe(true);
  });
});
