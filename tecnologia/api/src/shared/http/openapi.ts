/**
 * Contrato OpenAPI 3.0 de la API Hampi (Sprint 2, actividad 4).
 * Se sirve en /api/docs (Swagger UI) y /api/docs/openapi.json.
 * Fuente: §5 de las specs 002, 003 y 004, §4 de la spec 005, y las specs 007 a 010.
 * La prueba pruebas/api/openapi.test.ts falla si una ruta de Express no está documentada aquí.
 */

const json = (schema: object, example?: unknown) => ({
  'application/json': { schema, ...(example !== undefined ? { example } : {}) },
});
const ref = (nombre: string) => ({ $ref: `#/components/schemas/${nombre}` });
const error = (descripcion: string, ...codigos: string[]) => ({
  description: `${descripcion}${codigos.length ? ` (${codigos.join(', ')})` : ''}`,
  content: json(ref('Error'), { error: { codigo: codigos[0] ?? 'ERROR', mensaje: descripcion } }),
});
const r401 = error('Falta el token, está vencido o fue alterado', 'SESION_REQUERIDA');
const r403 = error('El rol del usuario no tiene permiso', 'ROL_NO_AUTORIZADO');
const conToken = [{ bearerAuth: [] }];
const query = (name: string, descripcion: string, requerido = true, ejemplo?: string) => ({
  name, in: 'query', required: requerido, description: descripcion, schema: { type: 'string' }, ...(ejemplo ? { example: ejemplo } : {}),
});
const citaIdParam = { name: 'citaId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } };

export const documentoOpenApi = {
  openapi: '3.0.3',
  info: {
    title: 'Hampi Ayacucho · API del módulo de citas',
    version: '1.0.0',
    description:
      'Monolito modular con Clean Architecture (ADR-001, ADR-002). Módulos: Identidad, Portal y Citas. ' +
      'La PIDE/RENIEC y el SMS son simuladores propios (ADR-008). ' +
      'Para probar: 1) POST /identidad/registro con el ejemplo (DNI ficticio del simulador), 2) POST /identidad/sesion, 3) botón Authorize con el token.',
  },
  servers: [{ url: '/api/v1', description: 'Esta misma instancia' }],
  tags: [
    { name: 'Identidad', description: 'Registro, inicio de sesión y recuperación de contraseña (spec 002)' },
    { name: 'Portal', description: 'Tarjetas de módulos del paciente (spec 003)' },
    { name: 'Disponibilidad', description: 'Catálogo y cupos libres, con caché Redis (spec 004, ADR-004)' },
    { name: 'Citas', description: 'Reserva, ficha, cancelación y mis citas (spec 005)' },
    { name: 'Administración', description: 'Usuarios, personal por establecimiento, médicos y horarios (spec 010). Rol ADMINISTRADOR.' },
    { name: 'Admisión', description: 'Recepción: agenda del día por servicio, lectura del QR y registro de llegada (spec 007). Rol PERSONAL_SALUD.' },
    { name: 'Turnos de médicos', description: 'Médicos, rol de turnos mensual, ausencias, bloqueos y tipos de cupo (spec 012). Rol ADMINISTRADOR; cupos de ventanilla: PERSONAL_SALUD.' },
    { name: 'Médico', description: 'Mi agenda, registro de la atención (CIE-10) e historial del paciente (spec 013). Rol MEDICO.' },
  ],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['codigo', 'mensaje'],
            properties: { codigo: { type: 'string' }, mensaje: { type: 'string' } },
            additionalProperties: true,
          },
        },
      },
      Dni: { type: 'string', pattern: '^\\d{8}$', example: '70000001' },
      Rol: { type: 'string', enum: ['PACIENTE', 'PERSONAL_SALUD', 'ESPECIALISTA_GERESA', 'ADMINISTRADOR', 'MEDICO'] },
      Sesion: {
        type: 'object',
        properties: {
          token: { type: 'string' },
          expiraEn: { type: 'integer', example: 1800 },
          usuario: { type: 'object', properties: { id: { type: 'string' }, nombre: { type: 'string' }, rol: ref('Rol') } },
        },
      },
      Perfil: {
        type: 'object',
        properties: { id: { type: 'string' }, dni: ref('Dni'), nombreCompleto: { type: 'string' }, celular: { type: 'string' }, rol: ref('Rol') },
      },
      Especialidad: { type: 'object', properties: { id: { type: 'string' }, nombre: { type: 'string' } }, example: { id: 'ped', nombre: 'Pediatría' } },
      Establecimiento: {
        type: 'object',
        properties: { id: { type: 'string' }, nombre: { type: 'string' }, nivel: { type: 'string' }, provincia: { type: 'string' } },
        example: { id: 'hra', nombre: 'Hospital Regional de Ayacucho', nivel: 'II-2', provincia: 'Huamanga' },
      },
      CupoLibre: {
        type: 'object',
        properties: { id: { type: 'string' }, fechaHora: { type: 'string', format: 'date-time' }, consultorio: { type: 'string' }, medico: { type: 'string' } },
        example: { id: 'c-0012', fechaHora: '2026-11-05T08:20:00-05:00', consultorio: 'Consultorio 3', medico: 'Dra. Ana Torres' },
      },
      EstadoCita: { type: 'string', enum: ['RESERVADA', 'CANCELADA', 'ATENDIDA', 'NO_ASISTIO'] },
      ConteoCitas: {
        type: 'object',
        properties: {
          citas: { type: 'integer', description: 'No canceladas' }, atendidas: { type: 'integer' }, noLlegaron: { type: 'integer' },
          enEspera: { type: 'integer' }, porLlegar: { type: 'integer' }, canceladas: { type: 'integer' },
        },
      },
      InformeCitas: {
        type: 'object',
        description: 'Spec 009: solo cifras agregadas, sin nombres ni DNI de pacientes (RI-03)',
        properties: {
          establecimiento: { type: 'object', properties: { id: { type: 'string' }, nombre: { type: 'string' } } },
          servicio: { type: 'object', properties: { id: { type: 'string' }, nombre: { type: 'string' } } },
          desde: { type: 'string', format: 'date' }, hasta: { type: 'string', format: 'date' }, generadoEn: { type: 'string' },
          totales: { allOf: [ref('ConteoCitas'), { type: 'object', properties: { reprogramadas: { type: 'integer' } } }] },
          asistencia: { type: 'number', nullable: true, example: 85.7, description: 'atendidas ÷ (atendidas + no llegaron) en % (RI-05)' },
          horaPico: { type: 'object', nullable: true, properties: { hora: { type: 'string', example: '09:00' }, citas: { type: 'integer' } } },
          porDia: { type: 'array', items: { allOf: [{ type: 'object', properties: { fecha: { type: 'string', format: 'date' } } }, ref('ConteoCitas')] } },
          porHora: { type: 'array', items: { type: 'object', properties: { hora: { type: 'string' }, citas: { type: 'integer' } } } },
        },
      },
      CitaDeAgenda: {
        type: 'object',
        properties: {
          citaId: { type: 'string' }, codigo: { type: 'string', example: 'HAMPI-7D73A2B1' },
          fechaHora: { type: 'string', example: '2026-11-23T09:00:00-05:00' },
          paciente: { type: 'string' }, dni: { type: 'string' }, consultorio: { type: 'string' }, medico: { type: 'string' },
          estado: ref('EstadoCita'),
          estadoAdmision: { type: 'string', enum: ['POR_LLEGAR', 'EN_ESPERA', 'ATENDIDA', 'NO_LLEGO', 'CANCELADA'] },
          llegadaEn: { type: 'string', nullable: true },
        },
      },
      Ficha: {
        type: 'object',
        properties: {
          citaId: { type: 'string' },
          codigo: { type: 'string', pattern: '^HAMPI-[0-9A-F]{8}$' },
          estado: ref('EstadoCita'),
          paciente: { type: 'string' },
          especialidad: { type: 'string' },
          establecimiento: { type: 'string' },
          consultorio: { type: 'string' },
          medico: { type: 'string' },
          fechaHora: { type: 'string', format: 'date-time' },
          qr: { type: 'string', description: 'Imagen PNG en data URL' },
          notificacion: { type: 'string', enum: ['ENVIADA', 'PENDIENTE'] },
          especialidadId: { type: 'string', example: 'ped' },
          establecimientoId: { type: 'string', example: 'hra' },
          reprogramacionesRestantes: { type: 'integer', minimum: 0, maximum: 2, description: 'Spec 008 · RR-03' },
        },
      },
      ResumenCita: {
        type: 'object',
        properties: {
          citaId: { type: 'string' }, codigo: { type: 'string' }, especialidad: { type: 'string' },
          establecimiento: { type: 'string' }, fechaHora: { type: 'string', format: 'date-time' }, estado: ref('EstadoCita'),
        },
      },
      UsuarioAdmin: {
        type: 'object',
        description: 'Spec 010: cuenta vista por el administrador (nunca incluye la contraseña)',
        properties: {
          id: { type: 'string' }, dni: ref('Dni'), nombreCompleto: { type: 'string' }, rol: ref('Rol'),
          celular: { type: 'string' }, correo: { type: 'string', nullable: true }, activo: { type: 'boolean' }, bloqueada: { type: 'boolean' },
        },
      },
      Programacion: {
        type: 'object',
        description: 'Spec 010: horario de atención de un médico; de él salen los cupos de los próximos 30 días',
        properties: {
          id: { type: 'string', example: 'hra-ped' },
          establecimiento: { type: 'object', properties: { id: { type: 'string' }, nombre: { type: 'string' } } },
          especialidad: { type: 'object', properties: { id: { type: 'string' }, nombre: { type: 'string' } } },
          medico: { type: 'string', example: 'Dra. Ana Torres' }, consultorio: { type: 'string', example: 'Consultorio 3' },
          dias: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 7 }, example: [1, 2, 3, 4, 5, 6] },
          diasTexto: { type: 'string' }, horaInicio: { type: 'string', example: '08:00' }, horaFin: { type: 'string', example: '13:00' },
          duracionMin: { type: 'integer', example: 20 }, cuposPorDia: { type: 'integer' }, activa: { type: 'boolean' },
          cuposLibres: { type: 'integer' }, citasReservadas: { type: 'integer' },
        },
      },
      CambiosProgramacion: {
        type: 'object',
        properties: {
          medico: { type: 'string' }, consultorio: { type: 'string' },
          dias: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 7 } },
          horaInicio: { type: 'string', pattern: '^\\d{2}:\\d{2}$' }, horaFin: { type: 'string', pattern: '^\\d{2}:\\d{2}$' },
          duracionMin: { type: 'integer', minimum: 10, maximum: 60 }, activa: { type: 'boolean' },
        },
      },
      Medico: {
        type: 'object',
        description: 'Spec 012 · RT-01: médico con su colegiatura (CMP) y el servicio donde pasa consulta',
        properties: {
          id: { type: 'string', example: 'med-rquispe' }, cmp: { type: 'string', example: '045821' }, nombres: { type: 'string', example: 'Dra. Rocío Quispe Huamán' },
          dni: { type: 'string', nullable: true, description: 'DNI de su cuenta MEDICO (spec 013)' },
          establecimientoId: { type: 'string', example: 'hra' }, especialidadId: { type: 'string', example: 'mg' },
          consultorio: { type: 'string', example: 'Consultorio 11' }, duracionMin: { type: 'integer', minimum: 10, maximum: 60, example: 20 }, activo: { type: 'boolean' },
        },
      },
      Sincronizacion: {
        type: 'object',
        description: 'Spec 012 · RT-11 y RT-12: qué pasó con los cupos y las citas al guardar el cambio',
        properties: {
          cuposOfrecidos: { type: 'integer' }, cuposAnulados: { type: 'integer' }, citasAfectadas: { type: 'integer', description: 'Quedaron por reprogramar' },
          citasRestablecidas: { type: 'integer' }, avisosEnviados: { type: 'integer', description: 'SMS enviados a los pacientes afectados' },
        },
      },
      Atencion: {
        type: 'object',
        description: 'Spec 013 · RM-06 y RM-07: lo que el médico registra al atender',
        required: ['motivo', 'diagnosticos', 'indicaciones'],
        properties: {
          motivo: { type: 'string', maxLength: 300 }, indicaciones: { type: 'string', maxLength: 1000 },
          diagnosticos: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string', example: 'J02.9' }, description: 'Códigos del catálogo CIE-10' },
          signos: {
            type: 'object',
            properties: {
              presionSistolica: { type: 'number' }, presionDiastolica: { type: 'number' }, frecuenciaCardiaca: { type: 'number' },
              temperatura: { type: 'number' }, saturacion: { type: 'number' }, pesoKg: { type: 'number' }, tallaCm: { type: 'number' },
            },
          },
          proximoControlDias: { type: 'integer', minimum: 1, maximum: 180, nullable: true },
        },
      },
      Modulo: {
        type: 'object',
        properties: {
          clave: { type: 'string' }, nombre: { type: 'string' }, descripcion: { type: 'string' },
          estado: { type: 'string', enum: ['ACTIVO', 'PROXIMAMENTE'] }, ruta: { type: 'string' },
        },
      },
    },
  },
  paths: {
    '/identidad/registro/verificar': {
      post: {
        tags: ['Identidad'],
        summary: 'Verificar DNI y fecha de nacimiento contra RENIEC (simulado) antes de crear la cuenta',
        requestBody: {
          required: true,
          content: json({ type: 'object', required: ['dni', 'fechaNacimiento'], properties: { dni: ref('Dni'), fechaNacimiento: { type: 'string', format: 'date' } } },
            { dni: '70000002', fechaNacimiento: '1985-11-02' }),
        },
        responses: {
          200: { description: 'Identidad válida', content: json({ type: 'object', properties: { nombreCompleto: { type: 'string' } } }) },
          400: error('Formato inválido', 'DATOS_INVALIDOS'),
          409: error('El DNI no existe, la fecha no coincide o tiene restricción', 'IDENTIDAD_NO_VALIDA', 'DNI_RESTRINGIDO'),
          503: error('RENIEC no responde', 'SERVICIO_IDENTIDAD_NO_DISPONIBLE'),
        },
      },
    },
    '/identidad/registro': {
      post: {
        tags: ['Identidad'],
        summary: 'Crear cuenta de paciente (HU10)',
        requestBody: {
          required: true,
          content: json({
            type: 'object',
            required: ['dni', 'fechaNacimiento', 'celular', 'contrasena', 'aceptaTratamientoDatos'],
            properties: {
              dni: ref('Dni'), fechaNacimiento: { type: 'string', format: 'date' }, celular: { type: 'string', pattern: '^9\\d{8}$' },
              correo: { type: 'string', format: 'email' }, contrasena: { type: 'string', minLength: 8 }, aceptaTratamientoDatos: { type: 'boolean' },
            },
          }, { dni: '70000002', fechaNacimiento: '1985-11-02', celular: '987111222', contrasena: 'Hampi2026', aceptaTratamientoDatos: true }),
        },
        responses: {
          201: { description: 'Cuenta creada', content: json({ type: 'object', properties: { usuarioId: { type: 'string' }, nombreCompleto: { type: 'string' }, rol: ref('Rol') } }) },
          400: error('Datos inválidos o sin consentimiento', 'DATOS_INVALIDOS', 'CONSENTIMIENTO_REQUERIDO'),
          409: error('Identidad no válida, DNI restringido o cuenta existente', 'IDENTIDAD_NO_VALIDA', 'DNI_RESTRINGIDO', 'CUENTA_EXISTENTE'),
          503: error('RENIEC no responde', 'SERVICIO_IDENTIDAD_NO_DISPONIBLE'),
        },
      },
    },
    '/identidad/sesion': {
      post: {
        tags: ['Identidad'],
        summary: 'Iniciar sesión con número de documento y contraseña',
        requestBody: {
          required: true,
          content: json({ type: 'object', required: ['numeroDocumento', 'contrasena'], properties: { numeroDocumento: ref('Dni'), contrasena: { type: 'string' } } },
            { numeroDocumento: '70000002', contrasena: 'Hampi2026' }),
        },
        responses: {
          200: { description: 'Token JWT válido por 30 minutos', content: json(ref('Sesion')) },
          401: error('Credenciales incorrectas', 'CREDENCIALES_INVALIDAS'),
          423: error('Cuenta bloqueada 15 minutos tras 5 intentos fallidos', 'CUENTA_BLOQUEADA'),
        },
      },
    },
    '/identidad/recuperacion': {
      post: {
        tags: ['Identidad'],
        summary: 'Solicitar un código de recuperación por SMS (HU11)',
        requestBody: { required: true, content: json({ type: 'object', required: ['numeroDocumento'], properties: { numeroDocumento: ref('Dni') } }, { numeroDocumento: '70000001' }) },
        responses: {
          202: { description: 'Siempre 202, exista o no la cuenta', content: json({ type: 'object', properties: { mensaje: { type: 'string' }, celular: { type: 'string', example: '*****4321' } } }) },
        },
      },
    },
    '/identidad/recuperacion/confirmar': {
      post: {
        tags: ['Identidad'],
        summary: 'Cambiar la contraseña con el código recibido',
        requestBody: {
          required: true,
          content: json({ type: 'object', required: ['numeroDocumento', 'codigo', 'nuevaContrasena'], properties: { numeroDocumento: ref('Dni'), codigo: { type: 'string', pattern: '^\\d{6}$' }, nuevaContrasena: { type: 'string' } } }),
        },
        responses: {
          204: { description: 'Contraseña cambiada' },
          400: error('Código incorrecto', 'CODIGO_INVALIDO'),
          410: error('Código vencido (10 minutos)', 'CODIGO_VENCIDO'),
          429: error('Demasiados intentos', 'INTENTOS_AGOTADOS'),
        },
      },
    },
    '/identidad/yo': {
      get: {
        tags: ['Identidad'], summary: 'Perfil del usuario autenticado', security: conToken,
        responses: { 200: { description: 'Perfil', content: json(ref('Perfil')) }, 401: r401 },
      },
    },
    '/portal/modulos': {
      get: {
        tags: ['Portal'], summary: 'Tarjetas de módulos según el rol', security: conToken,
        responses: {
          200: { description: 'Usuario y módulos', content: json({ type: 'object', properties: { usuario: { type: 'object' }, modulos: { type: 'array', items: ref('Modulo') } } }) },
          401: r401,
        },
      },
    },
    '/citas/especialidades': {
      get: {
        tags: ['Disponibilidad'], summary: 'Especialidades con atención', security: conToken,
        responses: { 200: { description: 'Lista de especialidades', content: json({ type: 'array', items: ref('Especialidad') }) }, 401: r401, 403: r403 },
      },
    },
    '/citas/establecimientos': {
      get: {
        tags: ['Disponibilidad'], summary: 'Establecimientos que atienden una especialidad (RN-08)', security: conToken,
        parameters: [query('especialidadId', 'Id de la especialidad', true, 'ped')],
        responses: {
          200: { description: 'Lista de establecimientos', content: json({ type: 'array', items: ref('Establecimiento') }) },
          400: error('Falta el parámetro', 'DATOS_INVALIDOS'), 401: r401, 403: r403, 404: error('Especialidad inexistente'),
        },
      },
    },
    '/citas/cupos': {
      get: {
        tags: ['Disponibilidad'],
        summary: 'Cupos libres de un día (HU01). Respuesta cacheada en Redis (ADR-004)',
        description: 'Los cupos libres de cada día se guardan en caché 60 s y se invalidan al reservar o cancelar. Las estadísticas de aciertos se ven en GET /salud.',
        security: conToken,
        parameters: [
          query('especialidadId', 'Id de la especialidad', true, 'ped'),
          query('establecimientoId', 'Id del establecimiento', true, 'hra'),
          query('fecha', 'Fecha AAAA-MM-DD (hasta 30 días, RN-06)', true),
        ],
        responses: {
          200: {
            description: 'Cupos libres ordenados por hora',
            content: json({ type: 'array', items: ref('CupoLibre') }),
          },
          400: error('Parámetros faltantes o fecha inválida', 'DATOS_INVALIDOS'), 401: r401, 403: r403, 404: error('Especialidad o establecimiento inexistente'),
        },
      },
    },
    '/citas/cupos/fechas': {
      get: {
        tags: ['Disponibilidad'], summary: 'Fechas con al menos un cupo libre (calendario)', security: conToken,
        parameters: [query('especialidadId', 'Id de la especialidad', true, 'ped'), query('establecimientoId', 'Id del establecimiento', true, 'hra')],
        responses: {
          200: { description: 'Fechas AAAA-MM-DD', content: json({ type: 'array', items: { type: 'string', format: 'date' } }) },
          400: error('Parámetros faltantes', 'DATOS_INVALIDOS'), 401: r401, 403: r403,
        },
      },
    },
    '/citas': {
      post: {
        tags: ['Citas'], summary: 'Reservar una cita (HU02, HU03)', security: conToken,
        requestBody: { required: true, content: json({ type: 'object', required: ['cupoId'], properties: { cupoId: { type: 'string' } } }) },
        responses: {
          201: { description: 'Cita reservada; se envía el SMS de confirmación', content: json(ref('Ficha')) },
          400: error('Falta cupoId', 'DATOS_INVALIDOS'), 401: r401, 403: r403,
          404: error('Cupo inexistente', 'CUPO_NO_EXISTE'),
          409: error('Regla de negocio incumplida', 'CUPO_NO_DISPONIBLE', 'CUPO_VENCIDO', 'CITA_DUPLICADA', 'LIMITE_CITAS', 'IDENTIDAD_NO_VALIDA'),
          503: error('RENIEC no responde (RN-14)', 'SERVICIO_IDENTIDAD_NO_DISPONIBLE'),
        },
      },
    },
    '/citas/mias': {
      get: {
        tags: ['Citas'], summary: 'Mis citas, próximas primero', security: conToken,
        parameters: [{ name: 'estado', in: 'query', required: false, schema: ref('EstadoCita') }],
        responses: { 200: { description: 'Citas del paciente', content: json({ type: 'array', items: ref('ResumenCita') }) }, 401: r401, 403: r403 },
      },
    },
    '/citas/{citaId}': {
      get: {
        tags: ['Citas'], summary: 'Ver la ficha de una cita', security: conToken, parameters: [citaIdParam],
        responses: { 200: { description: 'Ficha', content: json(ref('Ficha')) }, 401: r401, 403: r403, 404: error('No existe o no es del paciente', 'CITA_NO_EXISTE') },
      },
    },
    '/citas/{citaId}/ficha.pdf': {
      get: {
        tags: ['Citas'], summary: 'Descargar la ficha en PDF (RF03)', security: conToken, parameters: [citaIdParam],
        responses: {
          200: { description: 'Ficha en PDF', content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } },
          401: r401, 403: r403, 404: error('No existe o no es del paciente', 'CITA_NO_EXISTE'),
        },
      },
    },
    '/citas/{citaId}/cancelar': {
      patch: {
        tags: ['Citas'], summary: 'Cancelar una cita hasta 2 horas antes (RN-15)', security: conToken, parameters: [citaIdParam],
        responses: {
          200: { description: 'Cita cancelada; el cupo vuelve a estar libre', content: json(ref('Ficha')) },
          401: r401, 403: r403, 404: error('No existe o no es del paciente', 'CITA_NO_EXISTE'),
          409: error('No se puede cancelar', 'CITA_NO_RESERVADA', 'CITA_ATENDIDA', 'FUERA_DE_PLAZO'),
        },
      },
    },
    // Spec 008 · Reprogramar cita
    '/citas/{citaId}/reprogramar': {
      patch: {
        tags: ['Citas'],
        summary: 'Reprogramar una cita a otro horario del mismo servicio (spec 008)',
        description: 'Hasta 2 horas antes y como máximo 2 veces por cita. El código QR no cambia y se envía un SMS con la nueva fecha. Si otro paciente gana el nuevo cupo, la cita sigue como estaba (RR-08).',
        security: conToken, parameters: [citaIdParam],
        requestBody: { required: true, content: json({ type: 'object', required: ['cupoId'], properties: { cupoId: { type: 'string' } } }) },
        responses: {
          200: { description: 'Cita reprogramada; el cupo anterior vuelve a estar libre', content: json(ref('Ficha')) },
          400: error('Falta cupoId', 'DATOS_INVALIDOS'), 401: r401, 403: r403,
          404: error('Cita o cupo inexistente', 'CITA_NO_EXISTE', 'CUPO_NO_EXISTE'),
          409: error('Regla de negocio incumplida', 'CUPO_NO_DISPONIBLE', 'FUERA_DE_PLAZO', 'LIMITE_REPROGRAMACIONES', 'OTRO_SERVICIO',
            'MISMO_CUPO', 'CUPO_VENCIDO', 'FUERA_DE_APERTURA', 'CITA_DUPLICADA', 'CITA_NO_RESERVADA', 'CITA_ATENDIDA', 'LLEGADA_YA_REGISTRADA', 'CITA_CAMBIADA'),
        },
      },
    },
      // Spec 007 · Admisión con QR
    '/citas/admision/servicios': {
      get: {
        tags: ['Admisión'], summary: 'Establecimiento del personal y servicios que atiende (RA-01)', security: conToken,
        responses: { 200: { description: 'Establecimiento y especialidades' }, 401: r401, 403: error('Rol no autorizado o cuenta sin establecimiento', 'ROL_NO_AUTORIZADO', 'SIN_ESTABLECIMIENTO') },
      },
    },
    '/citas/admision/agenda': {
      get: {
        tags: ['Admisión'], summary: 'Citas de hoy de un servicio, con resumen (RA-02)', security: conToken,
        parameters: [
          query('especialidadId', 'Servicio elegido por la recepción', true, 'ped'),
          query('fecha', 'Otro día AAAA-MM-DD de los próximos 7, solo para consultar (RA-06). Por defecto, hoy', false),
        ],
        responses: {
          200: { description: 'Agenda del día', content: json({ type: 'object', properties: { fecha: { type: 'string' }, soloConsulta: { type: 'boolean' }, resumen: { type: 'object' }, citas: { type: 'array', items: ref('CitaDeAgenda') } } }) },
          400: error('Falta el servicio o la fecha no es válida', 'ESPECIALIDAD_REQUERIDA', 'DATOS_INVALIDOS', 'FECHA_FUERA_DE_RANGO'), 401: r401, 403: r403, 404: error('El establecimiento no atiende ese servicio', 'SERVICIO_NO_EXISTE'),
        },
      },
    },
    '/citas/admision/dias': {
      get: {
        tags: ['Admisión'], summary: 'Hoy y los próximos 7 días de atención, con cuántas citas tiene cada uno (RA-06)', security: conToken,
        parameters: [query('especialidadId', 'Servicio elegido por la recepción', true, 'ped')],
        responses: {
          200: { description: 'Días', content: json({ type: 'array', items: { type: 'object', properties: { fecha: { type: 'string', format: 'date' }, hoy: { type: 'boolean' }, citas: { type: 'integer' } } } }) },
          400: error('Falta el servicio', 'ESPECIALIDAD_REQUERIDA'), 401: r401, 403: r403, 404: error('El establecimiento no atiende ese servicio', 'SERVICIO_NO_EXISTE'),
        },
      },
    },
    // Spec 009 · Informes del personal de salud
    '/citas/admision/informe': {
      get: {
        tags: ['Admisión'], summary: 'Informe de citas de un servicio en un rango de fechas (spec 009)',
        description: 'Solo del establecimiento del personal (RI-01). Máximo 31 días, entre un año atrás y 7 días adelante (RI-02). Sin datos personales de pacientes (RI-03).',
        security: conToken,
        parameters: [
          query('especialidadId', 'Servicio del establecimiento', true, 'ped'),
          query('desde', 'Primer día AAAA-MM-DD. Por defecto, 6 días antes de «hasta»', false),
          query('hasta', 'Último día AAAA-MM-DD. Por defecto, hoy', false),
        ],
        responses: {
          200: { description: 'Informe', content: json(ref('InformeCitas')) },
          400: error('Falta el servicio o el rango no es válido', 'ESPECIALIDAD_REQUERIDA', 'DATOS_INVALIDOS', 'RANGO_INVALIDO', 'RANGO_DEMASIADO_LARGO', 'FECHA_FUERA_DE_RANGO'),
          401: r401, 403: r403, 404: error('El establecimiento no atiende ese servicio', 'SERVICIO_NO_EXISTE'),
        },
      },
    },
    '/citas/admision/informe.csv': {
      get: {
        tags: ['Admisión'], summary: 'El mismo informe en CSV para Excel (RI-06)', security: conToken,
        parameters: [
          query('especialidadId', 'Servicio del establecimiento', true, 'ped'),
          query('desde', 'Primer día AAAA-MM-DD', false),
          query('hasta', 'Último día AAAA-MM-DD', false),
        ],
        responses: {
          200: { description: 'CSV separado por «;» con BOM UTF-8', content: { 'text/csv': { schema: { type: 'string' } } } },
          400: error('Falta el servicio o el rango no es válido', 'ESPECIALIDAD_REQUERIDA', 'DATOS_INVALIDOS', 'RANGO_INVALIDO', 'RANGO_DEMASIADO_LARGO', 'FECHA_FUERA_DE_RANGO'),
          401: r401, 403: r403, 404: error('El establecimiento no atiende ese servicio', 'SERVICIO_NO_EXISTE'),
        },
      },
    },
    '/citas/admision/codigo/{codigo}': {
      get: {
        tags: ['Admisión'], summary: 'Buscar la cita por el código del QR (RN-12)', security: conToken,
        parameters: [{ name: 'codigo', in: 'path', required: true, schema: { type: 'string', example: 'HAMPI-7D73A2B1' } }],
        responses: {
          200: { description: 'Cita, si se puede registrar la llegada y el motivo si no', content: json(ref('CitaDeAgenda')) },
          400: error('Formato de código inválido', 'CODIGO_INVALIDO'), 401: r401, 403: r403, 404: error('No existe', 'CITA_NO_EXISTE'),
        },
      },
    },
    '/citas/admision/{citaId}/llegada': {
      post: {
        tags: ['Admisión'], summary: 'Registrar la llegada del paciente (RA-01 a RA-04)', security: conToken, parameters: [citaIdParam],
        responses: {
          200: { description: 'Paciente en espera', content: json(ref('CitaDeAgenda')) },
          401: r401, 403: r403, 404: error('No existe o es de otro establecimiento', 'CITA_NO_EXISTE'),
          409: error('No se puede registrar', 'CITA_NO_RESERVADA', 'LLEGADA_YA_REGISTRADA', 'CITA_DE_OTRO_DIA', 'FUERA_DE_TOLERANCIA'),
        },
      },
    },
    '/citas/admision/{citaId}/atencion': {
      post: {
        tags: ['Admisión'], summary: 'Marcar la cita como atendida (RA-05, RN-04)', security: conToken, parameters: [citaIdParam],
        responses: {
          200: { description: 'Cita atendida', content: json(ref('CitaDeAgenda')) },
          401: r401, 403: r403, 404: error('No existe o es de otro establecimiento', 'CITA_NO_EXISTE'),
          409: error('No se puede atender', 'SIN_LLEGADA', 'CITA_NO_RESERVADA'),
        },
      },
    },
    // Spec 010 · Administración (rol ADMINISTRADOR)
    '/identidad/admin/resumen': {
      get: {
        tags: ['Administración'], summary: 'Cuentas por rol, bloqueadas y desactivadas (RAD-01)', security: conToken,
        responses: {
          200: { description: 'Resumen', content: json({ type: 'object', properties: { porRol: { type: 'object', additionalProperties: { type: 'integer' } }, bloqueadas: { type: 'integer' }, desactivadas: { type: 'integer' } } }) },
          401: r401, 403: r403,
        },
      },
    },
    '/identidad/admin/usuarios': {
      get: {
        tags: ['Administración'], summary: 'Buscar cuentas por DNI o nombre y filtrar por rol (RAD-02; máximo 50)', security: conToken,
        parameters: [query('buscar', 'DNI o parte del nombre', false, 'quispe'), query('rol', 'Rol', false, 'PERSONAL_SALUD')],
        responses: {
          200: { description: 'Cuentas', content: json({ type: 'object', properties: { total: { type: 'integer' }, usuarios: { type: 'array', items: ref('UsuarioAdmin') } } }) },
          400: error('Rol inválido', 'ROL_INVALIDO'), 401: r401, 403: r403,
        },
      },
      post: {
        tags: ['Administración'], summary: 'Crear la cuenta de una persona del personal o de otro administrador (RAD-03)', security: conToken,
        requestBody: {
          required: true,
          content: json({
            type: 'object', required: ['dni', 'nombres', 'apellidoPaterno', 'celular', 'rol', 'contrasena'],
            properties: {
              dni: ref('Dni'), nombres: { type: 'string' }, apellidoPaterno: { type: 'string' }, apellidoMaterno: { type: 'string' },
              celular: { type: 'string' }, correo: { type: 'string' }, rol: ref('Rol'), contrasena: { type: 'string' },
            },
          }, { dni: '70000090', nombres: 'Rosa', apellidoPaterno: 'Demo', apellidoMaterno: 'Hampi', celular: '999999999', rol: 'PERSONAL_SALUD', contrasena: 'Hampi2026' }),
        },
        responses: {
          201: { description: 'Cuenta creada', content: json(ref('UsuarioAdmin')) },
          400: error('Datos inválidos', 'DATOS_INVALIDOS', 'ROL_INVALIDO'), 401: r401, 403: r403, 409: error('El DNI ya tiene cuenta', 'CUENTA_EXISTENTE'),
        },
      },
    },
    '/identidad/admin/usuarios/{usuarioId}': {
      patch: {
        tags: ['Administración'], summary: 'Cambiar el rol o activar/desactivar una cuenta (RAD-04, RAD-05)', security: conToken,
        parameters: [{ name: 'usuarioId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, content: json({ type: 'object', properties: { rol: ref('Rol'), activo: { type: 'boolean' } } }, { activo: false }) },
        responses: {
          200: { description: 'Cuenta actualizada', content: json(ref('UsuarioAdmin')) },
          400: error('Datos inválidos', 'DATOS_INVALIDOS', 'ROL_INVALIDO'), 401: r401, 403: r403, 404: error('No existe', 'USUARIO_NO_EXISTE'),
          409: error('No puedes quitarte tu propio acceso', 'PROPIA_CUENTA'),
        },
      },
    },
    '/identidad/admin/usuarios/{usuarioId}/desbloquear': {
      post: {
        tags: ['Administración'], summary: 'Quitar el bloqueo por intentos fallidos (RAD-05, RI-08)', security: conToken,
        parameters: [{ name: 'usuarioId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Cuenta desbloqueada', content: json(ref('UsuarioAdmin')) }, 401: r401, 403: r403, 404: error('No existe', 'USUARIO_NO_EXISTE') },
      },
    },
    '/identidad/admin/usuarios/{usuarioId}/contrasena': {
      post: {
        tags: ['Administración'], summary: 'Restablecer la contraseña de una cuenta (RAD-05, RI-05)', security: conToken,
        parameters: [{ name: 'usuarioId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, content: json({ type: 'object', required: ['contrasena'], properties: { contrasena: { type: 'string' } } }, { contrasena: 'Nueva2026' }) },
        responses: { 200: { description: 'Contraseña cambiada', content: json(ref('UsuarioAdmin')) }, 400: error('Contraseña débil', 'DATOS_INVALIDOS'), 401: r401, 403: r403, 404: error('No existe', 'USUARIO_NO_EXISTE') },
      },
    },
    '/citas/admin/resumen': {
      get: {
        tags: ['Administración'], summary: 'Citas de hoy y de los próximos 7 días, ocupación por establecimiento y horarios activos (RAD-01)', security: conToken,
        responses: { 200: { description: 'Resumen', content: json({ type: 'object' }) }, 401: r401, 403: r403 },
      },
    },
    '/citas/admin/catalogo': {
      get: {
        tags: ['Administración'], summary: 'Todas las especialidades y establecimientos', security: conToken,
        responses: { 200: { description: 'Catálogo', content: json({ type: 'object', properties: { especialidades: { type: 'array', items: ref('Especialidad') }, establecimientos: { type: 'array', items: ref('Establecimiento') } } }) }, 401: r401, 403: r403 },
      },
    },
    '/citas/admin/personal': {
      get: {
        tags: ['Administración'], summary: 'Establecimiento asignado a cada persona del personal de salud (RAD-06)', security: conToken,
        responses: { 200: { description: 'Asignaciones', content: json({ type: 'array', items: { type: 'object', properties: { dni: ref('Dni'), establecimientoId: { type: 'string' } } } }) }, 401: r401, 403: r403 },
      },
    },
    '/citas/admin/personal/{dni}': {
      put: {
        tags: ['Administración'], summary: 'Asignar (o quitar, con null) el establecimiento de una persona del personal (RAD-06)', security: conToken,
        parameters: [{ name: 'dni', in: 'path', required: true, schema: ref('Dni') }],
        requestBody: { required: true, content: json({ type: 'object', properties: { establecimientoId: { type: 'string', nullable: true } } }, { establecimientoId: 'hah' }) },
        responses: {
          200: { description: 'Asignación guardada', content: json({ type: 'object', properties: { dni: ref('Dni'), establecimientoId: { type: 'string', nullable: true } } }) },
          400: error('DNI inválido', 'DATOS_INVALIDOS'), 401: r401, 403: r403, 404: error('El establecimiento no existe', 'ESTABLECIMIENTO_NO_EXISTE'),
        },
      },
    },
    '/citas/admin/programaciones': {
      get: {
        tags: ['Administración'], summary: 'Médicos y horarios de atención, con sus cupos libres y citas reservadas (RAD-10)', security: conToken,
        parameters: [query('establecimientoId', 'Solo de un establecimiento', false, 'hra')],
        responses: { 200: { description: 'Horarios', content: json({ type: 'array', items: ref('Programacion') }) }, 401: r401, 403: r403 },
      },
      post: {
        tags: ['Administración'], summary: 'Crear un horario y generar sus cupos de los próximos 30 días (RAD-07, RAD-09)', security: conToken,
        requestBody: {
          required: true,
          content: json({ allOf: [{ type: 'object', required: ['establecimientoId', 'especialidadId', 'medico', 'consultorio', 'dias', 'horaInicio', 'horaFin', 'duracionMin'], properties: { establecimientoId: { type: 'string' }, especialidadId: { type: 'string' } } }, ref('CambiosProgramacion')] },
            { establecimientoId: 'hah', especialidadId: 'car', medico: 'Dr. Mario Huamán', consultorio: 'Consultorio 6', dias: [2, 4], horaInicio: '14:00', horaFin: '17:00', duracionMin: 30 }),
        },
        responses: {
          201: { description: 'Horario creado', content: json(ref('Programacion')) },
          400: error('Datos inválidos', 'DATOS_INVALIDOS'), 401: r401, 403: r403, 404: error('No existe', 'ESTABLECIMIENTO_NO_EXISTE', 'ESPECIALIDAD_NO_EXISTE'),
        },
      },
    },
    '/citas/admin/programaciones/{programacionId}': {
      patch: {
        tags: ['Administración'], summary: 'Cambiar médico, consultorio, días, horas o duración, o activar/desactivar (RAD-08, RAD-09)', security: conToken,
        description: 'Los cupos libres que ya no entran en el horario se anulan; las citas reservadas se conservan.',
        parameters: [{ name: 'programacionId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, content: json(ref('CambiosProgramacion'), { activa: false }) },
        responses: {
          200: { description: 'Horario actualizado', content: json(ref('Programacion')) },
          400: error('Datos inválidos', 'DATOS_INVALIDOS'), 401: r401, 403: r403, 404: error('No existe', 'PROGRAMACION_NO_EXISTE'),
        },
      },
    },

    // ===== Spec 012 · Turnos de médicos =====
    '/citas/admin/turnos/definiciones': {
      get: {
        tags: ['Turnos de médicos'], summary: 'Tipos de turno (M, T, GD, GN, L), tipos de ausencia, canales de cupo y tope de horas', security: conToken,
        responses: { 200: { description: 'Definiciones', content: json({ type: 'object' }) }, 401: r401, 403: r403 },
      },
    },
    '/citas/admin/medicos': {
      get: {
        tags: ['Turnos de médicos'], summary: 'Médicos de la red, por establecimiento y servicio (RT-01)', security: conToken,
        parameters: [query('establecimientoId', 'Establecimiento', false, 'hra'), query('especialidadId', 'Servicio', false, 'mg')],
        responses: { 200: { description: 'Médicos', content: json({ type: 'array', items: ref('Medico') }) }, 401: r401, 403: r403 },
      },
      post: {
        tags: ['Turnos de médicos'], summary: 'Registrar un médico con su CMP (RT-01)', security: conToken,
        requestBody: { required: true, content: json(ref('Medico'), { cmp: '061001', nombres: 'Dra. Ana Prado', dni: null, establecimientoId: 'hra', especialidadId: 'mg', consultorio: 'Consultorio 14', duracionMin: 20 }) },
        responses: {
          201: { description: 'Médico creado', content: json(ref('Medico')) }, 400: error('Datos inválidos', 'DATOS_INVALIDOS'), 401: r401, 403: r403,
          404: error('No existe', 'ESTABLECIMIENTO_NO_EXISTE', 'SERVICIO_NO_EXISTE'), 409: error('Repetido', 'CMP_EXISTENTE', 'DNI_MEDICO_EXISTENTE'),
        },
      },
    },
    '/citas/admin/medicos/{medicoId}': {
      patch: {
        tags: ['Turnos de médicos'], summary: 'Cambiar CMP, nombre, DNI de su cuenta, consultorio, duración o activarlo/desactivarlo (rehace sus cupos)', security: conToken,
        parameters: [{ name: 'medicoId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, content: json({ type: 'object' }, { consultorio: 'Consultorio 15' }) },
        responses: { 200: { description: 'Médico y resultado de la sincronización', content: json(ref('Sincronizacion')) }, 400: error('Datos inválidos', 'DATOS_INVALIDOS'), 401: r401, 403: r403, 404: error('No existe', 'MEDICO_NO_EXISTE') },
      },
    },
    '/citas/admin/rol': {
      get: {
        tags: ['Turnos de médicos'], summary: 'Rol del mes de un servicio: un renglón por médico, una columna por día (RT-13)', security: conToken,
        parameters: [query('establecimientoId', 'Establecimiento', true, 'hra'), query('especialidadId', 'Servicio', true, 'mg'), query('mes', 'AAAA-MM', false, '2026-12')],
        responses: { 200: { description: 'Rol mensual', content: json({ type: 'object' }) }, 400: error('Falta el servicio', 'DATOS_INVALIDOS'), 401: r401, 403: r403 },
      },
    },
    '/citas/admin/rol/copiar': {
      post: {
        tags: ['Turnos de médicos'], summary: 'Copiar el rol del mes anterior a los días vacíos (RT-14)', security: conToken,
        requestBody: { required: true, content: json({ type: 'object', properties: { establecimientoId: { type: 'string' }, especialidadId: { type: 'string' }, mes: { type: 'string' } } }, { establecimientoId: 'hra', especialidadId: 'mg', mes: '2027-01' }) },
        responses: { 200: { description: 'Días copiados y omitidos (con su motivo)', content: json({ type: 'object' }) }, 400: error('Datos inválidos', 'DATOS_INVALIDOS'), 401: r401, 403: r403 },
      },
    },
    '/citas/admin/medicos/{medicoId}/turnos/{dia}': {
      put: {
        tags: ['Turnos de médicos'], summary: 'Asignar el turno de un día (RT-02 a RT-07) y rehacer sus cupos (RT-11)', security: conToken,
        parameters: [{ name: 'medicoId', in: 'path', required: true, schema: { type: 'string' } }, { name: 'dia', in: 'path', required: true, schema: { type: 'string', format: 'date' } }],
        requestBody: { required: true, content: json({ type: 'object', properties: { tipo: { type: 'string', enum: ['M', 'T', 'GD', 'GN', 'L'] } } }, { tipo: 'T' }) },
        responses: {
          200: { description: 'Turno guardado', content: json(ref('Sincronizacion')) }, 400: error('Datos inválidos', 'DATOS_INVALIDOS', 'TURNO_INVALIDO'), 401: r401, 403: r403,
          404: error('No existe', 'MEDICO_NO_EXISTE'),
          409: error('Regla del rol', 'DIA_PASADO', 'MEDICO_INACTIVO', 'MEDICO_AUSENTE', 'CONSULTORIO_OCUPADO', 'TOPE_HORAS', 'DESCANSO_POST_GUARDIA'),
        },
      },
    },
    '/citas/admin/medicos/{medicoId}/ausencias': {
      post: {
        tags: ['Turnos de médicos'], summary: 'Registrar vacaciones, licencia o capacitación (RT-08); las citas afectadas quedan por reprogramar con SMS (RT-12)', security: conToken,
        parameters: [{ name: 'medicoId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, content: json({ type: 'object', properties: { tipo: { type: 'string', enum: ['VACACIONES', 'LICENCIA', 'CAPACITACION', 'OTRO'] }, desde: { type: 'string', format: 'date' }, hasta: { type: 'string', format: 'date' }, motivo: { type: 'string' } } }, { tipo: 'VACACIONES', desde: '2026-12-21', hasta: '2026-12-31', motivo: 'Vacaciones' }) },
        responses: { 201: { description: 'Ausencia registrada', content: json(ref('Sincronizacion')) }, 400: error('Datos inválidos', 'DATOS_INVALIDOS'), 401: r401, 403: r403, 404: error('No existe', 'MEDICO_NO_EXISTE'), 409: error('Se cruza con otra', 'AUSENCIA_SUPERPUESTA', 'DIA_PASADO') },
      },
    },
    '/citas/admin/ausencias/{ausenciaId}/anular': {
      post: {
        tags: ['Turnos de médicos'], summary: 'Anular una ausencia: vuelven los cupos y se restablecen las citas (RT-08)', security: conToken,
        parameters: [{ name: 'ausenciaId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Ausencia anulada', content: json(ref('Sincronizacion')) }, 401: r401, 403: r403, 404: error('No existe', 'AUSENCIA_NO_EXISTE') },
      },
    },
    '/citas/admin/medicos/{medicoId}/bloqueos': {
      post: {
        tags: ['Turnos de médicos'], summary: 'Bloquear unas horas de un día con turno de consulta (RT-09)', security: conToken,
        parameters: [{ name: 'medicoId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, content: json({ type: 'object', properties: { dia: { type: 'string', format: 'date' }, horaInicio: { type: 'string' }, horaFin: { type: 'string' }, motivo: { type: 'string' } } }, { dia: '2026-12-15', horaInicio: '10:00', horaFin: '11:00', motivo: 'Junta médica' }) },
        responses: { 201: { description: 'Bloqueo registrado', content: json(ref('Sincronizacion')) }, 400: error('Datos inválidos', 'DATOS_INVALIDOS'), 401: r401, 403: r403, 404: error('No existe', 'MEDICO_NO_EXISTE'), 409: error('Sin turno', 'SIN_TURNO_DE_CONSULTA', 'DIA_PASADO') },
      },
    },
    '/citas/admin/bloqueos/{bloqueoId}/anular': {
      post: {
        tags: ['Turnos de médicos'], summary: 'Anular un bloqueo de agenda', security: conToken,
        parameters: [{ name: 'bloqueoId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Bloqueo anulado', content: json(ref('Sincronizacion')) }, 401: r401, 403: r403, 404: error('No existe', 'BLOQUEO_NO_EXISTE') },
      },
    },
    '/citas/admision/presencial': {
      get: {
        tags: ['Turnos de médicos'], summary: 'Cupos libres de un día del servicio, con su canal (WEB, ADMISION, REFERENCIA) (RT-10, RT-15)', security: conToken,
        parameters: [query('especialidadId', 'Servicio', true, 'mg'), query('fecha', 'AAAA-MM-DD (por defecto hoy)', false)],
        responses: { 200: { description: 'Cupos por canal', content: json({ type: 'object' }) }, 400: error('Datos inválidos', 'DATOS_INVALIDOS', 'FECHA_FUERA_DE_RANGO'), 401: r401, 403: r403 },
      },
      post: {
        tags: ['Turnos de médicos'], summary: 'Dar un cupo en ventanilla a un paciente con cuenta (RT-15)', security: conToken,
        requestBody: { required: true, content: json({ type: 'object', properties: { dni: ref('Dni'), cupoId: { type: 'string' } } }, { dni: '70000001', cupoId: 'md-med-rquispe-20261215-0740' }) },
        responses: { 201: { description: 'Cita reservada', content: json(ref('Ficha')) }, 400: error('Datos inválidos', 'DATOS_INVALIDOS'), 401: r401, 403: r403, 404: error('No existe', 'CUPO_NO_EXISTE', 'PACIENTE_SIN_CUENTA'), 409: error('Regla de reserva', 'CUPO_NO_DISPONIBLE', 'CITA_DUPLICADA', 'LIMITE_CITAS') },
      },
    },

    // ===== Spec 013 · Rol MÉDICO =====
    '/citas/medico/agenda': {
      get: {
        tags: ['Médico'], summary: 'Mi agenda de un día: turno, ausencia, bloqueos, resumen y pacientes por hora (RM-03)', security: conToken,
        parameters: [query('fecha', 'AAAA-MM-DD (por defecto hoy; de 7 días atrás a 30 adelante)', false)],
        responses: { 200: { description: 'Agenda', content: json({ type: 'object' }) }, 400: error('Fecha inválida', 'DATOS_INVALIDOS', 'FECHA_FUERA_DE_RANGO'), 401: r401, 403: error('Cuenta sin médico', 'SIN_MEDICO', 'ROL_NO_AUTORIZADO') },
      },
    },
    '/citas/medico/rol': {
      get: {
        tags: ['Médico'], summary: 'Mi rol de turnos del mes (RM-05)', security: conToken,
        parameters: [query('mes', 'AAAA-MM', false, '2026-12')],
        responses: { 200: { description: 'Rol', content: json({ type: 'object' }) }, 401: r401, 403: r403 },
      },
    },
    '/citas/medico/citas/{citaId}/atencion': {
      get: {
        tags: ['Médico'], summary: 'Ficha de atención: cita, atención registrada, historial del paciente y catálogo CIE-10 (RM-09)', security: conToken, parameters: [citaIdParam],
        responses: { 200: { description: 'Ficha de atención', content: json({ type: 'object' }) }, 401: r401, 403: r403, 404: error('No existe o es de otro médico', 'CITA_NO_EXISTE') },
      },
      put: {
        tags: ['Médico'], summary: 'Registrar (o corregir el mismo día) la atención: signos, motivo, CIE-10, indicaciones (RM-06 a RM-08)', security: conToken, parameters: [citaIdParam],
        requestBody: { required: true, content: json(ref('Atencion'), { motivo: 'Fiebre y dolor de garganta', diagnosticos: ['J02.9'], indicaciones: 'Paracetamol 500 mg cada 8 h por 3 días', signos: { presionSistolica: 110, presionDiastolica: 70, temperatura: 38.2 }, proximoControlDias: 7 }) },
        responses: {
          200: { description: 'Atención registrada; la cita queda ATENDIDA', content: json({ type: 'object' }) }, 400: error('Datos inválidos', 'DATOS_INVALIDOS'), 401: r401, 403: r403,
          404: error('No existe', 'CITA_NO_EXISTE'), 409: error('No se puede registrar', 'SIN_LLEGADA', 'CITA_FUTURA', 'ATENCION_CERRADA', 'CITA_NO_RESERVADA'),
        },
      },
    },
    '/citas/medico/citas/{citaId}/no-asistio': {
      post: {
        tags: ['Médico'], summary: 'Marcar que el paciente no se presentó, pasada la tolerancia (RM-04)', security: conToken, parameters: [citaIdParam],
        responses: { 200: { description: 'Cita NO_ASISTIO', content: json({ type: 'object' }) }, 401: r401, 403: r403, 404: error('No existe', 'CITA_NO_EXISTE'), 409: error('Aún no', 'AUN_EN_TOLERANCIA', 'LLEGADA_YA_REGISTRADA') },
      },
    },
  },
} as const;
