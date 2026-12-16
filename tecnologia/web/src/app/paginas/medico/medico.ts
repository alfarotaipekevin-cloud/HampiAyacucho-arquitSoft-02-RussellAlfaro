import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BarraPortal } from '../../componentes/barra-portal';
import { mensajeDeError } from '../../nucleo/api';
import { diaLargo, hora, partesDelDia } from '../../nucleo/formato';
import { MedicoService } from '../../nucleo/medico.service';
import {
  AgendaMedico, CitaAgendaMedico, Diagnostico, EstadoAgendaMedico, FichaAtencion, RolDelMedico, SignosVitales, TipoAusencia, TipoTurno,
} from '../../nucleo/modelos';

const hoyLima = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
const moverDia = (dia: string, n: number) => {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const ESTADOS_MEDICO: Record<EstadoAgendaMedico, string> = {
  POR_LLEGAR: 'Por llegar', EN_ESPERA: 'En sala de espera', ATENDIDA: 'Atendido', NO_ASISTIO: 'No se presentó', NO_LLEGO: 'No llegó',
};
const NOMBRES_TURNO: Record<TipoTurno, string> = { M: 'Mañana', T: 'Tarde', GD: 'Guardia diurna', GN: 'Guardia nocturna', L: 'Libre' };
const NOMBRES_AUSENCIA: Record<TipoAusencia, string> = { VACACIONES: 'Vacaciones', LICENCIA: 'Licencia', CAPACITACION: 'Capacitación', OTRO: 'Ausencia' };

type Campo = { clave: keyof SignosVitales; nombre: string; unidad: string; paso: string };
const CAMPOS_SIGNOS: Campo[] = [
  { clave: 'presionSistolica', nombre: 'Presión sistólica', unidad: 'mmHg', paso: '1' },
  { clave: 'presionDiastolica', nombre: 'Presión diastólica', unidad: 'mmHg', paso: '1' },
  { clave: 'frecuenciaCardiaca', nombre: 'Frec. cardiaca', unidad: 'lpm', paso: '1' },
  { clave: 'temperatura', nombre: 'Temperatura', unidad: '°C', paso: '0.1' },
  { clave: 'saturacion', nombre: 'Saturación O₂', unidad: '%', paso: '1' },
  { clave: 'pesoKg', nombre: 'Peso', unidad: 'kg', paso: '0.1' },
  { clave: 'tallaCm', nombre: 'Talla', unidad: 'cm', paso: '1' },
];

/**
 * Spec 013 · "Mi agenda del día" del rol MÉDICO: su turno, sus pacientes por hora,
 * el registro de la atención (signos, motivo, CIE-10, indicaciones) con el historial del paciente y su rol del mes.
 */
@Component({
  selector: 'app-agenda-medico',
  imports: [BarraPortal, FormsModule],
  templateUrl: './medico.html',
  styleUrl: './medico.css',
})
export class AgendaMedicoPagina {
  private readonly api = inject(MedicoService);

  protected readonly hora = hora;
  protected readonly diaLargo = diaLargo;
  protected readonly partesDelDia = partesDelDia;
  protected readonly estados = ESTADOS_MEDICO;
  protected readonly nombresTurno = NOMBRES_TURNO;
  protected readonly nombresAusencia = NOMBRES_AUSENCIA;
  protected readonly camposSignos = CAMPOS_SIGNOS;
  protected readonly controles = [7, 15, 30, 60, 90];
  protected readonly semana = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

  protected readonly hoy = hoyLima();
  protected readonly dia = signal(this.hoy);
  protected readonly dias = Array.from({ length: 9 }, (_, i) => moverDia(this.hoy, i - 1));
  protected readonly agenda = signal<AgendaMedico | null>(null);
  protected readonly rol = signal<RolDelMedico | null>(null);
  protected readonly cargando = signal(true);
  protected readonly ocupado = signal('');
  protected readonly error = signal('');
  protected readonly aviso = signal('');

  // Panel de atención
  protected readonly ficha = signal<FichaAtencion | null>(null);
  protected readonly errorFicha = signal('');
  protected readonly guardando = signal(false);
  protected readonly elegidos = signal<Diagnostico[]>([]);
  protected readonly busqueda = signal('');
  protected motivo = '';
  protected indicaciones = '';
  protected proximoControl: number | null = null;
  protected signos: SignosVitales = {};

  protected readonly sugerencias = computed(() => {
    const q = this.busqueda().trim().toLowerCase();
    const ya = new Set(this.elegidos().map((d) => d.codigo));
    const lista = (this.ficha()?.cie10 ?? []).filter((d) => !ya.has(d.codigo));
    return (q ? lista.filter((d) => d.codigo.toLowerCase().includes(q) || d.descripcion.toLowerCase().includes(q)) : lista).slice(0, 8);
  });
  /** El mes en cuadrícula, con huecos al inicio para que el lunes quede en la primera columna. */
  protected readonly celdasRol = computed((): (RolDelMedico['dias'][number] | null)[] => {
    const r = this.rol();
    if (!r) return [];
    const primero = new Date(`${r.dias[0].dia}T12:00:00Z`).getUTCDay();
    return [...Array<null>((primero + 6) % 7).fill(null), ...r.dias];
  });

  constructor() {
    void this.cargar();
    this.api.rol(this.hoy.slice(0, 7)).then((r) => this.rol.set(r)).catch(() => undefined);
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.agenda.set(await this.api.agenda(this.dia()));
      this.error.set('');
    } catch (e) {
      this.error.set(mensajeDeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  protected elegirDia(dia: string): void {
    this.dia.set(dia);
    this.aviso.set('');
    void this.cargar();
  }

  protected rotuloDia(dia: string): string {
    if (dia === this.hoy) return 'Hoy';
    if (dia === moverDia(this.hoy, 1)) return 'Mañana';
    if (dia === moverDia(this.hoy, -1)) return 'Ayer';
    return '';
  }

  protected iniciales(nombre: string): string {
    return nombre.replace(/^(Dra?\.)\s+/, '').split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  }

  protected async noAsistio(c: CitaAgendaMedico): Promise<void> {
    this.ocupado.set(c.citaId);
    try {
      await this.api.noAsistio(c.citaId);
      this.aviso.set(`${c.paciente} quedó como "no se presentó".`);
      await this.cargar();
    } catch (e) {
      this.error.set(mensajeDeError(e));
    } finally {
      this.ocupado.set('');
    }
  }

  // ===== Registro de la atención (RM-05 a RM-09) =====
  protected async abrirAtencion(c: CitaAgendaMedico): Promise<void> {
    this.ocupado.set(c.citaId);
    this.errorFicha.set('');
    try {
      const f = await this.api.fichaAtencion(c.citaId);
      const a = f.atencion;
      this.motivo = a?.motivo ?? '';
      this.indicaciones = a?.indicaciones ?? '';
      this.proximoControl = a?.proximoControlDias ?? null;
      this.signos = { ...(a?.signos ?? {}) };
      this.elegidos.set(a?.diagnosticos ?? []);
      this.busqueda.set('');
      this.ficha.set(f);
    } catch (e) {
      this.error.set(mensajeDeError(e));
    } finally {
      this.ocupado.set('');
    }
  }

  protected cerrarAtencion(): void {
    this.ficha.set(null);
  }

  protected elegirDiagnostico(d: Diagnostico): void {
    if (this.elegidos().length >= 3) return;
    this.elegidos.update((l) => [...l, d]);
    this.busqueda.set('');
  }

  protected quitarDiagnostico(codigo: string): void {
    this.elegidos.update((l) => l.filter((d) => d.codigo !== codigo));
  }

  protected calcularImc(): number | null {
    const { pesoKg, tallaCm } = this.signos;
    if (!pesoKg || !tallaCm) return null;
    return Math.round((pesoKg / (tallaCm / 100) ** 2) * 10) / 10;
  }

  protected async guardarAtencion(): Promise<void> {
    const f = this.ficha();
    if (!f) return;
    this.guardando.set(true);
    this.errorFicha.set('');
    const signos: SignosVitales = {};
    for (const { clave } of CAMPOS_SIGNOS) {
      const v = this.signos[clave];
      if (v !== null && v !== undefined && String(v) !== '') signos[clave] = Number(v);
    }
    try {
      await this.api.registrarAtencion(f.cita.citaId, {
        motivo: this.motivo.trim(),
        signos,
        diagnosticos: this.elegidos().map((d) => d.codigo),
        indicaciones: this.indicaciones.trim(),
        proximoControlDias: this.proximoControl ? Number(this.proximoControl) : null,
      });
      this.aviso.set(`Atención de ${f.cita.paciente} guardada. El paciente ya ve sus indicaciones en su ficha.`);
      this.ficha.set(null);
      await this.cargar();
    } catch (e) {
      this.errorFicha.set(mensajeDeError(e));
    } finally {
      this.guardando.set(false);
    }
  }
}
