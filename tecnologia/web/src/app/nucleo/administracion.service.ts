import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API } from './api';
import {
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
}
