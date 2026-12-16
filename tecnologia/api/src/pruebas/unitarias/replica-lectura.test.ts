import type { Pool } from 'pg';
import { CatalogoPostgresRepository, CuposPostgresRepository } from '../../modules/citas/infraestructura/postgres.repositories';

/** Spec 011 / ADR-007: las lecturas masivas van a la réplica; lo que decide una reserva lee del primario. */
describe('Spec 011 · réplica de lectura', () => {
  const poolFalso = () => {
    const consultas: string[] = [];
    const pool = { query: jest.fn(async (sql: string) => { consultas.push(sql); return { rows: [] }; }) };
    return { pool: pool as unknown as Pool, consultas };
  };

  test('CA-011-4: la búsqueda de cupos y el catálogo leen de la réplica', async () => {
    const primario = poolFalso();
    const replica = poolFalso();
    await new CuposPostgresRepository(primario.pool, replica.pool).disponibles('ped', 'hra', new Date(), new Date());
    await new CatalogoPostgresRepository(replica.pool).especialidades();
    expect(replica.consultas).toHaveLength(2);
    expect(primario.consultas).toHaveLength(0);
  });

  test('CA-011-5: buscar un cupo por id (al reservar) siempre lee del primario', async () => {
    const primario = poolFalso();
    const replica = poolFalso();
    await new CuposPostgresRepository(primario.pool, replica.pool).buscarPorId('hra-ped-20261104-1040');
    expect(primario.consultas).toHaveLength(1);
    expect(replica.consultas).toHaveLength(0);
  });

  test('sin réplica configurada, todo usa el mismo pool', async () => {
    const unico = poolFalso();
    await new CuposPostgresRepository(unico.pool).disponibles('ped', 'hra', new Date(), new Date());
    expect(unico.consultas).toHaveLength(1);
  });
});
