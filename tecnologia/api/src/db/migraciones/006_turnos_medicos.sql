-- Spec 012 · Turnos de médicos (rol mensual, ausencias, bloqueos y tipos de cupo).
-- Spec 013 · Rol MÉDICO (agenda y registro de la atención).

-- ===== Identidad =====
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_rol_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_rol_check
  CHECK (rol IN ('PACIENTE', 'PERSONAL_SALUD', 'ESPECIALISTA_GERESA', 'ADMINISTRADOR', 'MEDICO'));

-- ===== Citas =====
-- RT-01: médico de la red con su colegiatura (CMP) y el servicio donde pasa consulta.
CREATE TABLE medicos (
  id                 text PRIMARY KEY,
  cmp                text NOT NULL UNIQUE,
  nombres            text NOT NULL,
  dni                char(8) UNIQUE,                 -- cuenta MEDICO vinculada (spec 013)
  establecimiento_id text NOT NULL REFERENCES establecimientos (id),
  especialidad_id    text NOT NULL REFERENCES especialidades (id),
  consultorio        text NOT NULL,
  duracion_min       int NOT NULL CHECK (duracion_min BETWEEN 10 AND 60),
  activo             boolean NOT NULL DEFAULT true,
  actualizado_en     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX medicos_servicio ON medicos (establecimiento_id, especialidad_id);

-- RT-02 a RT-07: un turno por médico y día. M y T dan cupos; GD y GN son guardias; L es libre.
CREATE TABLE turnos (
  medico_id text NOT NULL REFERENCES medicos (id),
  dia       date NOT NULL,
  tipo      text NOT NULL CHECK (tipo IN ('M', 'T', 'GD', 'GN', 'L')),
  PRIMARY KEY (medico_id, dia)
);

-- RT-08: vacaciones, licencia, capacitación u otra ausencia. Se anula, no se borra (historial).
CREATE TABLE ausencias (
  id        text PRIMARY KEY,
  medico_id text NOT NULL REFERENCES medicos (id),
  tipo      text NOT NULL CHECK (tipo IN ('VACACIONES', 'LICENCIA', 'CAPACITACION', 'OTRO')),
  desde     date NOT NULL,
  hasta     date NOT NULL CHECK (hasta >= desde),
  motivo    text NOT NULL DEFAULT '',
  anulada   boolean NOT NULL DEFAULT false,
  creada_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ausencias_medico ON ausencias (medico_id);

-- RT-09: bloqueo de unas horas de un día (reunión, junta médica).
CREATE TABLE bloqueos (
  id          text PRIMARY KEY,
  medico_id   text NOT NULL REFERENCES medicos (id),
  dia         date NOT NULL,
  hora_inicio char(5) NOT NULL,
  hora_fin    char(5) NOT NULL,
  motivo      text NOT NULL,
  anulado     boolean NOT NULL DEFAULT false
);
CREATE INDEX bloqueos_medico ON bloqueos (medico_id, dia);

-- RT-10: tipo (canal) de cada cupo. Los cupos que ya existían son de la web.
-- RT-12: un cupo ocupado cuyo médico ya no atiende queda "suspendido": si se libera, se ANULA.
ALTER TABLE cupos ADD COLUMN medico_id text REFERENCES medicos (id);
ALTER TABLE cupos ADD COLUMN canal text NOT NULL DEFAULT 'WEB' CHECK (canal IN ('WEB', 'ADMISION', 'REFERENCIA'));
ALTER TABLE cupos ADD COLUMN suspendido boolean NOT NULL DEFAULT false;
CREATE INDEX cupos_medico ON cupos (medico_id, fecha_hora);

-- RT-12: la cita perdió a su médico; el paciente debe elegir otro horario (sin gastar sus 2 reprogramaciones).
ALTER TABLE citas ADD COLUMN por_reprogramar boolean NOT NULL DEFAULT false;

-- Spec 013 · RM-06: lo que el médico registra al atender. Una atención por cita.
CREATE TABLE atenciones (
  cita_id             uuid PRIMARY KEY REFERENCES citas (id),
  medico_id           text NOT NULL REFERENCES medicos (id),
  medico              text NOT NULL,
  paciente_id         uuid NOT NULL,
  especialidad_id     text NOT NULL,
  establecimiento_id  text NOT NULL,
  fecha_hora          timestamptz NOT NULL,
  registrada_en       timestamptz NOT NULL,
  motivo              text NOT NULL,
  signos              jsonb NOT NULL DEFAULT '{}',
  diagnosticos        jsonb NOT NULL,
  indicaciones        text NOT NULL,
  proximo_control_dias int CHECK (proximo_control_dias BETWEEN 1 AND 180)
);
CREATE INDEX atenciones_paciente ON atenciones (paciente_id, fecha_hora DESC);
