import { randomUUID } from 'node:crypto';
import { Rol, UsuarioAutenticado } from '../../../shared/dominio/usuario-autenticado';
import { PersonaRegistroCivil } from '../../../shared/dominio/registro-civil';

export interface DatosUsuario {
  id: string;
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  fechaNacimiento: string;
  celular: string;
  correo: string | null;
  hashContrasena: string;
  rol: Rol;
  intentosFallidos: number;
  bloqueadoHasta: Date | null;
  /** Spec 010 · RAD-04: una cuenta desactivada no puede iniciar sesión. Por defecto, activa. */
  activo?: boolean;
}

/** Spec 010 · RAD-03: datos con los que el administrador crea una cuenta del personal. */
export interface NuevaCuentaPersonal {
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  celular: string;
  correo: string | null;
  rol: Rol;
}

/** Entidad: cuenta de una persona en Hampi. Aplica RI-08 (bloqueo por intentos fallidos). */
export class Usuario {
  static readonly MAX_INTENTOS = 5;
  static readonly MINUTOS_BLOQUEO = 15;

  private constructor(private datos: DatosUsuario) {}

  static registrar(persona: PersonaRegistroCivil, celular: string, correo: string | null, hashContrasena: string): Usuario {
    return new Usuario({
      id: randomUUID(),
      dni: persona.dni,
      nombres: persona.nombres,
      apellidoPaterno: persona.apellidoPaterno,
      apellidoMaterno: persona.apellidoMaterno,
      fechaNacimiento: persona.fechaNacimiento,
      celular,
      correo,
      hashContrasena,
      rol: 'PACIENTE', // RI-13
      intentosFallidos: 0,
      bloqueadoHasta: null,
    });
  }

  /** RAD-03: cuenta creada por el administrador (no pasa por RENIEC: los datos los ingresa él). */
  static crearPorAdministrador(d: NuevaCuentaPersonal, hashContrasena: string): Usuario {
    return new Usuario({
      id: randomUUID(), ...d, fechaNacimiento: '1990-01-01', hashContrasena,
      intentosFallidos: 0, bloqueadoHasta: null, activo: true,
    });
  }

  static restaurar(datos: DatosUsuario): Usuario {
    return new Usuario({ ...datos, activo: datos.activo ?? true });
  }

  get id() { return this.datos.id; }
  get dni() { return this.datos.dni; }
  get rol() { return this.datos.rol; }
  get celular() { return this.datos.celular; }
  get hashContrasena() { return this.datos.hashContrasena; }
  get bloqueadoHasta() { return this.datos.bloqueadoHasta; }
  get activo() { return this.datos.activo !== false; }
  get correo() { return this.datos.correo; }

  get nombreCompleto(): string {
    return `${this.datos.nombres} ${this.datos.apellidoPaterno} ${this.datos.apellidoMaterno}`;
  }

  estaBloqueado(ahora: Date): boolean {
    return this.datos.bloqueadoHasta !== null && this.datos.bloqueadoHasta > ahora;
  }

  /** RI-08: al quinto intento fallido seguido la cuenta se bloquea 15 minutos. */
  registrarIntentoFallido(ahora: Date): void {
    this.datos.intentosFallidos += 1;
    if (this.datos.intentosFallidos >= Usuario.MAX_INTENTOS) {
      this.datos.bloqueadoHasta = new Date(ahora.getTime() + Usuario.MINUTOS_BLOQUEO * 60_000);
      this.datos.intentosFallidos = 0;
    }
  }

  /** HU11: la nueva contraseña también desbloquea la cuenta. */
  cambiarContrasena(nuevoHash: string): void {
    this.datos.hashContrasena = nuevoHash;
    this.registrarIngresoExitoso();
  }

  /** Spec 010 · RAD-05. */
  cambiarRol(rol: Rol): void {
    this.datos.rol = rol;
  }

  /** Spec 010 · RAD-04. */
  cambiarActivo(activo: boolean): void {
    this.datos.activo = activo;
  }

  /** Spec 010 · RAD-05: el administrador quita el bloqueo de RI-08. */
  desbloquear(): void {
    this.registrarIngresoExitoso();
  }

  registrarIngresoExitoso(): void {
    this.datos.intentosFallidos = 0;
    this.datos.bloqueadoHasta = null;
  }

  comoAutenticado(): UsuarioAutenticado {
    return { id: this.datos.id, dni: this.datos.dni, nombre: this.datos.nombres, rol: this.datos.rol };
  }

  instantanea(): DatosUsuario {
    return { ...this.datos };
  }
}
