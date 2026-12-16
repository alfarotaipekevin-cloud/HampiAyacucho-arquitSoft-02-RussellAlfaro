import { RequestHandler, Router } from 'express';
import { usuarioDe } from '../../../shared/http/peticion';
import { AgendaMedicoUseCase } from '../aplicacion/agenda-medico.use-case';
import { CupoPresencialUseCase } from '../aplicacion/cupo-presencial.use-case';
import { TurnosMedicosUseCase } from '../aplicacion/turnos-medicos.use-case';

interface CasosTurnos {
  turnos: TurnosMedicosUseCase;
  agendaMedico: AgendaMedicoUseCase;
  presencial: CupoPresencialUseCase;
}

interface SeguridadTurnos {
  autenticar: RequestHandler;
  soloAdministrador: RequestHandler;
  soloMedico: RequestHandler;
  soloPersonal: RequestHandler;
}

const texto = (v: unknown) => (typeof v === 'string' ? v : undefined);

/** Rutas /api/v1/citas de las specs 012 (turnos de médicos) y 013 (rol MÉDICO). */
export function crearRutasTurnos(casos: CasosTurnos, s: SeguridadTurnos): Router {
  const rutas = Router();
  const admin = [s.autenticar, s.soloAdministrador];
  const medico = [s.autenticar, s.soloMedico];
  const personal = [s.autenticar, s.soloPersonal];

  // Spec 012 · administración del rol de turnos
  rutas.get('/admin/turnos/definiciones', ...admin, (_req, res) => {
    res.json(casos.turnos.definiciones());
  });
  rutas.get('/admin/medicos', ...admin, async (req, res) => {
    res.json(await casos.turnos.listarMedicos({ establecimientoId: req.query.establecimientoId, especialidadId: req.query.especialidadId }));
  });
  rutas.post('/admin/medicos', ...admin, async (req, res) => {
    res.status(201).json(await casos.turnos.crearMedico(req.body ?? {}));
  });
  rutas.patch('/admin/medicos/:medicoId', ...admin, async (req, res) => {
    res.json(await casos.turnos.cambiarMedico(String(req.params.medicoId), req.body ?? {}));
  });
  rutas.get('/admin/rol', ...admin, async (req, res) => {
    const { establecimientoId, especialidadId, mes } = req.query;
    res.json(await casos.turnos.rolDelMes({ establecimientoId, especialidadId, mes }));
  });
  rutas.post('/admin/rol/copiar', ...admin, async (req, res) => {
    res.json(await casos.turnos.copiarMesAnterior(req.body ?? {}));
  });
  rutas.put('/admin/medicos/:medicoId/turnos/:dia', ...admin, async (req, res) => {
    res.json(await casos.turnos.asignarTurno(String(req.params.medicoId), String(req.params.dia), req.body?.tipo));
  });
  rutas.post('/admin/medicos/:medicoId/ausencias', ...admin, async (req, res) => {
    res.status(201).json(await casos.turnos.registrarAusencia(String(req.params.medicoId), req.body ?? {}));
  });
  rutas.post('/admin/ausencias/:ausenciaId/anular', ...admin, async (req, res) => {
    res.json(await casos.turnos.anularAusencia(String(req.params.ausenciaId)));
  });
  rutas.post('/admin/medicos/:medicoId/bloqueos', ...admin, async (req, res) => {
    res.status(201).json(await casos.turnos.registrarBloqueo(String(req.params.medicoId), req.body ?? {}));
  });
  rutas.post('/admin/bloqueos/:bloqueoId/anular', ...admin, async (req, res) => {
    res.json(await casos.turnos.anularBloqueo(String(req.params.bloqueoId)));
  });

  // Spec 012 · RT-15: cupos de ventanilla (admisión)
  rutas.get('/admision/presencial', ...personal, async (req, res) => {
    res.json(await casos.presencial.libres(usuarioDe(req).dni, req.query.especialidadId, texto(req.query.fecha)));
  });
  rutas.post('/admision/presencial', ...personal, async (req, res) => {
    res.status(201).json(await casos.presencial.asignar(usuarioDe(req).dni, req.body ?? {}));
  });

  // Spec 013 · rol MÉDICO
  rutas.get('/medico/agenda', ...medico, async (req, res) => {
    res.json(await casos.agendaMedico.agenda(usuarioDe(req).dni, texto(req.query.fecha)));
  });
  rutas.get('/medico/rol', ...medico, async (req, res) => {
    res.json(await casos.agendaMedico.rol(usuarioDe(req).dni, texto(req.query.mes)));
  });
  rutas.get('/medico/citas/:citaId/atencion', ...medico, async (req, res) => {
    res.json(await casos.agendaMedico.atencion(usuarioDe(req).dni, String(req.params.citaId)));
  });
  rutas.put('/medico/citas/:citaId/atencion', ...medico, async (req, res) => {
    res.json(await casos.agendaMedico.registrarAtencion(usuarioDe(req).dni, String(req.params.citaId), req.body ?? {}));
  });
  rutas.post('/medico/citas/:citaId/no-asistio', ...medico, async (req, res) => {
    res.json(await casos.agendaMedico.noAsistio(usuarioDe(req).dni, String(req.params.citaId)));
  });

  return rutas;
}
