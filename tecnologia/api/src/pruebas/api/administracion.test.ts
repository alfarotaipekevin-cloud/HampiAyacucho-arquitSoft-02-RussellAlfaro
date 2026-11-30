import { DATOS_MARIA, Entorno, entrar, levantarEntorno, llamar } from '../ayudantes';

/**
 * Spec 010 · Rol administrador. Reloj fijo: miércoles 4 de noviembre de 2026, 10:00 en Lima.
 * Administrador demo: 70000097. Personal del Hospital Regional: 70000099.
 */
describe('Spec 010 · rol administrador', () => {
  let e: Entorno;
  let admin: string;
  let personal: string;
  let maria: string;

  const pedir = (metodo: string, ruta: string, token: string, cuerpo?: object) => llamar(e.url, metodo, `/api/v1${ruta}`, cuerpo, token);
  const ingresar = (dni: string, contrasena: string) =>
    llamar(e.url, 'POST', '/api/v1/identidad/sesion', { numeroDocumento: dni, contrasena });
  const buscarUsuario = async (dni: string) =>
    (await pedir('GET', `/identidad/admin/usuarios?buscar=${dni}`, admin)).cuerpo.usuarios[0];
  const nuevoPersonal = (dni: string, extra: object = {}) => pedir('POST', '/identidad/admin/usuarios', admin, {
    dni, nombres: 'Rosa', apellidoPaterno: 'Ñaupari', apellidoMaterno: 'Demo', celular: '999888777', rol: 'PERSONAL_SALUD', contrasena: 'Clave2026', ...extra,
  });

  beforeAll(async () => {
    e = await levantarEntorno();
    admin = await entrar(e.url, { dni: '70000097', contrasena: 'Hampi2026' });
    personal = await entrar(e.url, { dni: '70000099', contrasena: 'Hampi2026' });
    maria = await entrar(e.url, DATOS_MARIA);
  });
  afterAll(() => e.cerrar());

  test('CA-010-1: solo el ADMINISTRADOR entra a las rutas de administración y ve su tarjeta en el portal', async () => {
    for (const token of [maria, personal]) {
      expect((await pedir('GET', '/identidad/admin/usuarios', token)).estado).toBe(403);
      expect((await pedir('GET', '/citas/admin/programaciones', token)).estado).toBe(403);
      expect((await pedir('POST', '/citas/admin/programaciones', token, {})).estado).toBe(403);
    }
    const modulos = (await pedir('GET', '/portal/modulos', admin)).cuerpo.modulos;
    expect(modulos[0]).toMatchObject({ clave: 'administracion', estado: 'ACTIVO', ruta: '/administracion' });
    expect((await pedir('GET', '/portal/modulos', maria)).cuerpo.modulos.map((m: any) => m.clave)).not.toContain('administracion');
  });

  test('CA-010-2: el resumen cuenta las cuentas por rol, las citas de hoy y la ocupación por establecimiento', async () => {
    await pedir('POST', '/citas', maria, { cupoId: 'hra-ped-20261104-1040' });
    const cuentas = (await pedir('GET', '/identidad/admin/resumen', admin)).cuerpo;
    expect(cuentas.porRol).toMatchObject({ PACIENTE: 1, PERSONAL_SALUD: 2, ESPECIALISTA_GERESA: 1, ADMINISTRADOR: 1 });
    const citas = (await pedir('GET', '/citas/admin/resumen', admin)).cuerpo;
    expect(citas.hoy).toMatchObject({ citas: 1, porLlegar: 1 });
    expect(citas.proximos7Dias).toBe(1);
    expect(citas.horariosActivos).toBe(11);
    expect(citas.ocupacion).toHaveLength(4);
    const hra = citas.ocupacion.find((o: any) => o.establecimiento.id === 'hra');
    expect(hra.cupos).toBeGreaterThan(0);
    expect(hra.porcentaje).toBeGreaterThan(0);
  });

  test('CA-010-3: el administrador crea una cuenta del personal, que ya puede iniciar sesión', async () => {
    const r = await nuevoPersonal('70000080', { correo: 'rosa@example.com' });
    expect(r.estado).toBe(201);
    expect(r.cuerpo).toMatchObject({ dni: '70000080', nombreCompleto: 'Rosa Ñaupari Demo', rol: 'PERSONAL_SALUD', activo: true, correo: 'rosa@example.com' });
    expect(r.cuerpo).not.toHaveProperty('hashContrasena');
    expect((await ingresar('70000080', 'Clave2026')).cuerpo.usuario.rol).toBe('PERSONAL_SALUD');
    expect((await nuevoPersonal('70000080')).cuerpo.error.codigo).toBe('CUENTA_EXISTENTE');
    expect((await nuevoPersonal('70000081', { contrasena: 'corta' })).estado).toBe(400);
    expect((await nuevoPersonal('70000081', { rol: 'JEFE' })).cuerpo.error.codigo).toBe('ROL_INVALIDO');
    // El apellido materno es opcional: hay personas con un solo apellido.
    expect((await nuevoPersonal('70000082', { apellidoMaterno: '' })).cuerpo.nombreCompleto).toBe('Rosa Ñaupari');
  });

  test('CA-010-4: busca por DNI o por nombre sin importar tildes ni mayúsculas, y filtra por rol', async () => {
    const porNombre = (await pedir('GET', '/identidad/admin/usuarios?buscar=naupari', admin)).cuerpo;
    expect(porNombre.usuarios.map((u: any) => u.dni)).toEqual(expect.arrayContaining(['70000080']));
    const personalSalud = (await pedir('GET', '/identidad/admin/usuarios?rol=PERSONAL_SALUD', admin)).cuerpo;
    expect(personalSalud.usuarios.every((u: any) => u.rol === 'PERSONAL_SALUD')).toBe(true);
    expect((await pedir('GET', '/identidad/admin/usuarios?rol=OTRO', admin)).estado).toBe(400);
  });

  test('CA-010-5: una cuenta desactivada no puede entrar; al reactivarla vuelve a entrar', async () => {
    const u = await buscarUsuario('70000080');
    expect((await pedir('PATCH', `/identidad/admin/usuarios/${u.id}`, admin, { activo: false })).cuerpo.activo).toBe(false);
    const r = await ingresar('70000080', 'Clave2026');
    expect(r.estado).toBe(403);
    expect(r.cuerpo.error.codigo).toBe('CUENTA_DESACTIVADA');
    // Con la contraseña incorrecta sigue diciendo "credenciales inválidas" (no revela el estado, RI-07).
    expect((await ingresar('70000080', 'Otra2026x')).cuerpo.error.codigo).toBe('CREDENCIALES_INVALIDAS');
    await pedir('PATCH', `/identidad/admin/usuarios/${u.id}`, admin, { activo: true });
    expect((await ingresar('70000080', 'Clave2026')).estado).toBe(200);
  });

  test('CA-010-6: cambia el rol de una cuenta, pero nadie se quita a sí mismo el acceso de administrador', async () => {
    const u = await buscarUsuario('70000082');
    expect((await pedir('PATCH', `/identidad/admin/usuarios/${u.id}`, admin, { rol: 'ESPECIALISTA_GERESA' })).cuerpo.rol).toBe('ESPECIALISTA_GERESA');
    expect((await ingresar('70000082', 'Clave2026')).cuerpo.usuario.rol).toBe('ESPECIALISTA_GERESA');
    const yo = await buscarUsuario('70000097');
    for (const cambio of [{ activo: false }, { rol: 'PACIENTE' }]) {
      const r = await pedir('PATCH', `/identidad/admin/usuarios/${yo.id}`, admin, cambio);
      expect(r.estado).toBe(409);
      expect(r.cuerpo.error.codigo).toBe('PROPIA_CUENTA');
    }
    expect((await pedir('PATCH', '/identidad/admin/usuarios/00000000-0000-0000-0000-000000000000', admin, { activo: true })).estado).toBe(404);
  });

  test('CA-010-7: desbloquea una cuenta bloqueada y restablece su contraseña', async () => {
    for (let i = 0; i < 5; i++) await ingresar('70000080', 'Mala2026x');
    expect((await ingresar('70000080', 'Clave2026')).estado).toBe(423);
    const u = await buscarUsuario('70000080');
    expect(u.bloqueada).toBe(true);
    expect((await pedir('POST', `/identidad/admin/usuarios/${u.id}/desbloquear`, admin)).cuerpo.bloqueada).toBe(false);
    expect((await ingresar('70000080', 'Clave2026')).estado).toBe(200);
    expect((await pedir('POST', `/identidad/admin/usuarios/${u.id}/contrasena`, admin, { contrasena: 'abc' })).estado).toBe(400);
    expect((await pedir('POST', `/identidad/admin/usuarios/${u.id}/contrasena`, admin, { contrasena: 'Nueva2026' })).estado).toBe(200);
    expect((await ingresar('70000080', 'Clave2026')).estado).toBe(401);
    expect((await ingresar('70000080', 'Nueva2026')).estado).toBe(200);
  });

  test('CA-010-8: asigna el establecimiento del personal y la admisión lo usa', async () => {
    const r = await pedir('PUT', '/citas/admin/personal/70000080', admin, { establecimientoId: 'hah' });
    expect(r.cuerpo).toEqual({ dni: '70000080', establecimientoId: 'hah' });
    expect((await pedir('GET', '/citas/admin/personal', admin)).cuerpo).toEqual(expect.arrayContaining([{ dni: '70000080', establecimientoId: 'hah' }]));
    const token = (await ingresar('70000080', 'Nueva2026')).cuerpo.token;
    expect((await pedir('GET', '/citas/admision/servicios', token)).cuerpo.establecimiento.id).toBe('hah');
    expect((await pedir('PUT', '/citas/admin/personal/70000080', admin, { establecimientoId: 'xyz' })).estado).toBe(404);
    expect((await pedir('PUT', '/citas/admin/personal/123', admin, { establecimientoId: 'hah' })).estado).toBe(400);
    await pedir('PUT', '/citas/admin/personal/70000080', admin, { establecimientoId: null });
    expect((await pedir('GET', '/citas/admision/servicios', token)).estado).toBe(403);
  });

  test('CA-010-9: un horario nuevo genera cupos de 30 días y habilita el servicio en ese establecimiento', async () => {
    const r = await pedir('POST', '/citas/admin/programaciones', admin, {
      establecimientoId: 'hah', especialidadId: 'car', medico: 'Dr. Mario Huamán', consultorio: 'Consultorio 6',
      dias: [2, 4], horaInicio: '14:00', horaFin: '17:00', duracionMin: 30,
    });
    expect(r.estado).toBe(201);
    expect(r.cuerpo).toMatchObject({ establecimiento: { id: 'hah' }, especialidad: { id: 'car', nombre: 'Cardiología' }, diasTexto: 'Martes, Jueves', cuposPorDia: 6, activa: true, citasReservadas: 0 });
    expect(r.cuerpo.cuposLibres).toBe(9 * 6); // 9 martes y jueves entre el 4/11 y el 4/12
    const establecimientos = (await pedir('GET', '/citas/establecimientos?especialidadId=car', maria)).cuerpo.map((x: any) => x.id);
    expect(establecimientos).toEqual(expect.arrayContaining(['hra', 'hah']));
    const cupos = (await pedir('GET', '/citas/cupos?especialidadId=car&establecimientoId=hah&fecha=2026-11-05', maria)).cuerpo;
    expect(cupos.map((c: any) => c.fechaHora.slice(11, 16))).toEqual(['14:00', '14:30', '15:00', '15:30', '16:00', '16:30']);
    expect(cupos[0].medico).toBe('Dr. Mario Huamán');
    expect((await pedir('GET', '/citas/admin/programaciones?establecimientoId=hah', admin)).cuerpo).toHaveLength(4);
  });

  test('CA-010-10: valida el horario antes de guardarlo', async () => {
    const base = { establecimientoId: 'hra', especialidadId: 'odo', medico: 'Dra. Prueba', consultorio: 'C-1', dias: [1], horaInicio: '08:00', horaFin: '12:00', duracionMin: 20 };
    for (const malo of [{ horaFin: '07:00' }, { dias: [] }, { dias: [8] }, { duracionMin: 5 }, { horaInicio: '8am' }, { medico: '' }]) {
      expect((await pedir('POST', '/citas/admin/programaciones', admin, { ...base, ...malo })).estado).toBe(400);
    }
    expect((await pedir('POST', '/citas/admin/programaciones', admin, { ...base, establecimientoId: 'nada' })).cuerpo.error.codigo).toBe('ESTABLECIMIENTO_NO_EXISTE');
    expect((await pedir('PATCH', '/citas/admin/programaciones/no-existe', admin, { activa: false })).estado).toBe(404);
    expect((await pedir('PATCH', '/citas/admin/programaciones/hra-ped', admin, {})).estado).toBe(400);
  });

  test('CA-010-11: cambiar el horario anula los cupos libres que sobran y conserva las citas reservadas', async () => {
    const reservada = (await pedir('POST', '/citas', maria, { cupoId: 'hra-ped-20261105-0800' })).cuerpo;
    const r = await pedir('PATCH', '/citas/admin/programaciones/hra-ped', admin, { horaInicio: '09:00', horaFin: '12:00', duracionMin: 30, medico: 'Dra. Ana Torres Vega' });
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ horaInicio: '09:00', duracionMin: 30, cuposPorDia: 6, citasReservadas: 2 });
    const cupos = (await pedir('GET', '/citas/cupos?especialidadId=ped&establecimientoId=hra&fecha=2026-11-05', maria)).cuerpo;
    // 11:00 coincide con un cupo que la semilla ya tenía OCUPADO: sigue ocupado (nunca se libera un cupo ocupado).
    expect(cupos.map((c: any) => c.fechaHora.slice(11, 16))).toEqual(['09:00', '09:30', '10:00', '10:30', '11:30']);
    expect(cupos.every((c: any) => c.medico === 'Dra. Ana Torres Vega')).toBe(true);
    // La cita de las 08:00 sigue en pie, con el médico actualizado.
    const ficha = (await pedir('GET', `/citas/${reservada.citaId}`, maria)).cuerpo;
    expect(ficha).toMatchObject({ estado: 'RESERVADA', medico: 'Dra. Ana Torres Vega' });
  });

  test('CA-010-12: desactivar un horario cierra sus cupos libres; al reactivarlo vuelven', async () => {
    const off = await pedir('PATCH', '/citas/admin/programaciones/hra-ped', admin, { activa: false });
    expect(off.cuerpo).toMatchObject({ activa: false, cuposLibres: 0, citasReservadas: 2 });
    expect((await pedir('GET', '/citas/cupos/fechas?especialidadId=ped&establecimientoId=hra', maria)).cuerpo).toEqual([]);
    expect((await pedir('GET', '/citas/admin/resumen', admin)).cuerpo.horariosActivos).toBe(11); // 11 - 1 + el de Huanta
    const on = await pedir('PATCH', '/citas/admin/programaciones/hra-ped', admin, { activa: true });
    expect(on.cuerpo.cuposLibres).toBeGreaterThan(0);
    expect((await pedir('GET', '/citas/cupos?especialidadId=ped&establecimientoId=hra&fecha=2026-11-06', maria)).cuerpo).toHaveLength(5);
  });
});
