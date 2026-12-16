import { diaEnLima, sumarDias } from '../../../shared/dominio/fecha-lima';
import { Reloj } from '../../../shared/dominio/reloj';
import { Medico } from '../dominio/medico';
import { DIAS_DE_CUPOS } from '../dominio/programacion';
import { RepositorioTurnos, ResultadoSincronizacion } from '../dominio/repositorios';
import { planificarCupos } from '../dominio/turnos';

export const SIN_CAMBIOS: ResultadoSincronizacion = { ofrecidos: 0, anulados: 0, afectadas: [], restablecidas: 0 };

/**
 * Spec 012 · RT-11: convierte el rol de turnos en cupos. Solo materializa los días de la ventana
 * de reserva (hoy y 30 días más, RN-06); el resto del rol queda guardado y se materializa cuando
 * su día entra a la ventana (la semilla lo vuelve a correr al arrancar y cada 30 minutos).
 */
export class PlanificadorAgenda {
  constructor(private readonly repo: RepositorioTurnos, private readonly reloj: Reloj) {}

  ventana(): string[] {
    const ahora = this.reloj.ahora();
    return Array.from({ length: DIAS_DE_CUPOS }, (_, i) => diaEnLima(sumarDias(ahora, i)));
  }

  async sincronizar(medico: Medico, dias?: string[]): Promise<ResultadoSincronizacion> {
    const ventana = this.ventana();
    const pedidos = [...new Set((dias ?? ventana).filter((d) => ventana.includes(d)))].sort();
    if (!pedidos.length) return { ...SIN_CAMBIOS, afectadas: [] };
    const desde = pedidos[0];
    const hasta = pedidos[pedidos.length - 1];
    const [turnos, ausencias, bloqueos] = await Promise.all([
      this.repo.turnos([medico.id], desde, hasta), this.repo.ausencias([medico.id]), this.repo.bloqueos([medico.id], desde, hasta),
    ]);
    const ahora = this.reloj.ahora();
    const deseados = pedidos
      .flatMap((dia) => planificarCupos(medico, dia, turnos.find((t) => t.dia === dia)?.tipo, ausencias, bloqueos))
      .filter((c) => c.fechaHora > ahora);
    return this.repo.sincronizarCupos(medico, pedidos, deseados, ahora);
  }

  /** Todos los médicos, toda la ventana (al arrancar la API). */
  async sincronizarTodos(): Promise<number> {
    let ofrecidos = 0;
    for (const m of await this.repo.medicos()) ofrecidos += (await this.sincronizar(m)).ofrecidos;
    return ofrecidos;
  }
}
