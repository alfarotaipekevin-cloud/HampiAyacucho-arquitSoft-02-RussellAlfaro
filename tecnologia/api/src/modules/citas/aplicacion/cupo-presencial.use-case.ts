import { Dni } from '../../../shared/dominio/dni';
import { DatosInvalidosError, ErrorAplicacion, NoEncontradoError } from '../../../shared/dominio/errores';
import { diaEnLima, esDiaValido, formatoLima, inicioDelDiaEnLima, sumarDias } from '../../../shared/dominio/fecha-lima';
import { Reloj } from '../../../shared/dominio/reloj';
import { RepositorioCatalogo, RepositorioCupos, RepositorioPersonal } from '../dominio/repositorios';
import { DirectorioPacientes } from '../dominio/servicios-externos';
import { CANALES } from '../dominio/turnos';
import { DIAS_AGENDA } from './admision.use-case';
import { ReservarCitaUseCase } from './reservar-cita.use-case';

/**
 * Spec 012 · RT-15: cupos de ventanilla. El personal de admisión entrega un cupo (de cualquier canal)
 * a un paciente que llega sin haber reservado por internet. El paciente necesita una cuenta en Hampi
 * (la crea él mismo o la ventanilla lo ayuda); así recibe su SMS y su ficha con QR como cualquier otro.
 */
export class CupoPresencialUseCase {
  constructor(
    private readonly cupos: RepositorioCupos,
    private readonly catalogo: RepositorioCatalogo,
    private readonly personal: RepositorioPersonal,
    private readonly pacientes: DirectorioPacientes,
    private readonly reservar: ReservarCitaUseCase,
    private readonly reloj: Reloj,
  ) {}

  private async establecimientoDe(dniPersonal: string) {
    const id = await this.personal.establecimientoDe(dniPersonal);
    if (!id) throw new ErrorAplicacion('PROHIBIDO', 'SIN_ESTABLECIMIENTO', 'Tu cuenta no está asignada a un establecimiento');
    return id;
  }

  /** Cupos libres de un día (hoy a 7 días) del servicio, con su canal. */
  async libres(dniPersonal: string, especialidadId: unknown, fecha?: unknown) {
    const establecimientoId = await this.establecimientoDe(dniPersonal);
    if (typeof especialidadId !== 'string' || !especialidadId) throw new DatosInvalidosError('Elige un servicio', 'ESPECIALIDAD_REQUERIDA');
    const atiende = (await this.catalogo.especialidadesDelEstablecimiento(establecimientoId)).some((e) => e.id === especialidadId);
    if (!atiende) throw new NoEncontradoError('SERVICIO_NO_EXISTE', 'Tu establecimiento no atiende ese servicio');
    const ahora = this.reloj.ahora();
    const hoy = diaEnLima(ahora);
    const dia = fecha === undefined || fecha === '' ? hoy : fecha;
    if (!esDiaValido(dia)) throw new DatosInvalidosError('La fecha debe tener el formato AAAA-MM-DD');
    if (dia < hoy || dia > diaEnLima(sumarDias(ahora, DIAS_AGENDA))) {
      throw new DatosInvalidosError(`Solo puedes dar cupos de hoy y de los próximos ${DIAS_AGENDA} días`, 'FECHA_FUERA_DE_RANGO');
    }
    const inicio = inicioDelDiaEnLima(dia);
    const lista = await this.cupos.disponibles(especialidadId, establecimientoId, inicio > ahora ? inicio : ahora, sumarDias(inicio, 1));
    return {
      fecha: dia,
      porCanal: Object.fromEntries(CANALES.map((canal) => [canal, lista.filter((c) => c.canal === canal).length])),
      cupos: lista.map((c) => ({ id: c.id, fechaHora: formatoLima(c.fechaHora), consultorio: c.consultorio, medico: c.medico, canal: c.canal })),
    };
  }

  /** Busca la cuenta del paciente por DNI y le reserva el cupo como si lo hubiera hecho él (mismas reglas RN-01 a RN-14). */
  async asignar(dniPersonal: string, cuerpo: Record<string, unknown>) {
    const establecimientoId = await this.establecimientoDe(dniPersonal);
    const dni = new Dni(cuerpo.dni).valor;
    if (typeof cuerpo.cupoId !== 'string' || !cuerpo.cupoId) throw new DatosInvalidosError('cupoId es obligatorio');
    const cupo = await this.cupos.buscarPorId(cuerpo.cupoId);
    if (!cupo || cupo.establecimientoId !== establecimientoId) throw new NoEncontradoError('CUPO_NO_EXISTE', 'El cupo solicitado no existe');
    const paciente = await this.pacientes.buscarPorDni(dni);
    if (!paciente) {
      throw new NoEncontradoError('PACIENTE_SIN_CUENTA', 'Ese DNI no tiene cuenta de paciente en Hampi: ayúdalo a crearla desde "Crear cuenta"');
    }
    return this.reservar.ejecutar({ pacienteId: paciente.id, dni, cupoId: cupo.id }, CANALES);
  }
}
