-- Spec 010 · Rol administrador.

-- ===== Identidad =====
-- RAD-04: una cuenta desactivada no puede iniciar sesión (sus datos se conservan).
ALTER TABLE usuarios ADD COLUMN activo boolean NOT NULL DEFAULT true;

-- ===== Citas =====
-- RAD-07: horario de atención de un médico en un servicio de un establecimiento.
-- Los cupos de los próximos 30 días salen de aquí (antes salían de una lista fija en el código).
CREATE TABLE programaciones (
  id                 text PRIMARY KEY,
  establecimiento_id text NOT NULL REFERENCES establecimientos (id),
  especialidad_id    text NOT NULL REFERENCES especialidades (id),
  medico             text NOT NULL,
  consultorio        text NOT NULL,
  dias               smallint[] NOT NULL,          -- 1 = lunes … 7 = domingo
  hora_inicio        char(5) NOT NULL,             -- 'HH:MM', hora de Lima
  hora_fin           char(5) NOT NULL,
  duracion_min       int NOT NULL CHECK (duracion_min BETWEEN 10 AND 60),
  activa             boolean NOT NULL DEFAULT true,
  actualizada_en     timestamptz NOT NULL DEFAULT now()
);

-- Cada cupo recuerda de qué programación salió. Los cupos ya sembrados tienen id
-- "<establecimiento>-<especialidad>-<día>-<hora>", que es justo el id de su programación inicial.
ALTER TABLE cupos ADD COLUMN programacion_id text;
UPDATE cupos SET programacion_id = establecimiento_id || '-' || especialidad_id WHERE programacion_id IS NULL;
CREATE INDEX cupos_programacion ON cupos (programacion_id, fecha_hora);

-- RAD-09: al cambiar o desactivar un horario, los cupos libres que sobran se ANULAN (no se borran:
-- una cita cancelada puede seguir apuntando a ellos). Un cupo anulado nunca se muestra ni se reserva.
ALTER TABLE cupos DROP CONSTRAINT IF EXISTS cupos_estado_check;
ALTER TABLE cupos ADD CONSTRAINT cupos_estado_check CHECK (estado IN ('DISPONIBLE', 'OCUPADO', 'ANULADO'));
