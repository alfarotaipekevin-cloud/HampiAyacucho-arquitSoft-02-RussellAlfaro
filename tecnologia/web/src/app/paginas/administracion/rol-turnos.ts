import { Component, ElementRef, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdministracionService } from '../../nucleo/administracion.service';
import { mensajeDeError } from '../../nucleo/api';
import { diaLargo } from '../../nucleo/formato';
import {
  CatalogoAdmin, DefinicionesTurnos, MedicoAdmin, ResultadoSincronizacion, RolMensual, TipoAusencia, TipoTurno,
} from '../../nucleo/modelos';

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const NOMBRES_AUSENCIA: Record<TipoAusencia, string> = {
  VACACIONES: 'Vacaciones', LICENCIA: 'Licencia', CAPACITACION: 'Capacitación', OTRO: 'Otra ausencia',
};
const CORTOS_AUSENCIA: Record<TipoAusencia, string> = { VACACIONES: 'VAC', LICENCIA: 'LIC', CAPACITACION: 'CAP', OTRO: 'AUS' };
const hoyLima = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
const moverMes = (mes: string, n: number) => {
  const d = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};

type PanelMedico = { medico: MedicoAdmin | null };

/**
 * Spec 012 · Rol de turnos mensual (pestaña del panel de administración).
 * El administrador elige un "pincel" (M, T, GD, GN o L) y pinta los días de cada médico;
 * cada cambio rehace los cupos de ese día y avisa a los pacientes afectados.
 */
@Component({
  selector: 'app-rol-turnos',
  imports: [FormsModule],
  templateUrl: './rol-turnos.html',
  styleUrl: './rol-turnos.css',
})
export class RolTurnos {
  private readonly api = inject(AdministracionService);
  private readonly scroll = viewChild<ElementRef<HTMLElement>>('rolScroll');
  readonly catalogo = input.required<CatalogoAdmin>();

  protected readonly nombresAusencia = NOMBRES_AUSENCIA;
  protected readonly cortosAusencia = CORTOS_AUSENCIA;
  protected readonly duraciones = [10, 15, 20, 30, 40];
  protected readonly diaLargo = diaLargo;

  protected readonly definiciones = signal<DefinicionesTurnos | null>(null);
  protected readonly establecimientoId = signal('hra');
  protected readonly especialidadId = signal('mg');
  protected readonly mes = signal(hoyLima().slice(0, 7));
  protected readonly rol = signal<RolMensual | null>(null);
  protected readonly pincel = signal<TipoTurno>('M');
  protected readonly cargando = signal(false);
  protected readonly ocupada = signal('');
  protected readonly error = signal('');
  protected readonly exito = signal('');
  protected readonly omitidos = signal<{ medico: string; dia: string; motivo: string }[]>([]);

  protected readonly panel = signal<PanelMedico | null>(null);
  protected readonly guardando = signal(false);
  protected readonly errorPanel = signal('');
  protected medicoForm: Partial<MedicoAdmin> = {};
  protected ausenciaForm = { tipo: 'VACACIONES' as TipoAusencia, desde: '', hasta: '', motivo: '' };
  protected bloqueoForm = { dia: '', horaInicio: '10:00', horaFin: '11:00', motivo: '' };

  protected readonly tituloMes = computed(() => `${MESES[Number(this.mes().slice(5, 7)) - 1]} ${this.mes().slice(0, 4)}`);
  protected readonly servicios = computed(() => this.catalogo().especialidades);
  protected readonly definicion = (tipo: TipoTurno) => this.definiciones()?.turnos.find((t) => t.tipo === tipo);
  protected readonly filaDelPanel = computed(() => {
    const id = this.panel()?.medico?.id;
    return id ? this.rol()?.medicos.find((m) => m.medico.id === id) ?? null : null;
  });
  protected readonly resumenMes = computed(() => {
    const r = this.rol();
    if (!r) return { consulta: 0, guardias: 0, ausencias: 0 };
    let consulta = 0, guardias = 0, ausencias = 0;
    for (const m of r.medicos) {
      for (const t of Object.values(m.turnos)) {
        if (t === 'M' || t === 'T') consulta++;
        if (t === 'GD' || t === 'GN') guardias++;
      }
      ausencias += Object.keys(m.ausente).length;
    }
    return { consulta, guardias, ausencias };
  });

  constructor() {
    this.api.definicionesTurnos().then((d) => this.definiciones.set(d)).catch((e) => this.error.set(mensajeDeError(e)));
    effect(() => {
      this.establecimientoId();
      this.especialidadId();
      this.mes();
      void this.cargar();
    });
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.rol.set(await this.api.rol(this.establecimientoId(), this.especialidadId(), this.mes()));
      setTimeout(() => this.mostrarHoy());
    } catch (e) {
      this.error.set(mensajeDeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  /** En celular el mes no entra entero: se desliza hasta hoy para no empezar en días pasados. */
  private mostrarHoy(): void {
    const caja = this.scroll()?.nativeElement;
    const hoy = caja?.querySelector<HTMLElement>('th.hoy');
    const fija = caja?.querySelector<HTMLElement>('thead .col-medico');
    if (caja && hoy && fija) caja.scrollLeft = Math.max(0, hoy.offsetLeft - fija.offsetWidth - 4);
  }

  protected cambiarMes(n: number): void {
    this.mes.set(moverMes(this.mes(), n));
  }

  protected porcentajeHoras(horas: number): number {
    return Math.min(100, Math.round((horas / (this.definiciones()?.topeHorasMes ?? 150)) * 100));
  }

  private avisar(mensaje: string): void {
    this.error.set('');
    this.exito.set(mensaje);
    setTimeout(() => this.exito() === mensaje && this.exito.set(''), 6000);
  }

  private textoSincronizacion(r: ResultadoSincronizacion): string {
    const partes: string[] = [];
    if (r.cuposOfrecidos) partes.push(`${r.cuposOfrecidos} cupos ofrecidos`);
    if (r.cuposAnulados) partes.push(`${r.cuposAnulados} cupos cerrados`);
    if (r.citasAfectadas) partes.push(`${r.citasAfectadas} ${r.citasAfectadas === 1 ? 'cita queda' : 'citas quedan'} por reprogramar (${r.avisosEnviados} SMS enviados)`);
    if (r.citasRestablecidas) partes.push(`${r.citasRestablecidas} ${r.citasRestablecidas === 1 ? 'cita recupera' : 'citas recuperan'} su médico`);
    return partes.length ? partes.join(' · ') : 'sin cambios en los cupos';
  }

  /** Pinta el día con el pincel elegido (RT-02 a RT-07 los valida la API). */
  protected async pintar(fila: RolMensual['medicos'][number], dia: RolMensual['dias'][number]): Promise<void> {
    if (dia.pasado || this.ocupada()) return;
    const tipo = this.pincel();
    if (fila.turnos[dia.dia] === tipo || (!fila.turnos[dia.dia] && tipo === 'L')) return;
    const ausencia = fila.ausente[dia.dia];
    if (ausencia && tipo !== 'L') {
      this.error.set(`${fila.medico.nombres} tiene ${NOMBRES_AUSENCIA[ausencia].toLowerCase()} ese día.`);
      return;
    }
    const clave = `${fila.medico.id}|${dia.dia}`;
    this.ocupada.set(clave);
    try {
      const r = await this.api.asignarTurno(fila.medico.id, dia.dia, tipo);
      this.rol.update((rol) => rol && {
        ...rol,
        medicos: rol.medicos.map((m) => m.medico.id === fila.medico.id ? { ...m, horas: r.horasMes, turnos: { ...m.turnos, [dia.dia]: tipo } } : m),
      });
      this.avisar(`${fila.medico.nombres}, ${diaLargo(dia.dia)}: ${this.definicion(tipo)?.nombre ?? tipo} · ${this.textoSincronizacion(r)}.`);
    } catch (e) {
      this.exito.set('');
      this.error.set(mensajeDeError(e));
    } finally {
      this.ocupada.set('');
    }
  }

  protected async copiarMesAnterior(): Promise<void> {
    this.cargando.set(true);
    try {
      const r = await this.api.copiarMesAnterior(this.establecimientoId(), this.especialidadId(), this.mes());
      this.omitidos.set(r.omitidos);
      this.avisar(r.copiados ? `Se copiaron ${r.copiados} turnos del mes anterior en los días vacíos.` : 'No había días vacíos que copiar.');
      await this.cargar();
    } catch (e) {
      this.error.set(mensajeDeError(e));
      this.cargando.set(false);
    }
  }

  // ===== Panel del médico: datos, ausencias y bloqueos =====
  protected abrirMedico(medico: MedicoAdmin | null): void {
    this.errorPanel.set('');
    this.medicoForm = medico
      ? { ...medico }
      : { cmp: '', nombres: '', dni: '', consultorio: '', duracionMin: 20, establecimientoId: this.establecimientoId(), especialidadId: this.especialidadId() };
    const hoy = this.rol()?.hoy ?? hoyLima();
    this.ausenciaForm = { tipo: 'VACACIONES', desde: hoy, hasta: hoy, motivo: '' };
    this.bloqueoForm = { dia: hoy, horaInicio: '10:00', horaFin: '11:00', motivo: '' };
    this.panel.set({ medico });
  }

  protected cerrarPanel(): void {
    this.panel.set(null);
  }

  private async conPanel(accion: () => Promise<string>): Promise<void> {
    this.guardando.set(true);
    this.errorPanel.set('');
    try {
      const mensaje = await accion();
      await this.cargar();
      this.avisar(mensaje);
    } catch (e) {
      this.errorPanel.set(mensajeDeError(e));
    } finally {
      this.guardando.set(false);
    }
  }

  protected guardarMedico(): Promise<void> {
    const actual = this.panel()?.medico;
    const f = this.medicoForm;
    const datos = { cmp: f.cmp, nombres: f.nombres, dni: f.dni || null, consultorio: f.consultorio, duracionMin: Number(f.duracionMin) };
    return this.conPanel(async () => {
      if (actual) {
        const r = await this.api.cambiarMedico(actual.id, { ...datos, activo: f.activo });
        this.panel.set({ medico: r.medico });
        return `${r.medico.nombres} actualizado · ${this.textoSincronizacion(r)}.`;
      }
      const nuevo = await this.api.crearMedico({ ...datos, establecimientoId: f.establecimientoId, especialidadId: f.especialidadId });
      this.panel.set({ medico: nuevo });
      return `${nuevo.nombres} registrado. Ahora pinta sus turnos en el calendario.`;
    });
  }

  protected registrarAusencia(): Promise<void> {
    const medico = this.panel()!.medico!;
    return this.conPanel(async () => {
      const r = await this.api.registrarAusencia(medico.id, this.ausenciaForm);
      return `${NOMBRES_AUSENCIA[r.ausencia.tipo]} registrada para ${medico.nombres} · ${this.textoSincronizacion(r)}.`;
    });
  }

  protected anularAusencia(id: string): Promise<void> {
    return this.conPanel(async () => `Ausencia anulada · ${this.textoSincronizacion(await this.api.anularAusencia(id))}.`);
  }

  protected registrarBloqueo(): Promise<void> {
    const medico = this.panel()!.medico!;
    return this.conPanel(async () => {
      const r = await this.api.registrarBloqueo(medico.id, this.bloqueoForm);
      return `Agenda bloqueada de ${r.bloqueo.horaInicio} a ${r.bloqueo.horaFin} · ${this.textoSincronizacion(r)}.`;
    });
  }

  protected anularBloqueo(id: string): Promise<void> {
    return this.conPanel(async () => `Bloqueo anulado · ${this.textoSincronizacion(await this.api.anularBloqueo(id))}.`);
  }

  protected iniciales(nombre: string): string {
    return nombre.replace(/^(Dra?\.)\s+/, '').split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  }
}
