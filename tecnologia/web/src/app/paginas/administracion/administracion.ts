import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { BarraPortal } from '../../componentes/barra-portal';
import { RolTurnos } from './rol-turnos';
import { AdministracionService } from '../../nucleo/administracion.service';
import { mensajeDeError } from '../../nucleo/api';
import { diaLargo } from '../../nucleo/formato';
import {
  CatalogoAdmin, DatosProgramacion, NuevaCuenta, Programacion, ResumenCitasAdmin, ResumenCuentas, Rol, UsuarioAdmin,
} from '../../nucleo/modelos';
import { SesionService } from '../../nucleo/sesion.service';

type Vista = 'resumen' | 'usuarios' | 'horarios' | 'turnos';

export const NOMBRES_ROL: Record<Rol, string> = {
  PACIENTE: 'Paciente',
  PERSONAL_SALUD: 'Personal de salud',
  ESPECIALISTA_GERESA: 'Especialista GERESA',
  ADMINISTRADOR: 'Administrador',
  MEDICO: 'Médico',
};
const ROLES: Rol[] = ['PACIENTE', 'MEDICO', 'PERSONAL_SALUD', 'ESPECIALISTA_GERESA', 'ADMINISTRADOR'];
const DIAS = [
  { n: 1, corto: 'L', nombre: 'Lunes' }, { n: 2, corto: 'M', nombre: 'Martes' }, { n: 3, corto: 'M', nombre: 'Miércoles' },
  { n: 4, corto: 'J', nombre: 'Jueves' }, { n: 5, corto: 'V', nombre: 'Viernes' }, { n: 6, corto: 'S', nombre: 'Sábado' },
  { n: 7, corto: 'D', nombre: 'Domingo' },
];
const DURACIONES = [10, 15, 20, 30, 40, 45, 60];

const cuentaVacia = (): NuevaCuenta => ({
  dni: '', nombres: '', apellidoPaterno: '', apellidoMaterno: '', celular: '', correo: '', rol: 'PERSONAL_SALUD', contrasena: '',
});
const horarioVacio = (): Required<Omit<DatosProgramacion, 'activa'>> => ({
  establecimientoId: '', especialidadId: '', medico: '', consultorio: '', dias: [1, 2, 3, 4, 5], horaInicio: '08:00', horaFin: '13:00', duracionMin: 20,
});
const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

/**
 * Spec 010 · Panel del ADMINISTRADOR: resumen del sistema, cuentas de usuario,
 * establecimiento del personal y médicos y horarios (que generan los cupos).
 */
@Component({
  selector: 'app-administracion',
  imports: [BarraPortal, FormsModule, RolTurnos],
  templateUrl: './administracion.html',
})
export class Administracion {
  private readonly api = inject(AdministracionService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly yo = inject(SesionService).usuario;

  protected readonly nombresRol = NOMBRES_ROL;
  protected readonly roles = ROLES;
  protected readonly diasSemana = DIAS;
  protected readonly duraciones = DURACIONES;
  protected readonly hoy = diaLargo(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date()));

  protected readonly vista = signal<Vista>('resumen');
  protected readonly error = signal('');
  protected readonly exito = signal('');
  protected readonly guardando = signal(false);

  // Resumen
  protected readonly cuentas = signal<ResumenCuentas | null>(null);
  protected readonly citas = signal<ResumenCitasAdmin | null>(null);
  protected readonly totalCuentas = computed(() => Object.values(this.cuentas()?.porRol ?? {}).reduce((a, b) => a + b, 0));

  // Catálogo (para nombres de establecimientos y formularios)
  protected readonly catalogo = signal<CatalogoAdmin>({ especialidades: [], establecimientos: [] });
  protected readonly asignaciones = signal(new Map<string, string>());

  // Usuarios
  protected buscar = '';
  protected filtroRol: Rol | '' = '';
  protected readonly usuarios = signal<UsuarioAdmin[]>([]);
  protected readonly totalUsuarios = signal(0);
  protected readonly cargandoUsuarios = signal(false);
  protected readonly seleccionado = signal<UsuarioAdmin | null>(null);
  protected rolElegido: Rol = 'PACIENTE';
  protected establecimientoElegido = '';
  protected nuevaContrasena = '';
  protected readonly creandoCuenta = signal(false);
  protected cuenta = cuentaVacia();
  protected establecimientoCuenta = '';
  private temporizador?: ReturnType<typeof setTimeout>;

  // Horarios
  protected readonly programaciones = signal<Programacion[]>([]);
  protected readonly filtroEstablecimiento = signal('');
  protected readonly editando = signal<Programacion | 'nuevo' | null>(null);
  protected horario = horarioVacio();
  protected readonly gruposHorarios = computed(() => {
    const filtro = this.filtroEstablecimiento();
    const grupos = new Map<string, { id: string; nombre: string; horarios: Programacion[] }>();
    for (const p of this.programaciones()) {
      if (filtro && p.establecimiento.id !== filtro) continue;
      const g = grupos.get(p.establecimiento.id) ?? { id: p.establecimiento.id, nombre: p.establecimiento.nombre, horarios: [] };
      g.horarios.push(p);
      grupos.set(p.establecimiento.id, g);
    }
    return [...grupos.values()];
  });

  constructor() {
    const pedida = this.ruta.snapshot.queryParamMap.get('vista') as Vista | null;
    if (pedida && ['resumen', 'usuarios', 'horarios', 'turnos'].includes(pedida)) this.vista.set(pedida);
    this.iniciar();
  }

  private async iniciar(): Promise<void> {
    try {
      const [catalogo, personal] = await Promise.all([this.api.catalogo(), this.api.personal()]);
      this.catalogo.set(catalogo);
      this.asignaciones.set(new Map(personal.map((p) => [p.dni, p.establecimientoId])));
    } catch (e) {
      this.error.set(mensajeDeError(e));
    }
    await Promise.all([this.cargarResumen(), this.cargarUsuarios(), this.cargarHorarios()]);
  }

  protected elegirVista(v: Vista): void {
    this.vista.set(v);
    this.router.navigate([], { queryParams: { vista: v === 'resumen' ? null : v }, replaceUrl: true });
  }

  protected nombreEstablecimiento(id: string | undefined): string {
    return this.catalogo().establecimientos.find((e) => e.id === id)?.nombreCorto ?? '';
  }

  private avisar(mensaje: string): void {
    this.error.set('');
    this.exito.set(mensaje);
    setTimeout(() => this.exito() === mensaje && this.exito.set(''), 5000);
  }

  // ===== Resumen =====
  private async cargarResumen(): Promise<void> {
    try {
      const [cuentas, citas] = await Promise.all([this.api.resumenCuentas(), this.api.resumenCitas()]);
      this.cuentas.set(cuentas);
      this.citas.set(citas);
    } catch (e) {
      this.error.set(mensajeDeError(e));
    }
  }

  protected parteHoy(clave: 'atendidas' | 'enEspera' | 'porLlegar'): number {
    const h = this.citas()?.hoy;
    return h && h.citas ? (h[clave] / h.citas) * 100 : 0;
  }

  // ===== Usuarios =====
  protected buscarConPausa(): void {
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.cargarUsuarios(), 300);
  }

  protected async cargarUsuarios(): Promise<void> {
    this.cargandoUsuarios.set(true);
    try {
      const r = await this.api.usuarios(this.buscar, this.filtroRol);
      this.usuarios.set(r.usuarios);
      this.totalUsuarios.set(r.total);
    } catch (e) {
      this.error.set(mensajeDeError(e));
    } finally {
      this.cargandoUsuarios.set(false);
    }
  }

  protected iniciales(nombre: string): string {
    return nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
  }

  protected abrirUsuario(u: UsuarioAdmin): void {
    this.seleccionado.set(u);
    this.rolElegido = u.rol;
    this.establecimientoElegido = this.asignaciones().get(u.dni) ?? '';
    this.nuevaContrasena = '';
    this.error.set('');
  }

  protected cerrarPaneles(): void {
    this.seleccionado.set(null);
    this.creandoCuenta.set(false);
    this.editando.set(null);
  }

  private reemplazar(u: UsuarioAdmin): void {
    this.usuarios.update((lista) => lista.map((x) => (x.id === u.id ? u : x)));
    if (this.seleccionado()?.id === u.id) this.seleccionado.set(u);
  }

  private async accion(fn: () => Promise<void>): Promise<void> {
    this.guardando.set(true);
    this.error.set('');
    try {
      await fn();
    } catch (e) {
      this.error.set(mensajeDeError(e));
    } finally {
      this.guardando.set(false);
    }
  }

  protected guardarRol(): Promise<void> {
    const u = this.seleccionado()!;
    return this.accion(async () => {
      const r = await this.api.cambiarUsuario(u.id, { rol: this.rolElegido });
      this.reemplazar(r);
      this.avisar(`${r.nombreCompleto} ahora es ${NOMBRES_ROL[r.rol]}.`);
      this.cargarResumen();
    });
  }

  protected guardarEstablecimiento(): Promise<void> {
    const u = this.seleccionado()!;
    return this.accion(async () => {
      const r = await this.api.asignarEstablecimiento(u.dni, this.establecimientoElegido || null);
      this.asignaciones.update((m) => {
        const copia = new Map(m);
        if (r.establecimientoId) copia.set(r.dni, r.establecimientoId);
        else copia.delete(r.dni);
        return copia;
      });
      this.avisar(r.establecimientoId ? `${u.nombreCompleto} trabaja ahora en ${this.nombreEstablecimiento(r.establecimientoId)}.` : `Se quitó el establecimiento de ${u.nombreCompleto}.`);
    });
  }

  protected cambiarActivo(): Promise<void> {
    const u = this.seleccionado()!;
    return this.accion(async () => {
      const r = await this.api.cambiarUsuario(u.id, { activo: !u.activo });
      this.reemplazar(r);
      this.avisar(r.activo ? `La cuenta de ${r.nombreCompleto} está activa otra vez.` : `La cuenta de ${r.nombreCompleto} quedó desactivada.`);
      this.cargarResumen();
    });
  }

  protected desbloquear(): Promise<void> {
    const u = this.seleccionado()!;
    return this.accion(async () => {
      this.reemplazar(await this.api.desbloquear(u.id));
      this.avisar(`La cuenta de ${u.nombreCompleto} ya no está bloqueada.`);
      this.cargarResumen();
    });
  }

  protected restablecer(): Promise<void> {
    const u = this.seleccionado()!;
    return this.accion(async () => {
      this.reemplazar(await this.api.restablecerContrasena(u.id, this.nuevaContrasena));
      this.nuevaContrasena = '';
      this.avisar(`Se cambió la contraseña de ${u.nombreCompleto}. Entrégasela en persona.`);
    });
  }

  protected abrirNuevaCuenta(): void {
    this.cuenta = cuentaVacia();
    this.establecimientoCuenta = this.catalogo().establecimientos[0]?.id ?? '';
    this.error.set('');
    this.creandoCuenta.set(true);
  }

  protected crearCuenta(): Promise<void> {
    return this.accion(async () => {
      const r = await this.api.crearUsuario(this.cuenta);
      if (r.rol === 'PERSONAL_SALUD' && this.establecimientoCuenta) {
        await this.api.asignarEstablecimiento(r.dni, this.establecimientoCuenta);
        this.asignaciones.update((m) => new Map(m).set(r.dni, this.establecimientoCuenta));
      }
      this.creandoCuenta.set(false);
      this.buscar = r.dni;
      this.filtroRol = '';
      await this.cargarUsuarios();
      this.avisar(`Cuenta creada: ${r.nombreCompleto} (${NOMBRES_ROL[r.rol]}). Ya puede ingresar con su DNI ${r.dni}.`);
      this.cargarResumen();
    });
  }

  // ===== Médicos y horarios =====
  private async cargarHorarios(): Promise<void> {
    try {
      this.programaciones.set(await this.api.programaciones());
    } catch (e) {
      this.error.set(mensajeDeError(e));
    }
  }

  protected abrirHorario(p: Programacion | 'nuevo'): void {
    this.error.set('');
    if (p === 'nuevo') {
      this.horario = { ...horarioVacio(), establecimientoId: this.filtroEstablecimiento() || (this.catalogo().establecimientos[0]?.id ?? ''), especialidadId: this.catalogo().especialidades[0]?.id ?? '' };
    } else {
      this.horario = {
        establecimientoId: p.establecimiento.id, especialidadId: p.especialidad.id, medico: p.medico, consultorio: p.consultorio,
        dias: [...p.dias], horaInicio: p.horaInicio, horaFin: p.horaFin, duracionMin: p.duracionMin,
      };
    }
    this.editando.set(p);
  }

  protected alternarDia(n: number): void {
    const dias = this.horario.dias;
    this.horario.dias = dias.includes(n) ? dias.filter((d) => d !== n) : [...dias, n].sort((a, b) => a - b);
  }

  /** Vista previa: cuántos cupos por día saldrán con el horario del formulario. */
  protected cuposPorDiaPrevios(): number {
    const { horaInicio, horaFin, duracionMin } = this.horario;
    if (!/^\d{2}:\d{2}$/.test(horaInicio) || !/^\d{2}:\d{2}$/.test(horaFin) || !duracionMin) return 0;
    return Math.max(0, Math.floor((minutos(horaFin) - minutos(horaInicio)) / duracionMin));
  }

  private reemplazarHorario(p: Programacion): void {
    const existe = this.programaciones().some((x) => x.id === p.id);
    this.programaciones.update((lista) => (existe ? lista.map((x) => (x.id === p.id ? p : x)) : [...lista, p]));
  }

  protected guardarHorario(): Promise<void> {
    const actual = this.editando();
    return this.accion(async () => {
      const { establecimientoId, especialidadId, ...editables } = this.horario;
      const p = actual === 'nuevo'
        ? await this.api.crearProgramacion(this.horario)
        : await this.api.cambiarProgramacion(actual!.id, editables);
      this.reemplazarHorario(p);
      this.editando.set(null);
      this.avisar(`${p.especialidad.nombre} · ${p.medico}: ${p.cuposLibres} cupos libres en los próximos 30 días.`);
      this.cargarResumen();
    });
  }

  protected alternarHorario(p: Programacion): Promise<void> {
    return this.accion(async () => {
      const r = await this.api.cambiarProgramacion(p.id, { activa: !p.activa });
      this.reemplazarHorario(r);
      this.avisar(r.activa
        ? `Se reactivó el horario de ${r.medico}: ${r.cuposLibres} cupos libres.`
        : `Se desactivó el horario de ${r.medico}. ${r.citasReservadas ? `Sus ${r.citasReservadas} citas reservadas se mantienen.` : 'No tenía citas reservadas.'}`);
      this.cargarResumen();
    });
  }
}
