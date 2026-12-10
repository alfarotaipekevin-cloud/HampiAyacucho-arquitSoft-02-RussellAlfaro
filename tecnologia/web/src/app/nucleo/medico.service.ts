import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API } from './api';
import { AgendaMedico, AtencionRegistrada, CitaAgendaMedico, FichaAtencion, NuevaAtencion, RolDelMedico } from './modelos';

/** Spec 013 · llamadas del rol MÉDICO: agenda, rol del mes y registro de la atención. */
@Injectable({ providedIn: 'root' })
export class MedicoService {
  private readonly http = inject(HttpClient);

  agenda(fecha?: string) {
    return firstValueFrom(this.http.get<AgendaMedico>(`${API}/citas/medico/agenda`, { params: fecha ? { fecha } : {} }));
  }

  rol(mes: string) {
    return firstValueFrom(this.http.get<RolDelMedico>(`${API}/citas/medico/rol`, { params: { mes } }));
  }

  fichaAtencion(citaId: string) {
    return firstValueFrom(this.http.get<FichaAtencion>(`${API}/citas/medico/citas/${citaId}/atencion`));
  }

  registrarAtencion(citaId: string, datos: NuevaAtencion) {
    return firstValueFrom(this.http.put<{ cita: CitaAgendaMedico; atencion: AtencionRegistrada }>(`${API}/citas/medico/citas/${citaId}/atencion`, datos));
  }

  noAsistio(citaId: string) {
    return firstValueFrom(this.http.post<CitaAgendaMedico>(`${API}/citas/medico/citas/${citaId}/no-asistio`, {}));
  }
}
