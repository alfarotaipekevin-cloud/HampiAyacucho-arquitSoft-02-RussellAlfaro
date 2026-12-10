import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API } from './api';
import { AgendaDia, CanalCupo, CitaAgenda, CupoPresencial, DiaAgenda, Ficha, InformeCitas, LecturaQr, ServiciosAdmision } from './modelos';

/** Llamadas de la recepción (spec 007, rol PERSONAL_SALUD). */
@Injectable({ providedIn: 'root' })
export class AdmisionService {
  private readonly http = inject(HttpClient);

  servicios() {
    return firstValueFrom(this.http.get<ServiciosAdmision>(`${API}/citas/admision/servicios`));
  }

  /** Sin fecha, la de hoy. Con fecha (RA-06), otro día de los próximos 7, solo para consultar. */
  agenda(especialidadId: string, fecha?: string) {
    return firstValueFrom(this.http.get<AgendaDia>(`${API}/citas/admision/agenda`, { params: fecha ? { especialidadId, fecha } : { especialidadId } }));
  }

  dias(especialidadId: string) {
    return firstValueFrom(this.http.get<DiaAgenda[]>(`${API}/citas/admision/dias`, { params: { especialidadId } }));
  }

  buscar(codigo: string) {
    return firstValueFrom(this.http.get<LecturaQr>(`${API}/citas/admision/codigo/${encodeURIComponent(codigo)}`));
  }

  registrarLlegada(citaId: string) {
    return firstValueFrom(this.http.post<CitaAgenda>(`${API}/citas/admision/${citaId}/llegada`, {}));
  }

  atender(citaId: string) {
    return firstValueFrom(this.http.post<CitaAgenda>(`${API}/citas/admision/${citaId}/atencion`, {}));
  }

  /** Spec 009 · informe de un servicio entre dos fechas (máximo 31 días). */
  informe(especialidadId: string, desde: string, hasta: string) {
    return firstValueFrom(this.http.get<InformeCitas>(`${API}/citas/admision/informe`, { params: { especialidadId, desde, hasta } }));
  }

  /** RI-06: el CSV se pide con el token, por eso se descarga como Blob y no con un enlace directo. */
  informeCsv(especialidadId: string, desde: string, hasta: string) {
    return firstValueFrom(this.http.get(`${API}/citas/admision/informe.csv`, { params: { especialidadId, desde, hasta }, responseType: 'blob' }));
  }

  /** Spec 012 · RT-15: cupos libres del día, con su canal, para darlos en ventanilla. */
  cuposPresenciales(especialidadId: string, fecha: string) {
    return firstValueFrom(this.http.get<{ fecha: string; porCanal: Record<CanalCupo, number>; cupos: CupoPresencial[] }>(
      `${API}/citas/admision/presencial`, { params: { especialidadId, fecha } }));
  }

  darCupoPresencial(dni: string, cupoId: string) {
    return firstValueFrom(this.http.post<Ficha>(`${API}/citas/admision/presencial`, { dni, cupoId }));
  }
}
