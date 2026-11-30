import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BarraPortal } from '../../componentes/barra-portal';
import { AdmisionService } from '../../nucleo/admision.service';
import { mensajeDeError } from '../../nucleo/api';
import { diaLargo, fechaHoraCorta, partesDelDia } from '../../nucleo/formato';
import { ConteoCitas, Especialidad, InformeCitas, ServiciosAdmision } from '../../nucleo/modelos';
import { TEXTOS } from '../../nucleo/textos';

type Rapido = 'hoy' | 'semana' | 'mes' | 'proxima' | 'otro';
const CLAVE_SERVICIO = 'hampi.admision.servicio';
const leerServicio = () => { try { return localStorage.getItem(CLAVE_SERVICIO); } catch { return null; } };

/** Hoy en Lima como 'AAAA-MM-DD' y un día corrido n días. */
const hoyLima = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
const correr = (dia: string, n: number) => {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
};

/** Segmentos de la barra "¿en qué quedaron?", en el orden de la leyenda. */
const SEGMENTOS = ['atendidas', 'noLlegaron', 'enEspera', 'porLlegar'] as const;

/**
 * Spec 009 · Informes del personal de salud: resumen de las citas de un servicio de su establecimiento
 * en un periodo, con descarga CSV e impresión. Solo cifras, sin datos de pacientes (RI-03).
 */
@Component({
  selector: 'app-informes',
  imports: [BarraPortal, FormsModule, RouterLink],
  templateUrl: './informes.html',
})
export class Informes {
  private readonly api = inject(AdmisionService);
  private readonly ruta = inject(ActivatedRoute);

  protected readonly t = TEXTOS.informes;
  protected readonly textos = TEXTOS;
  protected readonly diaLargo = diaLargo;
  protected readonly partesDelDia = partesDelDia;
  protected readonly fechaHoraCorta = fechaHoraCorta;
  protected readonly segmentos = SEGMENTOS;
  protected readonly rapidos: Rapido[] = ['hoy', 'semana', 'mes', 'proxima'];

  protected readonly servicios = signal<ServiciosAdmision | null>(null);
  protected readonly servicio = signal<Especialidad | null>(null);
  protected readonly rapido = signal<Rapido>('semana');
  protected readonly informe = signal<InformeCitas | null>(null);
  protected readonly cargando = signal(true);
  protected readonly descargando = signal(false);
  protected readonly error = signal('');
  protected desde = correr(hoyLima(), -6);
  protected hasta = hoyLima();
  protected readonly minimo = correr(hoyLima(), -365);
  protected readonly maximo = correr(hoyLima(), 7);

  /** Barras: cada día y cada hora se dibujan contra el valor más alto del periodo. */
  protected readonly maxDia = computed(() => Math.max(1, ...(this.informe()?.porDia ?? []).map((d) => d.citas)));
  protected readonly maxHora = computed(() => Math.max(1, ...(this.informe()?.porHora ?? []).map((h) => h.citas)));

  constructor() {
    this.iniciar();
  }

  private async iniciar(): Promise<void> {
    try {
      const s = await this.api.servicios();
      this.servicios.set(s);
      const pedido = this.ruta.snapshot.queryParamMap.get('servicio') ?? leerServicio();
      this.servicio.set(s.especialidades.find((e) => e.id === pedido) ?? s.especialidades[0] ?? null);
      await this.cargar();
    } catch (e) {
      this.error.set(mensajeDeError(e));
      this.cargando.set(false);
    }
  }

  protected async elegirServicio(id: string): Promise<void> {
    this.servicio.set(this.servicios()?.especialidades.find((e) => e.id === id) ?? null);
    await this.cargar();
  }

  protected async elegirRapido(r: Rapido): Promise<void> {
    const hoy = hoyLima();
    this.rapido.set(r);
    [this.desde, this.hasta] = {
      hoy: [hoy, hoy],
      semana: [correr(hoy, -6), hoy],
      mes: [correr(hoy, -29), hoy],
      proxima: [hoy, correr(hoy, 7)],
      otro: [this.desde, this.hasta],
    }[r];
    await this.cargar();
  }

  protected async verPersonalizado(): Promise<void> {
    this.rapido.set('otro');
    await this.cargar();
  }

  private async cargar(): Promise<void> {
    const s = this.servicio();
    if (!s) { this.cargando.set(false); return; }
    this.cargando.set(true);
    this.error.set('');
    try {
      this.informe.set(await this.api.informe(s.id, this.desde, this.hasta));
    } catch (e) {
      this.error.set(mensajeDeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  /** RI-06: descarga el CSV con el mismo periodo que se está viendo. */
  protected async descargar(): Promise<void> {
    const i = this.informe();
    if (!i) return;
    this.descargando.set(true);
    try {
      const blob = await this.api.informeCsv(i.servicio.id, i.desde, i.hasta);
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `informe-${i.servicio.id}-${i.desde}-al-${i.hasta}.csv`;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      this.error.set(mensajeDeError(e));
    } finally {
      this.descargando.set(false);
    }
  }

  protected imprimir(): void {
    window.print();
  }

  /** Porcentaje de un segmento dentro de las citas no canceladas (para el ancho de la barra). */
  protected parte(c: ConteoCitas, clave: (typeof SEGMENTOS)[number]): number {
    return c.citas ? (c[clave] / c.citas) * 100 : 0;
  }

  protected periodoLegible(i: InformeCitas): string {
    return i.desde === i.hasta ? diaLargo(i.desde) : `${this.t.del} ${diaLargo(i.desde)} ${this.t.al} ${diaLargo(i.hasta)}`;
  }
}
