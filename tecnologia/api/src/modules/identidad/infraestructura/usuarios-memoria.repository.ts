import { Rol, ROLES } from '../../../shared/dominio/usuario-autenticado';
import { normalizar } from '../../../shared/dominio/texto';
import { cuentaExistente } from '../dominio/errores-identidad';
import { RepositorioUsuarios } from '../dominio/repositorio-usuarios';
import { DatosUsuario, Usuario } from '../dominio/usuario';

/** Implementación en memoria para pruebas y para ejecutar la API sin base de datos. */
export class UsuariosMemoriaRepository implements RepositorioUsuarios {
  private readonly filas = new Map<string, DatosUsuario>();

  async buscarPorDni(dni: string) {
    const datos = [...this.filas.values()].find((u) => u.dni === dni);
    return datos ? Usuario.restaurar(datos) : null;
  }

  async buscarPorId(id: string) {
    const datos = this.filas.get(id);
    return datos ? Usuario.restaurar(datos) : null;
  }

  async crear(usuario: Usuario) {
    if (await this.buscarPorDni(usuario.dni)) throw cuentaExistente();
    this.filas.set(usuario.id, usuario.instantanea());
  }

  async actualizar(usuario: Usuario) {
    this.filas.set(usuario.id, usuario.instantanea());
  }

  async listar(filtro: { texto?: string; rol?: Rol; limite: number }) {
    const texto = normalizar(filtro.texto ?? '');
    const todos = [...this.filas.values()]
      .filter((u) => (!filtro.rol || u.rol === filtro.rol)
        && (!texto || u.dni.includes(texto) || normalizar(`${u.nombres} ${u.apellidoPaterno} ${u.apellidoMaterno}`).includes(texto)))
      .map((u) => Usuario.restaurar(u))
      .sort((a, b) => a.nombreCompleto.localeCompare(b.nombreCompleto, 'es'));
    return { usuarios: todos.slice(0, filtro.limite), total: todos.length };
  }

  async contar(ahora: Date) {
    const porRol = Object.fromEntries(ROLES.map((r) => [r, 0])) as Record<Rol, number>;
    let bloqueadas = 0;
    let desactivadas = 0;
    for (const d of this.filas.values()) {
      const u = Usuario.restaurar(d);
      porRol[u.rol]++;
      if (u.estaBloqueado(ahora)) bloqueadas++;
      if (!u.activo) desactivadas++;
    }
    return { porRol, bloqueadas, desactivadas };
  }
}
