import { Cache } from '../../../shared/dominio/cache';
import { diaEnLima, inicioDelDiaEnLima, sumarDias } from '../../../shared/dominio/fecha-lima';
import { Cita } from '../dominio/cita';
import { Cupo, DatosCupo } from '../dominio/cupo';
import { DIAS_DE_CUPOS, Programacion } from '../dominio/programacion';
import { RepositorioCitas, RepositorioCupos, RepositorioProgramaciones, RepositorioTurnos } from '../dominio/repositorios';
import { Medico } from '../dominio/medico';
import { Ausencia, Bloqueo, Turno } from '../dominio/turnos';

/**
 * ADR-004 · Estrategia de caché para la consulta de disponibilidad (EQ-01).
 *
 * Patrón cache-aside con dos decoradores (patrón Decorator, SOLID-O):
 *  - CuposConCacheRepository guarda en caché los cupos libres de un DÍA completo
 *    (clave cupos:{especialidad}:{establecimiento}:{AAAA-MM-DD}) y filtra en memoria
 *    el rango pedido. Así la clave no depende de la hora exacta de la consulta.
 *  - CitasConInvalidacionRepository borra la clave del día cuando se reserva o cancela
 *    una cita, para que nadie vea un cupo ocupado como libre (RN-01).
 * Si la caché falla, se lee de la base de datos (degradación controlada, EQ-02).
 * La reserva sigue siendo atómica en la base de datos (RN-11): un dato viejo en caché
 * como mucho termina en 409 CUPO_NO_DISPONIBLE, nunca en una doble reserva.
 */
export const TTL_CUPOS_SEGUNDOS = 60;

export const claveCuposDelDia = (especialidadId: string, establecimientoId: string, dia: string) =>
  `cupos:${especialidadId}:${establecimientoId}:${dia}`;

type CupoEnCache = Omit<DatosCupo, 'fechaHora'> & { fechaHora: string };

export class CuposConCacheRepository implements RepositorioCupos {
  constructor(
    private readonly interno: RepositorioCupos,
    private readonly cache: Cache,
    private readonly ttlSegundos = TTL_CUPOS_SEGUNDOS,
  ) {}

  /** Se usa al reservar: siempre va a la base de datos para leer el estado real. */
  buscarPorId(id: string) {
    return this.interno.buscarPorId(id);
  }

  async disponibles(especialidadId: string, establecimientoId: string, desde: Date, hasta: Date): Promise<Cupo[]> {
    const dias: string[] = [];
    for (let d = diaEnLima(desde); inicioDelDiaEnLima(d) < hasta; d = diaEnLima(sumarDias(inicioDelDiaEnLima(d), 1))) dias.push(d);

    const claves = dias.map((dia) => claveCuposDelDia(especialidadId, establecimientoId, dia));
    const enCache = await Promise.all(claves.map((clave) => this.leer(clave)));
    const porDia = new Map<string, DatosCupo[]>();
    enCache.forEach((valor, i) => {
      if (valor) porDia.set(dias[i], valor.map((c) => ({ ...c, fechaHora: new Date(c.fechaHora) })));
    });

    // Días que faltan (MISS): UNA sola consulta a PostgreSQL para todo el tramo, y se guarda cada día por separado.
    const faltan = dias.filter((dia) => !porDia.has(dia));
    if (faltan.length) {
      const inicio = inicioDelDiaEnLima(faltan[0]);
      const fin = sumarDias(inicioDelDiaEnLima(faltan[faltan.length - 1]), 1);
      // (inicio - 1 ms, fin): incluye un cupo que empiece justo a las 00:00.
      const cupos = await this.interno.disponibles(especialidadId, establecimientoId, new Date(inicio.getTime() - 1), fin);
      for (const dia of faltan) porDia.set(dia, []);
      for (const c of cupos) porDia.get(diaEnLima(c.fechaHora))?.push(c.instantanea());
      await Promise.all(faltan.map((dia) => this.escribir(
        claveCuposDelDia(especialidadId, establecimientoId, dia),
        porDia.get(dia)!.map((c) => ({ ...c, fechaHora: c.fechaHora.toISOString() })),
      )));
    }

    return dias.flatMap((dia) => porDia.get(dia)!)
      .filter((c) => c.fechaHora > desde && c.fechaHora < hasta)
      .map((c) => new Cupo(c));
  }

  private async leer(clave: string) {
    try {
      return await this.cache.obtener<CupoEnCache[]>(clave);
    } catch {
      return null;
    }
  }

  private async escribir(clave: string, valor: CupoEnCache[]) {
    try {
      await this.cache.guardar(clave, valor, this.ttlSegundos);
    } catch {
      // Sin caché la respuesta sigue siendo correcta; solo es más lenta.
    }
  }
}

export class CitasConInvalidacionRepository implements RepositorioCitas {
  constructor(private readonly interno: RepositorioCitas, private readonly cache: Cache) {}

  contarReservadas(pacienteId: string) {
    return this.interno.contarReservadas(pacienteId);
  }
  existeReservadaEnEspecialidadYDia(pacienteId: string, especialidadId: string, dia: string) {
    return this.interno.existeReservadaEnEspecialidadYDia(pacienteId, especialidadId, dia);
  }
  buscarPorId(id: string) {
    return this.interno.buscarPorId(id);
  }
  delPaciente(pacienteId: string) {
    return this.interno.delPaciente(pacienteId);
  }
  buscarPorCodigo(codigo: string) {
    return this.interno.buscarPorCodigo(codigo);
  }
  delDia(establecimientoId: string, especialidadId: string, dia: string) {
    return this.interno.delDia(establecimientoId, especialidadId, dia);
  }
  delMedico(medicoId: string, dia: string) {
    return this.interno.delMedico(medicoId, dia);
  }

  async guardarReserva(cita: Cita) {
    try {
      await this.interno.guardarReserva(cita);
    } finally {
      // También si perdió la carrera (409): la caché tenía el cupo como libre y ya no lo está.
      await this.invalidar(cita);
    }
  }

  async actualizar(cita: Cita) {
    await this.interno.actualizar(cita);
    await this.invalidar(cita); // cancelar libera el cupo
  }

  /** Spec 008: cambian dos cupos (el nuevo se ocupa y el anterior se libera), quizá de días distintos. */
  async reprogramar(cita: Cita, cupoAnterior: Cupo) {
    try {
      await this.interno.reprogramar(cita, cupoAnterior);
    } finally {
      await this.invalidar(cita, diaEnLima(cupoAnterior.fechaHora));
    }
  }

  private async invalidar(cita: Cita, otroDia?: string) {
    const { especialidadId, establecimientoId, fechaHora } = cita.cupo;
    const dias = new Set([diaEnLima(fechaHora), ...(otroDia ? [otroDia] : [])]);
    try {
      await Promise.all([...dias].map((dia) => this.cache.borrar(claveCuposDelDia(especialidadId, establecimientoId, dia))));
    } catch {
      // Si Redis está caído, el TTL corto limita el tiempo que un dato puede quedar viejo.
    }
  }
}

/** Spec 010 · RAD-09: al cambiar un horario se borran de la caché los 31 días de cupos de ese servicio. */
export class ProgramacionesConInvalidacionRepository implements RepositorioProgramaciones {
  constructor(private readonly interno: RepositorioProgramaciones, private readonly cache: Cache) {}

  listar(establecimientoId?: string) {
    return this.interno.listar(establecimientoId);
  }
  buscarPorId(id: string) {
    return this.interno.buscarPorId(id);
  }
  uso(ids: string[], ahora: Date) {
    return this.interno.uso(ids, ahora);
  }

  async guardar(programacion: Programacion, ahora: Date) {
    const uso = await this.interno.guardar(programacion, ahora);
    const claves = Array.from({ length: DIAS_DE_CUPOS }, (_, i) =>
      claveCuposDelDia(programacion.especialidadId, programacion.establecimientoId, diaEnLima(sumarDias(ahora, i))));
    try {
      await this.cache.borrar(...claves);
    } catch {
      // Si Redis está caído, el TTL corto limita el tiempo que un dato puede quedar viejo.
    }
    return uso;
  }
}

/**
 * Spec 012 · RT-11: al cambiar el rol, una ausencia o un bloqueo se borran de la caché los días
 * sincronizados de ese servicio (patrón Decorator, ADR-004). Lo demás pasa tal cual.
 */
export class TurnosConInvalidacionRepository implements RepositorioTurnos {
  constructor(private readonly interno: RepositorioTurnos, private readonly cache: Cache) {}

  medicos(filtro?: { establecimientoId?: string; especialidadId?: string }) { return this.interno.medicos(filtro); }
  medico(id: string) { return this.interno.medico(id); }
  medicoPorDni(dni: string) { return this.interno.medicoPorDni(dni); }
  medicoPorCmp(cmp: string) { return this.interno.medicoPorCmp(cmp); }
  guardarMedico(medico: Medico) { return this.interno.guardarMedico(medico); }
  turnos(ids: string[], desde: string, hasta: string) { return this.interno.turnos(ids, desde, hasta); }
  guardarTurnos(turnos: Turno[]) { return this.interno.guardarTurnos(turnos); }
  ausencias(ids: string[]) { return this.interno.ausencias(ids); }
  ausencia(id: string) { return this.interno.ausencia(id); }
  guardarAusencia(a: Ausencia) { return this.interno.guardarAusencia(a); }
  bloqueos(ids: string[], desde: string, hasta: string) { return this.interno.bloqueos(ids, desde, hasta); }
  bloqueo(id: string) { return this.interno.bloqueo(id); }
  guardarBloqueo(b: Bloqueo) { return this.interno.guardarBloqueo(b); }

  async sincronizarCupos(medico: Medico, dias: string[], deseados: DatosCupo[], ahora: Date) {
    const r = await this.interno.sincronizarCupos(medico, dias, deseados, ahora);
    try {
      if (dias.length) await this.cache.borrar(...dias.map((dia) => claveCuposDelDia(medico.especialidadId, medico.establecimientoId, dia)));
    } catch {
      // Si Redis está caído, el TTL corto limita el tiempo que un dato puede quedar viejo.
    }
    return r;
  }
}
