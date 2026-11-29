from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import and_, case, func, or_
from sqlalchemy.orm import Session

from app.core.auth import require_roles
from app.core.database import get_db
from app.core.observability import process_metrics
from app.models.carga_models import Carga
from app.models.cooperativa_models import Cooperativa
from app.models.ruta_models import Ruta
from app.models.entrega_models import Entrega
from app.models.seguimiento_ubicacion_models import SeguimientoUbicacion
from app.models.solicitud_models import Solicitud
from app.models.usuario_models import Usuario
from app.models.vehiculo_models import Vehiculo
from app.models.viaje_models import Viaje

router = APIRouter(prefix="/monitoreo", tags=["Monitoreo"])
GPS_STALE_AFTER_SECONDS = 120


def classify_gps_state(last_location: datetime | None, now: datetime) -> tuple[str, int | None]:
    if last_location is None:
        return "sin_ubicacion", None
    comparable = last_location
    if comparable.tzinfo is None:
        comparable = comparable.replace(tzinfo=timezone.utc)
    age_seconds = max(0, int((now - comparable).total_seconds()))
    state = "desactualizado" if age_seconds > GPS_STALE_AFTER_SECONDS else "actualizado"
    return state, age_seconds


@router.get("/resumen")
def resumen_operacional(
    db: Session = Depends(get_db),
    _coordinador: Usuario = Depends(require_roles("coordinador")),
):
    latest = db.query(
        SeguimientoUbicacion.vehiculo_id.label("vehiculo_id"),
        SeguimientoUbicacion.viaje_id.label("viaje_id"),
        SeguimientoUbicacion.entrega_id.label("entrega_id"),
        SeguimientoUbicacion.latitud.label("latitud"),
        SeguimientoUbicacion.longitud.label("longitud"),
        SeguimientoUbicacion.precision_m.label("precision_m"),
        SeguimientoUbicacion.velocidad_m_s.label("velocidad_m_s"),
        SeguimientoUbicacion.rumbo_grados.label("rumbo_grados"),
        SeguimientoUbicacion.registrada_en.label("ultima_ubicacion"),
        func.row_number().over(
            # En viajes modernos todos los puntos se comparten por viaje. Los
            # registros heredados, que no tienen viaje_id, se agrupan por
            # entrega para mantener compatibilidad sin una segunda consulta.
            partition_by=(
                SeguimientoUbicacion.viaje_id,
                case(
                    (SeguimientoUbicacion.viaje_id.is_(None), SeguimientoUbicacion.entrega_id),
                    else_=None,
                ),
            ),
            order_by=(
                SeguimientoUbicacion.registrada_en.desc(),
                SeguimientoUbicacion.id_ubicacion.desc(),
            ),
        ).label("orden"),
    ).subquery()
    rows = db.query(
        Entrega,
        Vehiculo,
        Ruta.nombre_ruta,
        Cooperativa.nombre,
        latest.c.ultima_ubicacion,
        latest.c.latitud,
        latest.c.longitud,
        latest.c.precision_m,
        latest.c.velocidad_m_s,
        latest.c.rumbo_grados,
    ).join(
        Solicitud, Entrega.solicitud_id == Solicitud.id_solicitud
    ).outerjoin(
        Viaje, Entrega.viaje_id == Viaje.id_viaje
    ).join(Carga, Solicitud.carga_id == Carga.id_carga).join(
        Vehiculo, Carga.vehiculo_id == Vehiculo.id_vehiculo
    ).outerjoin(
        Ruta, Carga.ruta_id == Ruta.id_ruta
    ).outerjoin(
        Cooperativa, func.coalesce(Viaje.cooperativa_id, Carga.cooperativa_id) == Cooperativa.id_cooperativa
    ).outerjoin(
        latest,
        and_(
            latest.c.orden == 1,
            or_(
                and_(Entrega.viaje_id.is_not(None), latest.c.viaje_id == Entrega.viaje_id),
                and_(Entrega.viaje_id.is_(None), latest.c.viaje_id.is_(None), latest.c.entrega_id == Entrega.id_entrega),
            ),
        ),
    ).filter(
        Entrega.estado_entrega == "en camino",
        or_(
            and_(Entrega.viaje_id.is_not(None), Viaje.estado_viaje == "en_camino"),
            Entrega.viaje_id.is_(None),
        ),
    ).order_by(Entrega.fecha_hora_entrega.asc()).all()

    now = datetime.now(timezone.utc)
    vehicles = []
    seen_vehicle_ids = set()
    for (
        delivery,
        vehicle,
        route_name,
        destination,
        last_location,
        latitude,
        longitude,
        accuracy,
        speed,
        heading,
    ) in rows:
        if vehicle.id_vehiculo in seen_vehicle_ids:
            continue
        seen_vehicle_ids.add(vehicle.id_vehiculo)
        state, age_seconds = classify_gps_state(last_location, now)
        vehicles.append({
            "entrega_id": delivery.id_entrega,
            "vehiculo_id": vehicle.id_vehiculo,
            "placa": vehicle.placa,
            "ruta": route_name,
            "destino": destination,
            "estado_entrega": delivery.estado_entrega,
            "estado_gps": state,
            "ultima_ubicacion": last_location,
            "segundos_sin_actualizar": age_seconds,
            "latitud": float(latitude) if latitude is not None else None,
            "longitud": float(longitude) if longitude is not None else None,
            "precision_m": float(accuracy) if accuracy is not None else None,
            "velocidad_m_s": float(speed) if speed is not None else None,
            "rumbo_grados": float(heading) if heading is not None else None,
        })
    return {
        "generado_en": now,
        "umbral_gps_segundos": GPS_STALE_AFTER_SECONDS,
        "vehiculos_en_camino": len(vehicles),
        "vehiculos_actualizados": sum(item["estado_gps"] == "actualizado" for item in vehicles),
        "vehiculos_desactualizados": sum(item["estado_gps"] == "desactualizado" for item in vehicles),
        "vehiculos_sin_ubicacion": sum(item["estado_gps"] == "sin_ubicacion" for item in vehicles),
        "metricas_proceso": process_metrics.snapshot(),
        "vehiculos": vehicles,
    }
