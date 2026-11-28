from uuid import UUID
from datetime import datetime, time, timedelta, timezone
from app.models.inspeccion_vehiculo_models import InspeccionVehiculo

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.time import utc_now_naive
from app.core.time import to_utc_naive
from app.services.entrega_services import (
    EntregaService,
    MAX_ANTIGUEDAD_CONFIRMACION_SEGUNDOS,
    MAX_PRECISION_METROS,
    RADIO_CONFIRMACION_COOPERATIVA_METROS,
    TOLERANCIA_FUTURO_GEOCERCA_SEGUNDOS,
    _distancia_metros,
)
from app.models.historial_estado_entrega_models import HistorialEstadoEntrega
from app.models.viaje_models import Viaje
from app.repositories.viaje_repositories import ViajeRepository
from app.repositories.cola_viajes import renumerar_cola_vehiculo
from app.services.compatibilidad_transporte import evaluar_conductor, evaluar_vehiculo, hoy_colombia, licencia_compatible
from app.services.auditoria_operativa import registrar_auditoria


class ViajeService:
    def __init__(self, db: Session):
        self.repository = ViajeRepository(db)

    def _respuesta(self, viaje):
        cargas = self.repository.get_cargas_viaje(viaje.id_viaje)
        vehiculo = self.repository.get_vehiculo(viaje.vehiculo_id)
        conductor = self.repository.get_conductor(viaje.conductor_id)
        cooperativa = self.repository.get_cooperativa(viaje.cooperativa_id)
        usuario = conductor.usuarios
        return {
            "id_viaje": viaje.id_viaje, "estado_viaje": viaje.estado_viaje,
            "orden_cola": viaje.orden_cola, "vehiculo_id": viaje.vehiculo_id,
            "vehiculo_placa": vehiculo.placa, "vehiculo_foto": vehiculo.foto_vehiculo,
            "vehiculo_propietario": vehiculo.propietario_nombre,
            "conductor_id": viaje.conductor_id,
            "conductor_nombre": f"{usuario.nombre_usuario} {usuario.apellido}".strip(),
            "cooperativa_nombre": cooperativa.nombre,
            "peso_total_kg": sum(float(entrega.cantidad_kg) for entrega, _ in cargas),
            "puede_iniciar": viaje.estado_viaje == "asignado",
            "creado_en": viaje.creado_en, "iniciado_en": viaje.iniciado_en,
            "completado_en": viaje.completado_en,
            "distancia_recorrida_m": float(viaje.distancia_recorrida_m or 0),
            "cargas": [{
                "id_entrega": entrega.id_entrega,
                "caficultor_nombre": f"{caficultor.nombre_usuario} {caficultor.apellido}".strip(),
                "cantidad_kg": float(entrega.cantidad_kg), "estado_entrega": entrega.estado_entrega,
                "carga_recogida_en": entrega.carga_recogida_en,
                "orden_recoleccion": entrega.orden_recoleccion,
            } for entrega, caficultor in cargas],
        }

    def asignar(self, datos, coordinador_id: int):
        ids = list(dict.fromkeys(datos.entrega_ids))
        if len(ids) != len(datos.entrega_ids):
            raise HTTPException(status_code=400, detail="No repitas cargas en una misma asignación")
        db = self.repository.db
        try:
            vehiculo = self.repository.get_vehiculo(datos.vehiculo_id, for_update=True)
            if vehiculo is None:
                raise HTTPException(status_code=404, detail="Vehículo no encontrado")
            entregas = self.repository.get_entregas_for_update(ids)
            if len(entregas) != len(ids) or any(item.estado_entrega != "pendiente" or item.viaje_id for item in entregas):
                raise HTTPException(status_code=409, detail="Una o más cargas ya fueron asignadas")
            entregas_por_id = {item.id_entrega: item for item in entregas}
            entregas = [entregas_por_id[entrega_id] for entrega_id in ids]
            peso_total = sum(float(item.cantidad_kg) for item in entregas)
            evaluacion_vehiculo = evaluar_vehiculo(db, vehiculo, peso_total, datos.cooperativa_id)
            if not evaluacion_vehiculo["compatible"]:
                raise HTTPException(status_code=409, detail=" ".join(evaluacion_vehiculo["motivos"]))
            conductor = self.repository.get_conductor(datos.conductor_id, for_update=True)
            evaluacion_conductor = evaluar_conductor(db, conductor, vehiculo, datos.cooperativa_id)
            if not evaluacion_conductor["compatible"]:
                raise HTTPException(status_code=409, detail=" ".join(evaluacion_conductor["motivos"]))
            cooperativa = self.repository.get_cooperativa(datos.cooperativa_id)
            if cooperativa is None:
                raise HTTPException(status_code=404, detail="Cooperativa no encontrada")
            ahora = utc_now_naive()
            viaje = Viaje(
                vehiculo_id=vehiculo.id_vehiculo, conductor_id=conductor.id_conductor,
                coordinador_id=coordinador_id, cooperativa_id=datos.cooperativa_id,
                estado_viaje="en_cola" if vehiculo.estado_vehiculo == "en camino" or self.repository.tiene_viajes_pendientes(vehiculo.id_vehiculo) else "asignado",
                orden_cola=self.repository.get_orden_siguiente(vehiculo.id_vehiculo), creado_en=ahora,
            )
            EntregaService._guardar_snapshot_cooperativa(viaje, cooperativa)
            db.add(viaje); db.flush()
            for orden, entrega in enumerate(entregas, 1):
                EntregaService._guardar_snapshot_finca(entrega, entrega.caficultor)
                entrega.viaje_id = viaje.id_viaje; entrega.orden_recoleccion = orden
                entrega.solicitud.carga.vehiculo_id = vehiculo.id_vehiculo
                entrega.solicitud.carga.cooperativa_id = datos.cooperativa_id
                self.repository.agregar_historial(entrega, viaje, coordinador_id)
            registrar_auditoria(db, "viaje", viaje.id_viaje, "asignar", coordinador_id,
                                despues={"vehiculo_id": vehiculo.id_vehiculo, "conductor_id": conductor.id_conductor,
                                         "peso_total_kg": peso_total, "entrega_ids": [str(item) for item in ids]})
            db.commit()
            return self._respuesta(viaje)
        except Exception:
            db.rollback()
            raise

    def listar_conductor(self, conductor_id: int, activos=False):
        estados = ["en_camino"] if activos else ["asignado", "en_cola"]
        return [self._respuesta(viaje) for viaje in self.repository.get_viajes_conductor(conductor_id, estados)]

    def historial_conductor(self, conductor_id: int):
        return [self._respuesta(viaje) for viaje in self.repository.get_historial_conductor(conductor_id)]

    def _validar_inspeccion_diaria(self, vehiculo_id: int, conductor_id: int):
        # Las columnas almacenan UTC; la jornada operativa corresponde a Colombia.
        ahora = utc_now_naive()
        colombia = timezone(timedelta(hours=-5))
        fecha = ahora.replace(tzinfo=timezone.utc).astimezone(colombia).date()
        inicio = datetime.combine(fecha, time.min, tzinfo=colombia).astimezone(timezone.utc).replace(tzinfo=None)
        inspeccion = self.repository.db.query(InspeccionVehiculo).filter(
            InspeccionVehiculo.vehiculo_id == vehiculo_id,
            InspeccionVehiculo.conductor_id == conductor_id,
            InspeccionVehiculo.capturada_en >= inicio,
            InspeccionVehiculo.capturada_en <= ahora,
        ).order_by(InspeccionVehiculo.capturada_en.desc()).first()
        if inspeccion is None:
            raise HTTPException(status_code=409, detail="Completa y sincroniza el checklist del vehículo de hoy antes de iniciar el viaje")

    def iniciar(self, viaje_id: UUID, conductor_id: int, usuario_id: int):
        viaje = self.repository.get_viaje_for_update(viaje_id)
        if viaje is None or viaje.conductor_id != conductor_id:
            raise HTTPException(status_code=403, detail="Este viaje no está asignado al conductor")
        if viaje.estado_viaje != "asignado":
            raise HTTPException(status_code=409, detail="El viaje está en espera o ya fue iniciado")
        if self.repository.viaje_activo_vehiculo_o_conductor(viaje.vehiculo_id, conductor_id):
            raise HTTPException(status_code=409, detail="El vehículo o conductor todavía tiene un viaje activo")
        ahora = utc_now_naive()
        vehiculo = self.repository.get_vehiculo(viaje.vehiculo_id, for_update=True)
        if vehiculo.estado_vehiculo == "en mantenimiento":
            raise HTTPException(status_code=409, detail="El vehículo está en mantenimiento")
        conductor = self.repository.get_conductor(conductor_id, for_update=True)
        evaluacion_vehiculo = evaluar_vehiculo(self.repository.db, vehiculo, sum(float(item.cantidad_kg) for item, _ in self.repository.get_cargas_viaje(viaje.id_viaje)))
        # El viaje reservado y el estado "asignado" son propios de este viaje; al iniciar
        # se revalidan peso, documentos y vigencia sin bloquearse a sí mismo.
        motivos_fisicos = [motivo for motivo in evaluacion_vehiculo["motivos"] if not any(x in motivo for x in ("no está disponible", "ya tiene un viaje"))]
        if motivos_fisicos:
            raise HTTPException(status_code=409, detail=" ".join(motivos_fisicos))
        if conductor.fecha_vencimiento_licencia is None or conductor.fecha_vencimiento_licencia < hoy_colombia():
            raise HTTPException(status_code=409, detail="La licencia del conductor está vencida o sin fecha registrada")
        if not licencia_compatible(conductor.licencia, vehiculo.licencia_minima_requerida):
            raise HTTPException(status_code=409, detail="La licencia del conductor ya no es compatible con el vehículo")
        self._validar_inspeccion_diaria(viaje.vehiculo_id, conductor_id)
        viaje.estado_viaje = "en_camino"; viaje.iniciado_en = ahora
        vehiculo.estado_vehiculo = "en camino"; vehiculo.conductor_id = conductor_id
        conductor.estado_conductor = "en ruta"
        registrar_auditoria(self.repository.db, "viaje", viaje.id_viaje, "iniciar", usuario_id,
                            antes={"estado": "asignado"}, despues={"estado": "en_camino"})
        for entrega, _ in self.repository.get_cargas_viaje(viaje.id_viaje):
            self.repository.db.add(HistorialEstadoEntrega(entrega_id=entrega.id_entrega, estado_anterior=entrega.estado_entrega, estado_nuevo="en camino", usuario_id=usuario_id, fecha_hora_cambio=ahora))
            entrega.estado_entrega = "en camino"; entrega.actualizado_en = ahora
            entrega.solicitud.estado_solicitud = "en camino"
        self.repository.db.commit()
        return self._respuesta(viaje)

    def completar(self, viaje_id: UUID, conductor_id: int, usuario_id: int):
        viaje = self.repository.get_viaje_for_update(viaje_id)
        if viaje is None or viaje.conductor_id != conductor_id or viaje.estado_viaje != "en_camino":
            raise HTTPException(status_code=403, detail="No tienes este viaje activo")
        cargas = self.repository.get_cargas_viaje(viaje.id_viaje)
        if any(not entrega.carga_recogida_en for entrega, _ in cargas):
            raise HTTPException(status_code=409, detail="Confirma la recolección de todas las cargas antes de completar el viaje")
        ahora = utc_now_naive()
        ultimo = self.repository.get_ultimo_punto_viaje(viaje.id_viaje)
        if ultimo is None:
            raise HTTPException(status_code=409, detail="Activa el GPS antes de completar el viaje")
        antiguedad = (ahora - to_utc_naive(ultimo.registrada_en)).total_seconds()
        if antiguedad < -TOLERANCIA_FUTURO_GEOCERCA_SEGUNDOS:
            raise HTTPException(status_code=409, detail="La ubicación GPS tiene una hora futura no válida para completar el viaje")
        if antiguedad > MAX_ANTIGUEDAD_CONFIRMACION_SEGUNDOS:
            raise HTTPException(status_code=409, detail="Actualiza tu ubicación GPS antes de completar el viaje")
        if ultimo.precision_m is None or float(ultimo.precision_m) > MAX_PRECISION_METROS:
            raise HTTPException(status_code=409, detail="La ubicación GPS no tiene precisión suficiente para completar el viaje")
        latitud = getattr(viaje, "cooperativa_latitud_snapshot", None)
        longitud = getattr(viaje, "cooperativa_longitud_snapshot", None)
        if latitud is None or longitud is None:
            cooperativa = self.repository.get_cooperativa(viaje.cooperativa_id)
            EntregaService._guardar_snapshot_cooperativa(viaje, cooperativa, requerido=False)
            latitud = getattr(viaje, "cooperativa_latitud_snapshot", None)
            longitud = getattr(viaje, "cooperativa_longitud_snapshot", None)
            if latitud is None or longitud is None:
                raise HTTPException(status_code=409, detail="El viaje no tiene un destino de cooperativa congelado")
        distancia = _distancia_metros(float(ultimo.latitud), float(ultimo.longitud), float(latitud), float(longitud))
        if distancia > RADIO_CONFIRMACION_COOPERATIVA_METROS:
            raise HTTPException(
                status_code=409,
                detail=f"Debes estar a menos de {RADIO_CONFIRMACION_COOPERATIVA_METROS} m de la cooperativa. Distancia actual: {distancia:.0f} m",
            )
        for entrega, _ in cargas:
            self.repository.db.add(HistorialEstadoEntrega(entrega_id=entrega.id_entrega, estado_anterior=entrega.estado_entrega, estado_nuevo="entregado", usuario_id=usuario_id, fecha_hora_cambio=ahora))
            entrega.estado_entrega = "entregado"; entrega.actualizado_en = ahora
            entrega.solicitud.estado_solicitud = "entregado"
        viaje.estado_viaje = "completado"; viaje.completado_en = ahora
        vehiculo = self.repository.get_vehiculo(viaje.vehiculo_id, for_update=True)
        vehiculo.estado_vehiculo = "disponible"; vehiculo.conductor_id = None
        conductor = self.repository.get_conductor(conductor_id, for_update=True)
        conductor.estado_conductor = "disponible"
        registrar_auditoria(self.repository.db, "viaje", viaje.id_viaje, "completar", usuario_id,
                            antes={"estado": "en_camino"}, despues={"estado": "completado", "distancia_recorrida_m": getattr(viaje, "distancia_recorrida_m", 0) or 0})
        self.repository.db.flush()
        renumerar_cola_vehiculo(self.repository.db, viaje.vehiculo_id)
        self.repository.db.commit()
        return self._respuesta(viaje)
