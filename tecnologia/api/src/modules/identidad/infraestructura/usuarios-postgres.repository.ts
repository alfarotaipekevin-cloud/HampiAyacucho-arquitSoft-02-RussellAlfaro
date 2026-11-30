import { Pool } from 'pg';
import { Rol, ROLES } from '../../../shared/dominio/usuario-autenticado';
import { normalizar } from '../../../shared/dominio/texto';
import { cuentaExistente } from '../dominio/errores-identidad';
import { RepositorioUsuarios } from '../dominio/repositorio-usuarios';
import { Usuario } from '../dominio/usuario';

const COLUMNAS = `id, dni, nombres, apellido_paterno, apellido_materno,
  to_char(fecha_nacimiento, 'YYYY-MM-DD') AS fecha_nacimiento, celular, correo,
  hash_contrasena, rol, intentos_fallidos, bloqueado_hasta, activo`;

interface Fila {
  id: string; dni: string; nombres: string; apellido_paterno: string; apellido_materno: string;
  fecha_nacimiento: string; celular: string; correo: string | null; hash_contrasena: string;
  rol: Rol; intentos_fallidos: number; bloqueado_hasta: Date | null; activo: boolean;
}

const aUsuario = (f: Fila) =>
  Usuario.restaurar({
    id: f.id,
    dni: f.dni,
    nombres: f.nombres,
    apellidoPaterno: f.apellido_paterno,
    apellidoMaterno: f.apellido_materno,
    fechaNacimiento: f.fecha_nacimiento,
    celular: f.celular,
    correo: f.correo,
    hashContrasena: f.hash_contrasena,
    rol: f.rol,
    intentosFallidos: f.intentos_fallidos,
    bloqueadoHasta: f.bloqueado_hasta,
    activo: f.activo,
  });

export class UsuariosPostgresRepository implements RepositorioUsuarios {
  constructor(private readonly bd: Pool) {}

  async buscarPorDni(dni: string) {
    const { rows } = await this.bd.query<Fila>(`SELECT ${COLUMNAS} FROM usuarios WHERE dni = $1`, [dni]);
    return rows[0] ? aUsuario(rows[0]) : null;
  }

  async buscarPorId(id: string) {
    const { rows } = await this.bd.query<Fila>(`SELECT ${COLUMNAS} FROM usuarios WHERE id = $1`, [id]);
    return rows[0] ? aUsuario(rows[0]) : null;
  }

  async crear(usuario: Usuario) {
    const u = usuario.instantanea();
    try {
      await this.bd.query(
        `INSERT INTO usuarios (id, dni, nombres, apellido_paterno, apellido_materno, fecha_nacimiento,
           celular, correo, hash_contrasena, rol, intentos_fallidos, bloqueado_hasta, activo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [u.id, u.dni, u.nombres, u.apellidoPaterno, u.apellidoMaterno, u.fechaNacimiento,
          u.celular, u.correo, u.hashContrasena, u.rol, u.intentosFallidos, u.bloqueadoHasta, u.activo ?? true],
      );
    } catch (e: any) {
      if (e?.code === '23505') throw cuentaExistente(); // DNI duplicado (RI-04)
      throw e;
    }
  }

  async actualizar(usuario: Usuario) {
    const u = usuario.instantanea();
    await this.bd.query(
      `UPDATE usuarios SET celular = $2, correo = $3, hash_contrasena = $4, intentos_fallidos = $5, bloqueado_hasta = $6,
         rol = $7, activo = $8
       WHERE id = $1`,
      [u.id, u.celular, u.correo, u.hashContrasena, u.intentosFallidos, u.bloqueadoHasta, u.rol, u.activo ?? true],
    );
  }

  /** translate() quita las tildes sin depender de la extensión unaccent (Neon no siempre la tiene). */
  async listar(filtro: { texto?: string; rol?: Rol; limite: number }) {
    const texto = normalizar(filtro.texto ?? '');
    const { rows } = await this.bd.query<Fila & { total: number }>(
      `SELECT ${COLUMNAS}, count(*) OVER ()::int AS total FROM usuarios
       WHERE ($1::text IS NULL OR rol = $1)
         AND ($2 = '' OR dni LIKE '%' || $2 || '%'
           OR translate(lower(nombres || ' ' || apellido_paterno || ' ' || apellido_materno), 'áéíóúüñ', 'aeiouun') LIKE '%' || $2 || '%')
       ORDER BY nombres, apellido_paterno, apellido_materno
       LIMIT $3`,
      [filtro.rol ?? null, texto, filtro.limite]);
    return { usuarios: rows.map(aUsuario), total: rows[0]?.total ?? 0 };
  }

  async contar(ahora: Date) {
    const { rows } = await this.bd.query<{ rol: Rol; cuentas: number; bloqueadas: number; desactivadas: number }>(
      `SELECT rol, count(*)::int AS cuentas,
         count(*) FILTER (WHERE bloqueado_hasta > $1)::int AS bloqueadas,
         count(*) FILTER (WHERE NOT activo)::int AS desactivadas
       FROM usuarios GROUP BY rol`, [ahora]);
    const porRol = Object.fromEntries(ROLES.map((r) => [r, 0])) as Record<Rol, number>;
    rows.forEach((f) => (porRol[f.rol] = f.cuentas));
    return { porRol, bloqueadas: rows.reduce((t, f) => t + f.bloqueadas, 0), desactivadas: rows.reduce((t, f) => t + f.desactivadas, 0) };
  }
}
