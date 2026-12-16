import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API } from './api';
import {
  AusenciaMedico, BloqueoMedico, DefinicionesTurnos, MedicoAdmin, ResultadoSincronizacion, RolMensual, TipoAusencia, TipoTurno,
  CatalogoAdmin, DatosProgramacion, NuevaCuenta, Programacion, ResumenCitasAdmin, ResumenCuentas, Rol, UsuarioAdmin,
} from './modelos';

/** Llamadas del panel de administración (spec 010, rol ADMINISTRADOR). */
@Injectable({ providedIn: 'root' })
export class AdministracionService {
  private readonly http = inject(HttpClient);

  resumenCuentas() {
    return firstValueFrom(this.http.get<ResumenCuentas>(`${API}/identidad/admin/resumen`));
  }

  resumenCitas() {
    return firstValueFrom(this.http.get<ResumenCitasAdmin>(`${API}/citas/admin/resumen`));
  }

  usuarios(buscar: string, rol: Rol | '') {
    const params: Record<string, string> = {};
    if (buscar.trim()) params['buscar'] = buscar.trim();
    if (rol) params['rol'] = rol;
    return firstValueFrom(this.http.get<{ total: number; usuarios: UsuarioAdmin[] }>(`${API}/identidad/admin/usuarios`, { params }));
  }

  crearUsuario(datos: NuevaCuenta) {
    return firstValueFrom(this.http.post<UsuarioAdmin>(`${API}/identidad/admin/usuarios`, datos));
  }

  cambiarUsuario(id: string, cambios: { rol?: Rol; activo?: boolean }) {
    return firstValueFrom(this.http.patch<UsuarioAdmin>(`${API}/identidad/admin/usuarios/${id}`, cambios));
  }

  desbloquear(id: string) {
    return firstValueFrom(this.http.post<UsuarioAdmin>(`${API}/identidad/admin/usuarios/${id}/desbloquear`, {}));
  }

  restablecerContrasena(id: string, contrasena: string) {
    return firstValueFrom(this.http.post<UsuarioAdmin>(`${API}/identidad/admin/usuarios/${id}/contrasena`, { contrasena }));
  }

  catalogo() {
    return firstValueFrom(this.http.get<CatalogoAdmin>(`${API}/citas/admin/catalogo`));
  }

  personal() {
    return firstValueFrom(this.http.get<{ dni: string; establecimientoId: string }[]>(`${API}/citas/admin/personal`));
  }

  asignarEstablecimiento(dni: string, establecimientoId: string | null) {
    return firstValueFrom(this.http.put<{ dni: string; establecimientoId: string | null }>(`${API}/citas/admin/personal/${dni}`, { establecimientoId }));
  }

  programaciones() {
    return firstValueFrom(this.http.get<Programacion[]>(`${API}/citas/admin/programaciones`));
  }

  crearProgramacion(datos: DatosProgramacion) {
    return firstValueFrom(this.http.post<Programacion>(`${API}/citas/admin/programaciones`, datos));
  }

  cambiarProgramacion(id: string, cambios: DatosProgramacion) {
    return firstValueFrom(this.http.patch<Programacion>(`${API}/citas/admin/programaciones/${id}`, cambios));
  }

  // ===== Spec 012 · Turnos de médicos =====
  definicionesTurnos() {
    return firstValueFrom(this.http.get<DefinicionesTurnos>(`${API}/citas/admin/turnos/definiciones`));
  }

  medicos(establecimientoId: string, especialidadId: string) {
    return firstValueFrom(this.http.get<MedicoAdmin[]>(`${API}/citas/admin/medicos`, { params: { establecimientoId, especialidadId } }));
  }

  crearMedico(datos: Partial<MedicoAdmin>) {
    return firstValueFrom(this.http.post<MedicoAdmin>(`${API}/citas/admin/medicos`, datos));
  }

  cambiarMedico(id: string, cambios: Partial<MedicoAdmin>) {
    return firstValueFrom(this.http.patch<ResultadoSincronizacion & { medico: MedicoAdmin }>(`${API}/citas/admin/medicos/${id}`, cambios));
  }

  rol(establecimientoId: string, especialidadId: string, mes: string) {
    return firstValueFrom(this.http.get<RolMensual>(`${API}/citas/admin/rol`, { params: { establecimientoId, especialidadId, mes } }));
  }

  asignarTurno(medicoId: string, dia: string, tipo: TipoTurno) {
    return firstValueFrom(this.http.put<ResultadoSincronizacion & { horasMes: number }>(`${API}/citas/admin/medicos/${medicoId}/turnos/${dia}`, { tipo }));
  }

  copiarMesAnterior(establecimientoId: string, especialidadId: string, mes: string) {
    return firstValueFrom(this.http.post<{ copiados: number; omitidos: { medico: string; dia: string; motivo: string }[]; citasAfectadas: number }>(
      `${API}/citas/admin/rol/copiar`, { establecimientoId, especialidadId, mes }));
  }

  registrarAusencia(medicoId: string, datos: { tipo: TipoAusencia; desde: string; hasta: string; motivo: string }) {
    return firstValueFrom(this.http.post<ResultadoSincronizacion & { ausencia: AusenciaMedico }>(`${API}/citas/admin/medicos/${medicoId}/ausencias`, datos));
  }

  anularAusencia(id: string) {
    return firstValueFrom(this.http.post<ResultadoSincronizacion>(`${API}/citas/admin/ausencias/${id}/anular`, {}));
  }

  registrarBloqueo(medicoId: string, datos: { dia: string; horaInicio: string; horaFin: string; motivo: string }) {
    return firstValueFrom(this.http.post<ResultadoSincronizacion & { bloqueo: BloqueoMedico }>(`${API}/citas/admin/medicos/${medicoId}/bloqueos`, datos));
  }

  anularBloqueo(id: string) {
    return firstValueFrom(this.http.post<ResultadoSincronizacion>(`${API}/citas/admin/bloqueos/${id}/anular`, {}));
  }
}
