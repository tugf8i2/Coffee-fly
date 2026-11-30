import unittest

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.models.conductor_models import Conductor
from app.models.rol_models import Rol
from app.models.usuario_models import Usuario
from app.repositories.entrega_repositories import EntregaRepository


class AssignmentCatalogTests(unittest.TestCase):
    def test_compact_catalog_omits_images_and_preserves_license_presence(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        for model in (Rol, Usuario, Conductor):
            model.__table__.create(engine)
        with Session(engine) as db:
            role = Rol(descripcion_rol="conductor")
            for name, license_photo in [("Ana", "licencia"), ("Luis", ""), ("Paz", None)]:
                user = Usuario(nombre_usuario=name, apellido="Prueba", rol=role,
                               correo_usuario=name, telefono_usuario="123",
                               contrasena="test", foto_perfil="perfil")
                db.add(user)
                if license_photo is not None:
                    db.add(Conductor(usuarios=user, licencia="C2", foto_licencia=license_photo))
            db.commit()

            statements = []
            event.listen(engine, "before_cursor_execute",
                         lambda conn, cursor, sql, params, context, many: statements.append(sql))
            repository = EntregaRepository(db)
            rows = repository.get_conductores_disponibles(incluir_foto=False)
            self.assertEqual([row.nombre_usuario for row in rows], ["Ana", "Luis", "Paz"])
            self.assertEqual([bool(row.tiene_foto_licencia) for row in rows], [True, False, False])
            self.assertTrue(all(row.foto_perfil is None for row in rows))
            self.assertEqual(len(statements), 1)
            self.assertNotIn("usuario.foto_perfil", statements[0])
            self.assertTrue(all(row.foto_perfil == "perfil"
                                for row in repository.get_conductores_disponibles()))
