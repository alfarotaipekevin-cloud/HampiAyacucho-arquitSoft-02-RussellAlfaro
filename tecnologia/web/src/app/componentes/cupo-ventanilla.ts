import { Component, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdmisionService } from '../nucleo/admision.service';
import { mensajeDeError } from '../nucleo/api';
import { hora } from '../nucleo/formato';
import { CanalCupo, CupoPresencial, Ficha } from '../nucleo/modelos';

const hoyLima = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());

/**
 * Spec 012 · RT-15: cupos de ventanilla. De cada 10 cupos, 3 se guardan para quien llega en persona
 * y 1 para referencias; la admisión los entrega con el DNI del paciente.
 */
@Component({
  selector: 'app-cupo-ventanilla',
  imports: [FormsModule],
  template: `
    <section class="tarjeta ventanilla" aria-labelledby="titulo-ventanilla">
      <h2 id="titulo-ventanilla">🎟️ Cupo de ventanilla</h2>
      <p class="suave">Para el paciente que llega sin cita o con una referencia. Estos cupos no se ven en la web.</p>
      <div class="canales-ventanilla" role="group" aria-label="Tipo de cupo">
        <button type="button" class="filtro" [attr.aria-pressed]="canal() === 'ADMISION'" (click)="canal.set('ADMISION')">Ventanilla · {{ porCanal().ADMISION ?? 0 }}</button>
        <button type="button" class="filtro" [attr.aria-pressed]="canal() === 'REFERENCIA'" (click)="canal.set('REFERENCIA')">Referencia · {{ porCanal().REFERENCIA ?? 0 }}</button>
      </div>
      @if (error()) {
        <p class="aviso error" role="alert">{{ error() }}</p>
      }
      @if (entregada(); as f) {
        <p class="aviso exito" role="status">✅ Cupo para <b>{{ f.paciente }}</b> a las {{ hora(f.fechaHora) }} · {{ f.codigo }}. Se le envió el SMS.</p>
      }
      @if (deCanal().length === 0) {
        <p class="suave">No quedan cupos de este tipo para el día elegido.</p>
      } @else {
        <div class="horas-ventanilla" role="radiogroup" aria-label="Hora del cupo">
          @for (c of deCanal(); track c.id) {
            <button type="button" role="radio" class="hora-ventanilla" [attr.aria-checked]="cupoId() === c.id" (click)="cupoId.set(c.id)" [title]="c.medico + ' · ' + c.consultorio">
              <b>{{ hora(c.fechaHora) }}</b><small>{{ c.medico.split(' ').slice(0, 2).join(' ') }}</small>
            </button>
          }
        </div>
        <form class="buscador" (ngSubmit)="dar()">
          <label for="dni-ventanilla" class="solo-lectores">DNI del paciente</label>
          <input id="dni-ventanilla" name="dni" type="text" inputmode="numeric" maxlength="8" placeholder="DNI del paciente" [(ngModel)]="dni" />
          <button type="submit" class="primario" [disabled]="!cupoId() || dni.length !== 8 || ocupado()">{{ ocupado() ? 'Dando...' : 'Dar cupo' }}</button>
        </form>
      }
    </section>
  `,
})
export class CupoVentanilla {
  private readonly api = inject(AdmisionService);
  readonly servicioId = input.required<string>();
  /** '' = hoy */
  readonly fecha = input('');
  readonly asignado = output<void>();

  protected readonly hora = hora;
  protected readonly canal = signal<CanalCupo>('ADMISION');
  protected readonly cupos = signal<CupoPresencial[]>([]);
  protected readonly porCanal = signal<Partial<Record<CanalCupo, number>>>({});
  protected readonly cupoId = signal('');
  protected readonly ocupado = signal(false);
  protected readonly error = signal('');
  protected readonly entregada = signal<Ficha | null>(null);
  protected dni = '';

  protected deCanal(): CupoPresencial[] {
    return this.cupos().filter((c) => c.canal === this.canal());
  }

  constructor() {
    effect(() => {
      this.servicioId();
      this.fecha();
      this.entregada.set(null);
      void this.cargar();
    });
  }

  private async cargar(): Promise<void> {
    try {
      const r = await this.api.cuposPresenciales(this.servicioId(), this.fecha() || hoyLima());
      this.cupos.set(r.cupos);
      this.porCanal.set(r.porCanal);
      if (!r.cupos.some((c) => c.id === this.cupoId())) this.cupoId.set('');
      this.error.set('');
    } catch (e) {
      this.error.set(mensajeDeError(e));
    }
  }

  protected async dar(): Promise<void> {
    this.ocupado.set(true);
    this.error.set('');
    try {
      this.entregada.set(await this.api.darCupoPresencial(this.dni, this.cupoId()));
      this.dni = '';
      this.cupoId.set('');
      await this.cargar();
      this.asignado.emit();
    } catch (e) {
      this.entregada.set(null);
      this.error.set(mensajeDeError(e));
    } finally {
      this.ocupado.set(false);
    }
  }
}
