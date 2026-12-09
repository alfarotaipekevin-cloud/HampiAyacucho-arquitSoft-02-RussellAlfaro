import { RequestHandler, Router } from 'express';
import { usuarioDe } from '../../../shared/http/peticion';
import { CancelarCitaUseCase } from '../aplicacion/cancelar-cita.use-case';
import { ConsultarDisponibilidadUseCase } from '../aplicacion/consultar-disponibilidad.use-case';
import { ConsultarMisCitasUseCase } from '../aplicacion/consultar-mis-citas.use-case';
import { ExportadorFicha } from '../aplicacion/ficha-cita';
import { ReservarCitaUseCase } from '../aplicacion/reservar-cita.use-case';
import { ReprogramarCitaUseCase } from '../aplicacion/reprogramar-cita.use-case';
import { AdmisionUseCase } from '../aplicacion/admision.use-case';
import { InformeCitasUseCase } from '../aplicacion/informe-citas.use-case';
import { AdministracionCitasUseCase } from '../aplicacion/administracion-citas.use-case';

const CACHE_CATALOGO = 'private, max-age=300';

interface CasosDeUso {
  disponibilidad: ConsultarDisponibilidadUseCase;
  reservarCita: ReservarCitaUseCase;
  misCitas: ConsultarMisCitasUseCase;
  cancelarCita: CancelarCitaUseCase;
  reprogramarCita: ReprogramarCitaUseCase;
  exportador: ExportadorFicha;
  admision: AdmisionUseCase;
  informe: InformeCitasUseCase;
  administracion: AdministracionCitasUseCase;
}

interface Seguridad {
  autenticar: RequestHandler;
  soloPacientes: RequestHandler;
  verCatalogo: RequestHandler;
  soloPersonal: RequestHandler;
  soloAdministrador: RequestHandler;
}

/** Rutas /api/v1/citas (specs 004 y 005). */
export function crearRutasCitas(casos: CasosDeUso, s: Seguridad): Router {
  const rutas = Router();
  rutas.use(s.autenticar);

  // Spec 004 · disponibilidad
  // Caché HTTP (spec 011): el catálogo casi no cambia; el navegador lo guarda 5 minutos (privado: va con token).
  rutas.get('/especialidades', s.verCatalogo, async (_req, res) => {
    res.setHeader('Cache-Control', CACHE_CATALOGO);
    res.json(await casos.disponibilidad.especialidades());
  });
  rutas.get('/establecimientos', s.verCatalogo, async (req, res) => {
    res.setHeader('Cache-Control', CACHE_CATALOGO);
    res.json(await casos.disponibilidad.establecimientos(req.query.especialidadId));
  });
  rutas.get('/cupos', s.verCatalogo, async (req, res) => {
    const { especialidadId, establecimientoId, fecha } = req.query;
    res.json(await casos.disponibilidad.cuposDelDia({ especialidadId, establecimientoId, fecha }));
  });
  rutas.get('/cupos/fechas', s.verCatalogo, async (req, res) => {
    const { especialidadId, establecimientoId } = req.query;
    res.json(await casos.disponibilidad.fechas({ especialidadId, establecimientoId }));
  });

  // Spec 010 · administración: resumen, personal por establecimiento, médicos y horarios
  rutas.get('/admin/resumen', s.soloAdministrador, async (_req, res) => {
    res.json(await casos.administracion.resumen());
  });
  rutas.get('/admin/catalogo', s.soloAdministrador, async (_req, res) => {
    res.json(await casos.administracion.catalogoCompleto());
  });
  rutas.get('/admin/personal', s.soloAdministrador, async (_req, res) => {
    res.json(await casos.administracion.listarPersonal());
  });
  rutas.put('/admin/personal/:dni', s.soloAdministrador, async (req, res) => {
    res.json(await casos.administracion.asignarPersonal(String(req.params.dni), req.body?.establecimientoId ?? null));
  });
  rutas.get('/admin/programaciones', s.soloAdministrador, async (req, res) => {
    res.json(await casos.administracion.listarProgramaciones(req.query.establecimientoId));
  });
  rutas.post('/admin/programaciones', s.soloAdministrador, async (req, res) => {
    res.status(201).json(await casos.administracion.crearProgramacion(req.body ?? {}));
  });
  rutas.patch('/admin/programaciones/:programacionId', s.soloAdministrador, async (req, res) => {
    res.json(await casos.administracion.cambiarProgramacion(String(req.params.programacionId), req.body ?? {}));
  });

  // Spec 007 · admisión con QR (antes de /:citaId para que "admision" no se lea como un id)
  rutas.get('/admision/servicios', s.soloPersonal, async (req, res) => {
    res.json(await casos.admision.servicios(usuarioDe(req).dni));
  });
  rutas.get('/admision/agenda', s.soloPersonal, async (req, res) => {
    res.json(await casos.admision.agenda(usuarioDe(req).dni, req.query.especialidadId, req.query.fecha));
  });
  rutas.get('/admision/dias', s.soloPersonal, async (req, res) => {
    res.json(await casos.admision.dias(usuarioDe(req).dni, req.query.especialidadId));
  });
  // Spec 009 · informes del personal (solo cifras, sin datos de pacientes)
  rutas.get('/admision/informe', s.soloPersonal, async (req, res) => {
    const { especialidadId, desde, hasta } = req.query;
    res.json(await casos.informe.generar(usuarioDe(req).dni, { especialidadId, desde, hasta }));
  });
  rutas.get('/admision/informe.csv', s.soloPersonal, async (req, res) => {
    const { especialidadId, desde, hasta } = req.query;
    const archivo = await casos.informe.csv(usuarioDe(req).dni, { especialidadId, desde, hasta });
    res.type('text/csv; charset=utf-8')
      .setHeader('Content-Disposition', `attachment; filename="${archivo.nombre}"`)
      .send(archivo.contenido);
  });
  rutas.get('/admision/codigo/:codigo', s.soloPersonal, async (req, res) => {
    res.json(await casos.admision.buscarPorCodigo(usuarioDe(req).dni, String(req.params.codigo)));
  });
  rutas.post('/admision/:citaId/llegada', s.soloPersonal, async (req, res) => {
    res.json(await casos.admision.registrarLlegada(usuarioDe(req).dni, String(req.params.citaId)));
  });
  rutas.post('/admision/:citaId/atencion', s.soloPersonal, async (req, res) => {
    res.json(await casos.admision.atender(usuarioDe(req).dni, String(req.params.citaId)));
  });

  // Spec 005 · reserva y mis citas
  rutas.post('/', s.soloPacientes, async (req, res) => {
    const usuario = usuarioDe(req);
    const ficha = await casos.reservarCita.ejecutar({ pacienteId: usuario.id, dni: usuario.dni, cupoId: req.body?.cupoId });
    res.status(201).json(ficha);
  });
  rutas.get('/mias', s.soloPacientes, async (req, res) => {
    res.json(await casos.misCitas.listar(usuarioDe(req).id, req.query.estado));
  });
  rutas.get('/:citaId/ficha.pdf', s.soloPacientes, async (req, res) => {
    const ficha = await casos.misCitas.obtener(usuarioDe(req).id, String(req.params.citaId));
    res.type('application/pdf')
      .setHeader('Content-Disposition', `attachment; filename="ficha-${ficha.codigo}.pdf"`)
      .send(await casos.exportador.pdf(ficha));
  });
  rutas.patch('/:citaId/cancelar', s.soloPacientes, async (req, res) => {
    res.json(await casos.cancelarCita.ejecutar(usuarioDe(req).id, String(req.params.citaId)));
  });
  // Spec 008 · reprogramar
  rutas.patch('/:citaId/reprogramar', s.soloPacientes, async (req, res) => {
    const usuario = usuarioDe(req);
    res.json(await casos.reprogramarCita.ejecutar({ pacienteId: usuario.id, citaId: String(req.params.citaId), cupoId: req.body?.cupoId }));
  });
  rutas.get('/:citaId', s.soloPacientes, async (req, res) => {
    res.json(await casos.misCitas.obtener(usuarioDe(req).id, String(req.params.citaId)));
  });

  return rutas;
}
