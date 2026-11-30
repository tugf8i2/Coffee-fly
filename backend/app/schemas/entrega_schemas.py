from datetime import datetime
from typing import Literal, Optional
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, field_validator


class EntregaCreate(BaseModel):
    solicitud_id: UUID
    fecha_hora_entrega: datetime
    observaciones: Optional[str] = Field(default=None, max_length=500)


class EntregaResponse(BaseModel):
    id_entrega: UUID
    solicitud_id: UUID
    caficultor_id: int
    cantidad_kg: float
    fecha_hora_entrega: datetime
    observaciones: Optional[str] = None
    estado_entrega: str
    carga_recogida_en: Optional[datetime] = None
    motivo_cancelacion: Optional[str] = None
    cancelada_en: Optional[datetime] = None
    cancelada_por: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)


class CancelarEntregaRequest(BaseModel):
    motivo: str = Field(min_length=10, max_length=500)


class ActualizarEstadoEntregaRequest(BaseModel):
    estado_entrega: Literal["pendiente", "en camino", "entregado", "cancelado"]
    modificado_en: Optional[datetime] = None


class HistorialEstadoEntregaResponse(BaseModel):
    id_historial: UUID
    estado_anterior: str
    estado_nuevo: str
    usuario_id: int
    usuario_nombre: str
    fecha_hora_cambio: datetime


class HistorialEstadoEntregaLoteResponse(HistorialEstadoEntregaResponse):
    entrega_id: UUID


class EntregaAsignadaResponse(EntregaResponse):
    caficultor_nombre: str
    vehiculo_placa: str


class ReportarEventoConductorRequest(BaseModel):
    tipo_evento: Literal["inicio del viaje", "retraso", "llegada", "inconveniente", "entrega realizada", "daño vehicular", "parada baño", "imprevisto nuevo"]
    detalle: Optional[str] = Field(default=None, max_length=250)
    client_event_id: Optional[UUID] = None
    capturada_en: Optional[datetime] = None
    fotos_evidencia: list[str] = Field(default_factory=list, max_length=4)

    @field_validator("fotos_evidencia")
    @classmethod
    def validar_fotos(cls, values):
        for value in values:
            if len(value) > 3_000_000 or not value.startswith(("data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,")):
                raise ValueError("Cada evidencia debe ser una imagen válida de hasta 3 MB")
        return values


class EventoConductorResponse(BaseModel):
    id_evento: UUID
    client_event_id: Optional[UUID] = None
    tipo_evento: str
    descripcion_evento: str
    fecha_hora_evento: datetime
    expira_en: datetime
    fotos_evidencia: list[str] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)


class NotificacionEventoResponse(EventoConductorResponse):
    entrega_id: UUID
    carga_id: UUID
    carga_peso_kg: float
    caficultor_nombre: str
    estado_recoleccion: str
    vehiculo_placa: Optional[str] = None
    conductor_nombre: str
    conductor_foto_perfil: Optional[str] = None


class SolicitudActivaEntregaResponse(BaseModel):
    id_solicitud: UUID
    caficultor_id: int
    caficultor_nombre: str
    fecha_hora_solicitud: datetime
    cantidad_solicitada_kg: float
    peso_bulto_kg: Optional[float] = None
    cantidad_bultos: Optional[int] = None
    peso_extra_kg: float = 0
    grupos_bultos: Optional[list[dict]] = None


class AsignarVehiculoRequest(BaseModel):
    vehiculo_id: int = Field(gt=0)
    conductor_id: int = Field(gt=0)
    cooperativa_id: int = Field(gt=0)


class CooperativaDisponibleResponse(BaseModel):
    id_cooperativa: int
    nombre: str
    departamento: str
    ciudad: str
    direccion: str


class ConfirmarCargaResponse(BaseModel):
    entrega_id: UUID
    carga_recogida_en: datetime
    etapa_viaje: Literal["hacia_cooperativa"] = "hacia_cooperativa"


class EntregaPendienteAsignacionResponse(BaseModel):
    id_entrega: UUID
    caficultor_nombre: str
    cantidad_kg: float
    fecha_hora_entrega: datetime
    observaciones: Optional[str] = None


class VehiculoDisponibleResponse(BaseModel):
    id_vehiculo: int
    placa: str
    tipo_vehiculo: str
    modelo: Optional[str] = None
    capacidad_kg: float
    carga_actual_kg: float
    capacidad_disponible_kg: float
    estado_vehiculo: str


class ConductorDisponibleResponse(BaseModel):
    id_conductor: Optional[int] = None
    nombre_conductor: str
    foto_perfil: Optional[str] = None
    licencia: Optional[str] = None
    tiene_foto_licencia: bool = False


class HistorialAsignacionResponse(BaseModel):
    id_asignacion: UUID
    entrega_id: UUID
    caficultor_nombre: str
    cantidad_kg: float
    vehiculo_placa: str
    conductor_nombre: str
    coordinador_nombre: str
    fecha_hora_asignacion: datetime


class EntregaHistorialItem(EntregaResponse):
    grupos_bultos: Optional[list[dict]] = None
    cantidad_bultos: Optional[int] = None
    peso_bulto_kg: Optional[float] = None
    peso_extra_kg: Optional[float] = None
    caficultor_nombre: str
    vehiculo_id: Optional[int] = None
    vehiculo_placa: Optional[str] = None


class EntregaHistorialPagina(BaseModel):
    items: list[EntregaHistorialItem]
    total: int
    pagina: int
    tamano_pagina: int


class RegistrarUbicacionRequest(BaseModel):
    client_point_id: UUID = Field(default_factory=uuid4)
    latitud: float = Field(ge=-90, le=90)
    longitud: float = Field(ge=-180, le=180)
    precision_m: float = Field(ge=0, le=10000, allow_inf_nan=False)
    velocidad_m_s: Optional[float] = Field(default=None, ge=0, le=200)
    rumbo_grados: Optional[float] = Field(default=None, ge=0, le=360)
    capturada_en: Optional[datetime] = None


class RegistrarUbicacionResponse(BaseModel):
    estado: Literal["guardado", "duplicado"]
    id_ubicacion: UUID
    client_point_id: UUID
    registrada_en: datetime
    distancia_recorrida_m: float = 0


class SincronizarUbicacionesRequest(BaseModel):
    puntos: list[RegistrarUbicacionRequest] = Field(min_length=1, max_length=200)


class ResultadoSincronizacionPunto(BaseModel):
    client_point_id: UUID
    estado: Literal["guardado", "duplicado", "rechazado"]
    id_ubicacion: Optional[UUID] = None
    registrada_en: Optional[datetime] = None
    distancia_recorrida_m: float = 0
    detalle: Optional[str] = None


class SincronizarUbicacionesResponse(BaseModel):
    recibidos: int
    guardados: int
    duplicados: int
    rechazados: int
    resultados: list[ResultadoSincronizacionPunto]
    distancia_recorrida_m: float = 0


class CalcularRutaNavegacionRequest(BaseModel):
    latitud_origen: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitud_origen: float = Field(ge=-180, le=180, allow_inf_nan=False)


class PuntoRutaNavegacion(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class InstruccionRutaNavegacion(BaseModel):
    texto: str = Field(min_length=1, max_length=500)
    distancia_m: float = Field(ge=0)
    duracion_s: float = Field(ge=0)
    coordenada: PuntoRutaNavegacion | None = None


class RutaNavegacionResponse(BaseModel):
    etapa: Literal["hacia_finca", "hacia_cooperativa"]
    proveedor: Literal["osrm", "valhalla"]
    puntos: list[PuntoRutaNavegacion] = Field(min_length=2)
    instrucciones: list[InstruccionRutaNavegacion]
    distancia_m: float = Field(ge=0)
    duracion_s: float = Field(ge=0)


class PuntoRutaResponse(BaseModel):
    client_point_id: Optional[UUID] = None
    latitud: float
    longitud: float
    registrada_en: datetime
    precision_m: Optional[float] = None
    velocidad_m_s: Optional[float] = None
    rumbo_grados: Optional[float] = None


class SeguimientoEntregaResponse(BaseModel):
    ruta: Optional[str] = None
    entrega_id: UUID
    estado_entrega: str
    vehiculo_id: int
    vehiculo_placa: str
    conductor_nombre: Optional[str] = None
    conductor_foto_perfil: Optional[str] = None
    destino: Optional[str] = None
    destino_latitud: Optional[float] = None
    destino_longitud: Optional[float] = None
    destino_actualizado_en: Optional[datetime] = None
    etapa_viaje: Literal["hacia_finca", "hacia_cooperativa"] = "hacia_finca"
    carga_recogida_en: Optional[datetime] = None
    recoleccion: Optional[str] = None
    recoleccion_latitud: Optional[float] = None
    recoleccion_longitud: Optional[float] = None
    cooperativa_nombre: Optional[str] = None
    cooperativa_destino: Optional[str] = None
    cooperativa_latitud: Optional[float] = None
    cooperativa_longitud: Optional[float] = None
    distancia_recoleccion_m: Optional[float] = None
    radio_confirmacion_m: float = 250
    puede_confirmar_carga: bool = False
    total_puntos: int = 0
    ruta_truncada: bool = False
    distancia_recorrida_m: float = 0
    puntos: list[PuntoRutaResponse]
