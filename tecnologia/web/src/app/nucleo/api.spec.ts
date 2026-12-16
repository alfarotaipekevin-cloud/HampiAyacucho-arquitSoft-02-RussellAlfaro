import { HttpErrorResponse } from '@angular/common/http';
import { mensajeDeError } from './api';
import { TEXTOS } from './textos';

/** Spec 011 · pruebas unitarias: la web muestra el mensaje de negocio que envía la API, o uno claro si no hay red. */
describe('mensajeDeError', () => {
  it('usa el mensaje de la API ({error:{codigo, mensaje}})', () => {
    const e = new HttpErrorResponse({ status: 409, error: { error: { codigo: 'CUPO_OCUPADO', mensaje: 'El cupo ya fue tomado' } } });
    expect(mensajeDeError(e)).toBe('El cupo ya fue tomado');
  });

  it('sin conexión (status 0) avisa que no hay red', () => {
    expect(mensajeDeError(new HttpErrorResponse({ status: 0 }))).toBe(TEXTOS.errores.red);
  });

  it('cualquier otro error muestra el mensaje genérico', () => {
    expect(mensajeDeError(new HttpErrorResponse({ status: 500, error: 'html' }))).toBe(TEXTOS.errores.generico);
    expect(mensajeDeError(new Error('x'))).toBe(TEXTOS.errores.generico);
  });
});
