from datetime import datetime, time, timedelta
from uuid import UUID

from sqlalchemy import case, func, literal, or_
from sqlalchemy.orm import Session, aliased, load_only

from app.models.carga_models import Carga
from app.models.cooperativa_models import Cooperativa
from app.models.conductor_models import Conductor
from app.models.entrega_models import Entrega
from app.models.historial_estado_entrega_models import HistorialEstadoEntrega
from app.models.historial_eventos_models import HistorialEvento
from app.models.historial_asignacion_models import HistorialAsignacion
from app.models.solicitud_models import Solicitud
from app.models.rol_models import Rol
from app.models.usuario_models import Usuario
from app.models.vehiculo_models import Vehiculo
from app.models.viaje_models import Viaje
from app.models.seguimiento_ubicacion_models import SeguimientoUbicacion
from app.core.time import utc_now_naive


class EntregaRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_entregas(self, skip: int = 0, limit: int = 100) -> list[Entrega]:
        inicio_dia = datetime.combine(datetime.now().date(), time.min)
        fin_dia = inicio_dia + timedelta(days=1)
        return self.db.query(Entrega).filter(
            Entrega.fecha_hora_entrega >= inicio_dia,
            Entrega.fecha_hora_entrega < fin_dia,
        ).order_by(Entrega.fecha_hora_entrega.desc()).offset(skip).limit(limit).all()

    def get_historial_filtrado(self, fecha_desde, fecha_hasta, caficultor_id, estado, vehiculo_id, skip, limit):
        query = self.db.query(Entrega, Usuario, Vehiculo, Carga.grupos_bultos, Carga.cantidad_bultos, Carga.peso_bulto_kg, Carga.peso_extra_kg).join(
            Usuario, Entrega.caficultor_id == Usuario.id_usuario
        ).join(
            Solicitud, Entrega.solicitud_id == Solicitud.id_solicitud
        ).outerjoin(Carga, Solicitud.carga_id == Carga.id_carga).outerjoin(
            Vehiculo, Carga.vehiculo_id == Vehiculo.id_vehiculo
        )
        if fecha_desde:
            query = query.filter(Entrega.fecha_hora_entrega >= fecha_desde)
        if fecha_hasta:
            query = query.filter(Entrega.fecha_hora_entrega < fecha_hasta)
        if caficultor_id:
            query = query.filter(Entrega.caficultor_id == caficultor_id)
        if estado:
            query = query.filter(Entrega.estado_entrega == estado)
        if vehiculo_id:
            query = query.filter(Vehiculo.id_vehiculo == vehiculo_id)
        total = query.count()
        return query.order_by(Entrega.fecha_hora_entrega.desc()).offset(skip).limit(limit).all(), total

    def get_vehiculo_entrega(self, entrega_id: UUID, for_update: bool = False):
        query = self.db.query(Entrega, Vehiculo).join(
            Solicitud, Entrega.solicitud_id == Solicitud.id_solicitud
        ).join(Carga, Solicitud.carga_id == Carga.id_carga).join(
            Vehiculo, Carga.vehiculo_id == Vehiculo.id_vehiculo
        ).filter(Entrega.id_entrega == entrega_id)
        if for_update:
            query = query.populate_existing().with_for_update(of=Entrega)
        return query.first()

    def registrar_ubicacion(self, ubicacion: SeguimientoUbicacion, commit: bool = True):
        self.db.add(ubicacion)
        if commit:
            self.db.commit()
            self.db.refresh(ubicacion)
        else:
            self.db.flush()
        return ubicacion

    def confirmar_ubicaciones(self):
        self.db.commit()

    def revertir_ubicaciones(self):
        self.db.rollback()

    def get_ubicacion_por_client_point_id(self, client_point_id: UUID):
        return self.db.query(SeguimientoUbicacion).filter(
            SeguimientoUbicacion.client_point_id == client_point_id
        ).first()

    def get_puntos_vecinos(self, entrega_id: UUID, registrada_en: datetime):
        anterior = self.db.query(SeguimientoUbicacion).filter(
            SeguimientoUbicacion.entrega_id == entrega_id,
            SeguimientoUbicacion.registrada_en <= registrada_en,
        ).order_by(SeguimientoUbicacion.registrada_en.desc()).first()
        siguiente = self.db.query(SeguimientoUbicacion).filter(
            SeguimientoUbicacion.entrega_id == entrega_id,
            SeguimientoUbicacion.registrada_en > registrada_en,
        ).order_by(SeguimientoUbicacion.registrada_en.asc()).first()
        return anterior, siguiente

    def get_puntos_vecinos_viaje(self, viaje_id: UUID, registrada_en: datetime):
        anterior = self.db.query(SeguimientoUbicacion).filter(
            SeguimientoUbicacion.viaje_id == viaje_id,
            SeguimientoUbicacion.registrada_en <= registrada_en,
        ).order_by(SeguimientoUbicacion.registrada_en.desc()).first()
        siguiente = self.db.query(SeguimientoUbicacion).filter(
            SeguimientoUbicacion.viaje_id == viaje_id,
            SeguimientoUbicacion.registrada_en > registrada_en,
        ).order_by(SeguimientoUbicacion.registrada_en.asc()).first()
        return anterior, siguiente

    def bloquear_viaje(self, viaje_id: UUID):
        return self.db.query(Viaje).filter(
            Viaje.id_viaje == viaje_id
        ).populate_existing().with_for_update().first()

    def get_puntos_ruta(self, entrega_id: UUID, limit: int = 2000):
        query = self.db.query(SeguimientoUbicacion).filter(
            SeguimientoUbicacion.entrega_id == entrega_id
        )
        total = query.count()
        recientes = query.order_by(SeguimientoUbicacion.registrada_en.desc()).limit(limit).all()
        return list(reversed(recientes)), total

    def get_puntos_ruta_viaje(self, viaje_id: UUID, limit: int = 2000):
        query = self.db.query(SeguimientoUbicacion).filter(
            SeguimientoUbicacion.viaje_id == viaje_id
        )
        total = query.count()
        recientes = query.order_by(SeguimientoUbicacion.registrada_en.desc()).limit(limit).all()
        return list(reversed(recientes)), total

    def get_ultimo_punto_ruta(self, entrega_id: UUID):
        return self.db.query(SeguimientoUbicacion).filter(
            SeguimientoUbicacion.entrega_id == entrega_id
        ).order_by(SeguimientoUbicacion.registrada_en.desc()).first()

    def get_ultimo_punto_ruta_viaje(self, viaje_id: UUID):
        return self.db.query(SeguimientoUbicacion).filter(
            SeguimientoUbicacion.viaje_id == viaje_id
        ).order_by(SeguimientoUbicacion.registrada_en.desc()).first()

    def get_solicitud_activa(self, solicitud_id: UUID) -> Solicitud | None:
        return self.db.query(Solicitud).filter(
            Solicitud.id_solicitud == solicitud_id,
            Solicitud.estado_solicitud.in_(["pendiente", "en camino"]),
        ).first()

    def get_solicitud_disponible(self, solicitud_id: UUID) -> Solicitud | None:
        return self.db.query(Solicitud).join(Carga, Solicitud.carga_id == Carga.id_carga).filter(
            Solicitud.id_solicitud == solicitud_id,
            *self._filtros_solicitud_disponible(),
        ).first()

    def _filtros_solicitud_disponible(self):
        solicitud_registrada = aliased(Solicitud)
        carga_registrada = self.db.query(Entrega.id_entrega).join(
            solicitud_registrada, Entrega.solicitud_id == solicitud_registrada.id_solicitud
        ).filter(solicitud_registrada.carga_id == Solicitud.carga_id).exists()
        return (
            Solicitud.estado_solicitud == "pendiente",
            Carga.vehiculo_id.is_(None),
            ~carga_registrada,
        )

    def get_solicitud(self, solicitud_id: UUID) -> Solicitud | None:
        return self.db.query(Solicitud).filter(Solicitud.id_solicitud == solicitud_id).first()

    def get_solicitudes_activas(self):
        return self.db.query(Solicitud, Usuario, Carga).join(
            Usuario, Solicitud.caficultor_id == Usuario.id_usuario
        ).join(
            Carga, Solicitud.carga_id == Carga.id_carga
        ).filter(
            *self._filtros_solicitud_disponible(),
        ).order_by(Solicitud.fecha_hora_solicitud.asc()).all()

    def create_entrega(self, entrega: Entrega) -> Entrega:
        self.db.add(entrega)
        self.db.commit()
        self.db.refresh(entrega)
        return entrega

    def get_entrega(self, entrega_id: UUID) -> Entrega | None:
        return self.db.query(Entrega).filter(Entrega.id_entrega == entrega_id).first()

    def get_entrega_asignada_a_conductor(
        self, entrega_id: UUID, conductor_id: int, for_update: bool = False
    ) -> Entrega | None:
        query = self.db.query(Entrega).join(
            Solicitud, Entrega.solicitud_id == Solicitud.id_solicitud
        ).join(
            Carga, Solicitud.carga_id == Carga.id_carga
        ).join(
            Vehiculo, Carga.vehiculo_id == Vehiculo.id_vehiculo
        ).outerjoin(
            Viaje, Entrega.viaje_id == Viaje.id_viaje
        ).filter(
            Entrega.id_entrega == entrega_id,
            or_(
                (Entrega.viaje_id.isnot(None)) & (Viaje.conductor_id == conductor_id),
                (Entrega.viaje_id.is_(None)) & (Vehiculo.conductor_id == conductor_id),
            ),
        )
        if for_update:
            query = query.with_for_update(of=Entrega)
        return query.first()

    def get_entregas_asignadas_a_conductor(self, conductor_id: int):
        return self.db.query(Entrega, Usuario, Vehiculo).join(
            Usuario, Entrega.caficultor_id == Usuario.id_usuario
        ).join(
            Solicitud, Entrega.solicitud_id == Solicitud.id_solicitud
        ).join(
            Carga, Solicitud.carga_id == Carga.id_carga
        ).join(
            Vehiculo, Carga.vehiculo_id == Vehiculo.id_vehiculo
        ).outerjoin(
            Viaje, Entrega.viaje_id == Viaje.id_viaje
        ).filter(
            or_(
                (Entrega.viaje_id.isnot(None)) & (Viaje.conductor_id == conductor_id),
                (Entrega.viaje_id.is_(None)) & (Vehiculo.conductor_id == conductor_id),
            )
        ).order_by(Entrega.fecha_hora_entrega.desc()).all()

    def get_entrega_activa_caficultor(self, caficultor_id: int):
        return self.db.query(Entrega).join(
            Solicitud, Entrega.solicitud_id == Solicitud.id_solicitud
        ).join(Carga, Solicitud.carga_id == Carga.id_carga).filter(
            Entrega.caficultor_id == caficultor_id,
            Entrega.estado_entrega.in_(["pendiente", "en camino"]),
            Carga.vehiculo_id.isnot(None),
        ).order_by(Entrega.fecha_hora_entrega.desc()).first()

    def get_historial_estados(self, entrega_id: UUID):
        return self.db.query(HistorialEstadoEntrega, Usuario).join(
            Usuario, HistorialEstadoEntrega.usuario_id == Usuario.id_usuario
        ).filter(
            HistorialEstadoEntrega.entrega_id == entrega_id
        ).order_by(HistorialEstadoEntrega.fecha_hora_cambio.desc()).all()

    def get_entrega_ids_existentes(self, entrega_ids: list[UUID]):
        return {
            row[0] for row in self.db.query(Entrega.id_entrega).filter(
                Entrega.id_entrega.in_(entrega_ids)
            ).all()
        }

    def get_entrega_ids_asignadas_a_conductor(self, entrega_ids: list[UUID], conductor_id: int):
        return {
            row[0] for row in self.db.query(Entrega.id_entrega).join(
                Solicitud, Entrega.solicitud_id == Solicitud.id_solicitud
            ).join(
                Carga, Solicitud.carga_id == Carga.id_carga
            ).join(
                Vehiculo, Carga.vehiculo_id == Vehiculo.id_vehiculo
            ).outerjoin(
                Viaje, Entrega.viaje_id == Viaje.id_viaje
            ).filter(
                Entrega.id_entrega.in_(entrega_ids),
                or_(
                    (Entrega.viaje_id.isnot(None)) & (Viaje.conductor_id == conductor_id),
                    (Entrega.viaje_id.is_(None)) & (Vehiculo.conductor_id == conductor_id),
                ),
            ).all()
        }

    def get_historial_estados_lote(self, entrega_ids: list[UUID]):
        return self.db.query(HistorialEstadoEntrega, Usuario).join(
            Usuario, HistorialEstadoEntrega.usuario_id == Usuario.id_usuario
        ).filter(
            HistorialEstadoEntrega.entrega_id.in_(entrega_ids)
        ).order_by(
            HistorialEstadoEntrega.entrega_id,
            HistorialEstadoEntrega.fecha_hora_cambio.desc(),
        ).all()

    def actualizar_estado(
        self, entrega: Entrega, estado_nuevo: str, usuario_id: int, commit: bool = True
    ):
        estado_anterior = entrega.estado_entrega
        entrega.estado_entrega = estado_nuevo
        entrega.actualizado_en = utc_now_naive()
        self.db.add(HistorialEstadoEntrega(
            entrega_id=entrega.id_entrega,
            estado_anterior=estado_anterior,
            estado_nuevo=estado_nuevo,
            usuario_id=usuario_id,
            fecha_hora_cambio=utc_now_naive(),
        ))
        if commit:
            self.db.commit()
            self.db.refresh(entrega)
        else:
            self.db.flush()
        return entrega

    def get_entregas_pendientes_asignacion(self):
        return self.db.query(
            Entrega.id_entrega, Entrega.cantidad_kg, Entrega.fecha_hora_entrega,
            Entrega.observaciones, Usuario.nombre_usuario, Usuario.apellido,
        ).select_from(Entrega).join(
            Usuario, Entrega.caficultor_id == Usuario.id_usuario
        ).join(
            Solicitud, Entrega.solicitud_id == Solicitud.id_solicitud
        ).outerjoin(
            Carga, Solicitud.carga_id == Carga.id_carga
        ).outerjoin(
            Vehiculo, Carga.vehiculo_id == Vehiculo.id_vehiculo
        ).filter(
            Entrega.estado_entrega == "pendiente",
            Entrega.viaje_id.is_(None),
            # También se recuperan asignaciones antiguas que tenían vehículo
            # pero nunca recibieron conductor, para poder completarlas.
            or_(Carga.vehiculo_id.is_(None), Vehiculo.conductor_id.is_(None)),
        ).order_by(Entrega.fecha_hora_entrega.asc()).all()

    def get_vehiculos_disponibles(self):
        return self.db.query(Vehiculo).filter(Vehiculo.estado_vehiculo == "disponible").order_by(Vehiculo.placa).all()

    def get_vehiculos_disponibles_con_carga(self):
        carga_activa = func.coalesce(func.sum(case(
            (Entrega.id_entrega.isnot(None), Carga.peso_kg),
            else_=0,
        )), 0).label("carga_actual_kg")
        return self.db.query(Vehiculo, carga_activa).options(load_only(
            Vehiculo.id_vehiculo, Vehiculo.placa, Vehiculo.tipo_vehiculo, Vehiculo.modelo,
            Vehiculo.capacidad_kg, Vehiculo.estado_vehiculo,
        )).outerjoin(
            Carga, Carga.vehiculo_id == Vehiculo.id_vehiculo
        ).outerjoin(
            Solicitud, Solicitud.carga_id == Carga.id_carga
        ).outerjoin(
            Entrega,
            (Entrega.solicitud_id == Solicitud.id_solicitud)
            & Entrega.estado_entrega.in_(["pendiente", "en camino"]),
        ).filter(
            Vehiculo.estado_vehiculo.in_(["disponible", "en camino"])
        ).group_by(Vehiculo.id_vehiculo).order_by(Vehiculo.placa).all()

    def get_vehiculo_disponible(self, vehiculo_id: int, for_update: bool = False):
        query = self.db.query(Vehiculo).filter(
            Vehiculo.id_vehiculo == vehiculo_id,
            Vehiculo.estado_vehiculo == "disponible",
        )
        if for_update:
            query = query.with_for_update()
        return query.first()

    def get_peso_cargado_vehiculo(self, vehiculo_id: int) -> float:
        peso = self.db.query(func.coalesce(func.sum(Carga.peso_kg), 0)).join(
            Solicitud, Solicitud.carga_id == Carga.id_carga
        ).join(Entrega, Entrega.solicitud_id == Solicitud.id_solicitud).filter(
            Carga.vehiculo_id == vehiculo_id,
            Entrega.estado_entrega.in_(["pendiente", "en camino"]),
        ).scalar()
        return float(peso or 0)

    def get_conductores_disponibles(self, incluir_foto=True):
        foto = Usuario.foto_perfil if incluir_foto else literal(None)
        return self.db.query(
            Conductor.id_conductor, Usuario.nombre_usuario, Usuario.apellido,
            foto.label("foto_perfil"), Conductor.licencia,
            (Conductor.foto_licencia != "").label("tiene_foto_licencia"),
        ).select_from(Usuario).join(
            Rol, Usuario.rol_id == Rol.id_rol
        ).outerjoin(
            Conductor, Conductor.usuario_id == Usuario.id_usuario
        ).filter(
            func.lower(Rol.descripcion_rol) == "conductor",
            Usuario.habilitado.is_(True),
            Usuario.eliminado_en.is_(None),
        ).order_by(Usuario.nombre_usuario, Usuario.apellido).all()

    def get_cooperativas_disponibles(self):
        return self.db.query(Cooperativa).order_by(Cooperativa.nombre).all()

    def siguiente_viaje_en_cola(self, vehiculo_id: int):
        return self.db.query(Viaje).filter(
            Viaje.vehiculo_id == vehiculo_id,
            Viaje.estado_viaje == "en_cola",
        ).order_by(Viaje.orden_cola).with_for_update().first()

    def get_conductor(self, conductor_id: int, for_update: bool = False) -> Conductor | None:
        query = self.db.query(Conductor).filter(Conductor.id_conductor == conductor_id)
        if for_update:
            query = query.with_for_update()
        return query.first()

    def get_historial_asignaciones(self):
        conductor_usuario = aliased(Usuario)
        coordinador_usuario = aliased(Usuario)
        caficultor_usuario = aliased(Usuario)
        return self.db.query(
            HistorialAsignacion, Entrega, Vehiculo, conductor_usuario, coordinador_usuario, caficultor_usuario
        ).join(
            Entrega, HistorialAsignacion.entrega_id == Entrega.id_entrega
        ).join(
            Vehiculo, HistorialAsignacion.vehiculo_id == Vehiculo.id_vehiculo
        ).join(
            Conductor, HistorialAsignacion.conductor_id == Conductor.id_conductor
        ).join(
            conductor_usuario, Conductor.usuario_id == conductor_usuario.id_usuario
        ).join(
            coordinador_usuario, HistorialAsignacion.coordinador_id == coordinador_usuario.id_usuario
        ).join(
            caficultor_usuario, Entrega.caficultor_id == caficultor_usuario.id_usuario
        ).order_by(HistorialAsignacion.fecha_hora_asignacion.desc()).all()

    def conductor_tiene_viaje_activo(self, conductor_id: int, vehiculo_id: int) -> bool:
        return self.db.query(Vehiculo).filter(
            Vehiculo.conductor_id == conductor_id,
            Vehiculo.id_vehiculo != vehiculo_id,
            Vehiculo.estado_vehiculo == "en camino",
        ).first() is not None

    def vehiculo_tiene_entrega_activa(self, vehiculo_id: int) -> bool:
        return self.db.query(Entrega).join(
            Solicitud, Entrega.solicitud_id == Solicitud.id_solicitud
        ).join(Carga, Solicitud.carga_id == Carga.id_carga).filter(
            Carga.vehiculo_id == vehiculo_id,
            Entrega.estado_entrega.in_(["pendiente", "en camino"]),
        ).first() is not None

    def asignar_vehiculo(self, entrega: Entrega, vehiculo: Vehiculo, conductor: Conductor, cooperativa: Cooperativa, solicitud: Solicitud, carga: Carga, coordinador_id: int):
        # La carga representa el peso real que se transportará en esta entrega.
        carga.peso_kg = entrega.cantidad_kg
        carga.vehiculo_id = vehiculo.id_vehiculo
        carga.cooperativa_id = cooperativa.id_cooperativa
        vehiculo.conductor_id = conductor.id_conductor
        self.db.add(HistorialAsignacion(
            entrega_id=entrega.id_entrega,
            carga_id=carga.id_carga,
            vehiculo_id=vehiculo.id_vehiculo,
            conductor_id=conductor.id_conductor,
            coordinador_id=coordinador_id,
            fecha_hora_asignacion=utc_now_naive(),
        ))
        # La asignación no cambia el estado: el conductor debe reportarlo explícitamente.
        self.db.commit()
        self.db.refresh(entrega)
        return entrega

    def crear_evento_conductor(self, evento: HistorialEvento) -> HistorialEvento:
        self.db.add(evento)
        self.db.commit()
        self.db.refresh(evento)
        return evento

    def get_evento_conductor_por_client_id(
        self, client_event_id: UUID, conductor_id: int
    ) -> HistorialEvento | None:
        return self.db.query(HistorialEvento).filter(
            HistorialEvento.client_event_id == client_event_id,
            HistorialEvento.conductor_id == conductor_id,
        ).first()

    def get_eventos_conductor(self, carga_id: UUID, conductor_id: int, ahora: datetime):
        return self.db.query(HistorialEvento).filter(
            HistorialEvento.carga_id == carga_id,
            HistorialEvento.conductor_id == conductor_id,
            HistorialEvento.expira_en > ahora,
        ).order_by(HistorialEvento.fecha_hora_evento.desc()).limit(20).all()

    def get_notificaciones_eventos(
        self,
        ahora: datetime,
        caficultor_id: int | None = None,
        entrega_id: UUID | None = None,
        estado: str | None = None,
        tipo_evento: str | None = None,
        incluir_fotos: bool = True,
    ):
        conductor_usuario = aliased(Usuario)
        caficultor_usuario = aliased(Usuario)
        query = self.db.query(
            HistorialEvento, Carga, Entrega, Vehiculo, conductor_usuario, caficultor_usuario
        ).join(
            Carga, HistorialEvento.carga_id == Carga.id_carga
        ).join(
            Solicitud, Solicitud.carga_id == Carga.id_carga
        ).join(
            Entrega, Entrega.solicitud_id == Solicitud.id_solicitud
        ).outerjoin(
            Vehiculo, Carga.vehiculo_id == Vehiculo.id_vehiculo
        ).join(
            Conductor, HistorialEvento.conductor_id == Conductor.id_conductor
        ).join(
            conductor_usuario, Conductor.usuario_id == conductor_usuario.id_usuario
        ).join(
            caficultor_usuario, Entrega.caficultor_id == caficultor_usuario.id_usuario
        ).filter(HistorialEvento.expira_en > ahora)
        query = query.options(
            load_only(Carga.id_carga, Carga.peso_kg),
            load_only(Entrega.id_entrega, Entrega.estado_entrega),
            load_only(Vehiculo.placa),
            load_only(caficultor_usuario.nombre_usuario, caficultor_usuario.apellido),
        )
        if not incluir_fotos:
            query = query.options(
                load_only(conductor_usuario.nombre_usuario, conductor_usuario.apellido),
                load_only(HistorialEvento.id_evento, HistorialEvento.tipo_evento,
                          HistorialEvento.descripcion_evento, HistorialEvento.fecha_hora_evento,
                          HistorialEvento.expira_en),
            )
        if caficultor_id is not None:
            query = query.filter(Entrega.caficultor_id == caficultor_id)
        if entrega_id is not None:
            query = query.filter(Entrega.id_entrega == entrega_id)
        if estado is not None:
            query = query.filter(Entrega.estado_entrega == estado)
        if tipo_evento is not None:
            query = query.filter(HistorialEvento.tipo_evento == tipo_evento)
        return query.order_by(HistorialEvento.fecha_hora_evento.desc()).limit(50).all()

    def eliminar_evento(self, evento_id: UUID) -> bool:
        evento = self.db.query(HistorialEvento).filter(HistorialEvento.id_evento == evento_id).first()
        if evento is None:
            return False
        self.db.delete(evento)
        self.db.commit()
        return True

    def eliminar_eventos_expirados(self, ahora: datetime) -> int:
        eliminados = self.db.query(HistorialEvento).filter(
            HistorialEvento.expira_en <= ahora
        ).delete(synchronize_session=False)
        self.db.commit()
        return eliminados
