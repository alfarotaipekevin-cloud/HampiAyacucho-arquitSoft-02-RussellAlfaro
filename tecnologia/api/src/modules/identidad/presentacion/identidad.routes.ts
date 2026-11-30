import { RequestHandler, Router } from 'express';
import { usuarioDe } from '../../../shared/http/peticion';
import { ConsultarPerfilUseCase } from '../aplicacion/consultar-perfil.use-case';
import { IniciarSesionUseCase } from '../aplicacion/iniciar-sesion.use-case';
import { RecuperarContrasenaUseCase } from '../aplicacion/recuperar-contrasena.use-case';
import { RegistrarUsuarioUseCase } from '../aplicacion/registrar-usuario.use-case';
import { VerificarIdentidadUseCase } from '../aplicacion/verificar-identidad.use-case';

import { AdministrarUsuariosUseCase } from '../aplicacion/administrar-usuarios.use-case';

interface CasosDeUso {
  administrarUsuarios: AdministrarUsuariosUseCase;
  verificarIdentidad: VerificarIdentidadUseCase;
  registrarUsuario: RegistrarUsuarioUseCase;
  iniciarSesion: IniciarSesionUseCase;
  consultarPerfil: ConsultarPerfilUseCase;
  recuperarContrasena: RecuperarContrasenaUseCase;
}

/** Rutas /api/v1/identidad (spec 002, §5). */
export function crearRutasIdentidad(casos: CasosDeUso, autenticar: RequestHandler, soloAdministrador: RequestHandler): Router {
  const rutas = Router();

  rutas.post('/registro/verificar', async (req, res) => {
    const persona = await casos.verificarIdentidad.ejecutar(req.body ?? {});
    res.json({ nombreCompleto: `${persona.nombres} ${persona.apellidoPaterno} ${persona.apellidoMaterno}` });
  });

  rutas.post('/registro', async (req, res) => {
    res.status(201).json(await casos.registrarUsuario.ejecutar(req.body ?? {}));
  });

  rutas.post('/sesion', async (req, res) => {
    res.json(await casos.iniciarSesion.ejecutar(req.body ?? {}));
  });

  rutas.post('/recuperacion', async (req, res) => {
    res.status(202).json(await casos.recuperarContrasena.solicitar(req.body ?? {}));
  });

  rutas.post('/recuperacion/confirmar', async (req, res) => {
    await casos.recuperarContrasena.confirmar(req.body ?? {});
    res.status(204).end();
  });

  rutas.get('/yo', autenticar, async (req, res) => {
    res.json(await casos.consultarPerfil.ejecutar(usuarioDe(req).id));
  });

  // Spec 010 · cuentas de usuario, solo para el rol ADMINISTRADOR
  rutas.get('/admin/resumen', autenticar, soloAdministrador, async (_req, res) => {
    res.json(await casos.administrarUsuarios.resumen());
  });
  rutas.get('/admin/usuarios', autenticar, soloAdministrador, async (req, res) => {
    res.json(await casos.administrarUsuarios.listar({ buscar: req.query.buscar, rol: req.query.rol }));
  });
  rutas.post('/admin/usuarios', autenticar, soloAdministrador, async (req, res) => {
    res.status(201).json(await casos.administrarUsuarios.crear(req.body ?? {}));
  });
  rutas.patch('/admin/usuarios/:usuarioId', autenticar, soloAdministrador, async (req, res) => {
    res.json(await casos.administrarUsuarios.cambiar(usuarioDe(req).id, String(req.params.usuarioId), req.body ?? {}));
  });
  rutas.post('/admin/usuarios/:usuarioId/desbloquear', autenticar, soloAdministrador, async (req, res) => {
    res.json(await casos.administrarUsuarios.desbloquear(String(req.params.usuarioId)));
  });
  rutas.post('/admin/usuarios/:usuarioId/contrasena', autenticar, soloAdministrador, async (req, res) => {
    res.json(await casos.administrarUsuarios.restablecerContrasena(String(req.params.usuarioId), req.body?.contrasena));
  });

  return rutas;
}
