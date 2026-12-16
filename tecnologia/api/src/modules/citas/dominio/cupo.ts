import { ReglaNegocioError } from '../../../shared/dominio/errores';
import type { CanalCupo } from './turnos';

/** ANULADO (spec 010 · RAD-09): el horario cambió y el cupo ya no se ofrece. */
export type EstadoCupo = 'DISPONIBLE' | 'OCUPADO' | 'ANULADO';

export interface DatosCupo {
  id: string;
  /** Spec 010: programación (horario del médico) de la que salió el cupo. */
  programacionId?: string;
  establecimientoId: string;
  especialidadId: string;
  consultorio: string;
  medico: string;
  fechaHora: Date;
  duracionMin: number;
  estado: EstadoCupo;
  /** Spec 012: médico del rol de turnos del que salió el cupo (null si salió de un horario fijo). */
  medicoId?: string | null;
  /** Spec 012 · RT-10: dónde se ofrece el cupo. Sin valor = WEB. */
  canal?: CanalCupo;
  /** Spec 012 · RT-12: el médico ya no atiende a esa hora; si se libera, queda ANULADO. */
  suspendido?: boolean;
}

/** Entidad: horario de atención de una especialidad en un establecimiento. */
export class Cupo {
  constructor(private datos: DatosCupo) {}

  get id() { return this.datos.id; }
  get establecimientoId() { return this.datos.establecimientoId; }
  get especialidadId() { return this.datos.especialidadId; }
  get consultorio() { return this.datos.consultorio; }
  get medico() { return this.datos.medico; }
  get fechaHora() { return this.datos.fechaHora; }
  get medicoId() { return this.datos.medicoId ?? null; }
  get canal(): CanalCupo { return this.datos.canal ?? 'WEB'; }
  get suspendido() { return this.datos.suspendido ?? false; }

  estaDisponible(): boolean {
    return this.datos.estado === 'DISPONIBLE';
  }

  /** RN-01: solo se ocupa un cupo disponible. */
  ocupar(): void {
    if (!this.estaDisponible()) {
      throw new ReglaNegocioError('CUPO_NO_DISPONIBLE', 'RN-01: el cupo ya no está disponible');
    }
    this.datos.estado = 'OCUPADO';
  }

  /** Spec 012 · RT-12: un cupo suspendido (el médico ya no atiende) no vuelve a ofrecerse. */
  liberar(): void {
    this.datos.estado = this.suspendido ? 'ANULADO' : 'DISPONIBLE';
  }

  instantanea(): DatosCupo {
    return { ...this.datos };
  }
}
