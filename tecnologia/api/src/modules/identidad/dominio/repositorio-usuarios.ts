import { Rol } from '../../../shared/dominio/usuario-autenticado';
import { Usuario } from './usuario';

/** Puerto de persistencia de cuentas. */
export interface RepositorioUsuarios {
  buscarPorDni(dni: string): Promise<Usuario | null>;
  buscarPorId(id: string): Promise<Usuario | null>;
  /** Inserta una cuenta nueva; si el DNI ya tiene cuenta lanza CUENTA_EXISTENTE (RI-04). */
  crear(usuario: Usuario): Promise<void>;
  actualizar(usuario: Usuario): Promise<void>;
  /** Spec 010 · RAD-02: busca por DNI o nombre (sin mayúsculas ni tildes) y por rol; como máximo `limite`, por nombre. */
  listar(filtro: { texto?: string; rol?: Rol; limite: number }): Promise<{ usuarios: Usuario[]; total: number }>;
  /** Spec 010 · RAD-01: cuántas cuentas hay de cada rol, y cuántas bloqueadas o desactivadas. */
  contar(ahora: Date): Promise<{ porRol: Record<Rol, number>; bloqueadas: number; desactivadas: number }>;
}
