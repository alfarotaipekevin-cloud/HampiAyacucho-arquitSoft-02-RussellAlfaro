import { Dni } from '../../../shared/dominio/dni';
import { DatosInvalidosError, NoEncontradoError, ReglaNegocioError } from '../../../shared/dominio/errores';
import { Reloj } from '../../../shared/dominio/reloj';
import { Rol, ROLES } from '../../../shared/dominio/usuario-autenticado';
import { validarCelular, validarContrasenaNueva, validarCorreo } from '../dominio/credenciales';
import { cuentaExistente } from '../dominio/errores-identidad';
import { Hasheador } from '../dominio/hasheador';
import { RepositorioUsuarios } from '../dominio/repositorio-usuarios';
import { Usuario } from '../dominio/usuario';

const LIMITE_LISTA = 50;

function nombre(valor: unknown, campo: string, obligatorio = true): string {
  if (valor === undefined || valor === null || valor === '') {
    if (!obligatorio) return '';
    throw new DatosInvalidosError(`RAD-03: ${campo} es obligatorio`);
  }
  if (typeof valor !== 'string' || valor.trim().length > 60 || !/^[\p{L}' .-]+$/u.test(valor.trim())) {
    throw new DatosInvalidosError(`RAD-03: ${campo} solo puede tener letras (máximo 60)`);
  }
  return valor.trim();
}

function rolValido(valor: unknown): Rol {
  if (typeof valor !== 'string' || !ROLES.includes(valor as Rol)) {
    throw new DatosInvalidosError(`El rol debe ser uno de: ${ROLES.join(', ')}`, 'ROL_INVALIDO');
  }
  return valor as Rol;
}

/** Vista de una cuenta para el panel: nunca incluye el hash de la contraseña. */
export const vistaUsuario = (u: Usuario, ahora: Date) => {
  const d = u.instantanea();
  return {
    id: d.id,
    dni: d.dni,
    nombreCompleto: u.nombreCompleto.trim(),
    rol: d.rol,
    celular: d.celular,
    correo: d.correo,
    activo: u.activo,
    bloqueada: u.estaBloqueado(ahora),
  };
};

/**
 * Spec 010 · lado Identidad del rol ADMINISTRADOR: cuentas de usuario (RAD-02 a RAD-05) y su resumen (RAD-01).
 * Quien llama ya pasó por autorizarRol('ADMINISTRADOR'); `adminId` es su propia cuenta.
 */
export class AdministrarUsuariosUseCase {
  constructor(
    private readonly usuarios: RepositorioUsuarios,
    private readonly hasheador: Hasheador,
    private readonly reloj: Reloj,
  ) {}

  async resumen() {
    return this.usuarios.contar(this.reloj.ahora());
  }

  /** RAD-02: buscar por DNI o nombre, y filtrar por rol. */
  async listar(consulta: { buscar?: unknown; rol?: unknown }) {
    const texto = typeof consulta.buscar === 'string' ? consulta.buscar.slice(0, 60) : undefined;
    const rol = consulta.rol === undefined || consulta.rol === '' ? undefined : rolValido(consulta.rol);
    const { usuarios, total } = await this.usuarios.listar({ texto, rol, limite: LIMITE_LISTA });
    const ahora = this.reloj.ahora();
    return { total, usuarios: usuarios.map((u) => vistaUsuario(u, ahora)) };
  }

  /** RAD-03: crea la cuenta de una persona del personal (o de otro administrador) con una contraseña inicial. */
  async crear(cuerpo: Record<string, unknown>) {
    const dni = new Dni(cuerpo.dni).valor;
    const datos = {
      dni,
      nombres: nombre(cuerpo.nombres, 'El nombre'),
      apellidoPaterno: nombre(cuerpo.apellidoPaterno, 'El apellido paterno'),
      apellidoMaterno: nombre(cuerpo.apellidoMaterno, 'El apellido materno', false),
      celular: validarCelular(cuerpo.celular),
      correo: validarCorreo(cuerpo.correo),
      rol: rolValido(cuerpo.rol),
    };
    const contrasena = validarContrasenaNueva(cuerpo.contrasena);
    if (await this.usuarios.buscarPorDni(dni)) throw cuentaExistente();
    const usuario = Usuario.crearPorAdministrador(datos, await this.hasheador.hashear(contrasena));
    await this.usuarios.crear(usuario);
    return vistaUsuario(usuario, this.reloj.ahora());
  }

  /** RAD-04 y RAD-05: cambiar el rol o activar/desactivar. Nadie puede quitarse a sí mismo el acceso de administrador. */
  async cambiar(adminId: string, usuarioId: string, cuerpo: Record<string, unknown>) {
    const usuario = await this.buscar(usuarioId);
    if (cuerpo.rol === undefined && cuerpo.activo === undefined) throw new DatosInvalidosError('No hay cambios que guardar');
    if (cuerpo.rol !== undefined) {
      const rol = rolValido(cuerpo.rol);
      if (usuario.id === adminId && rol !== 'ADMINISTRADOR') throw propiaCuenta();
      usuario.cambiarRol(rol);
    }
    if (cuerpo.activo !== undefined) {
      if (typeof cuerpo.activo !== 'boolean') throw new DatosInvalidosError('activo debe ser verdadero o falso');
      if (usuario.id === adminId && !cuerpo.activo) throw propiaCuenta();
      usuario.cambiarActivo(cuerpo.activo);
    }
    await this.usuarios.actualizar(usuario);
    return vistaUsuario(usuario, this.reloj.ahora());
  }

  /** RAD-05: quita el bloqueo por intentos fallidos (RI-08). */
  async desbloquear(usuarioId: string) {
    const usuario = await this.buscar(usuarioId);
    usuario.desbloquear();
    await this.usuarios.actualizar(usuario);
    return vistaUsuario(usuario, this.reloj.ahora());
  }

  /** RAD-05: el administrador fija una contraseña nueva (RI-05); también desbloquea la cuenta. */
  async restablecerContrasena(usuarioId: string, contrasena: unknown) {
    const usuario = await this.buscar(usuarioId);
    usuario.cambiarContrasena(await this.hasheador.hashear(validarContrasenaNueva(contrasena)));
    await this.usuarios.actualizar(usuario);
    return vistaUsuario(usuario, this.reloj.ahora());
  }

  private async buscar(id: string) {
    const usuario = /^[0-9a-f-]{36}$/i.test(id) || id.startsWith('demo-') ? await this.usuarios.buscarPorId(id) : null;
    if (!usuario) throw new NoEncontradoError('USUARIO_NO_EXISTE', 'La cuenta no existe');
    return usuario;
  }
}

const propiaCuenta = () =>
  new ReglaNegocioError('PROPIA_CUENTA', 'RAD-05: no puedes desactivar tu propia cuenta ni quitarte el rol de administrador');
