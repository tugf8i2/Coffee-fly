from datetime import datetime, timedelta
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4
import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from app.models.inspeccion_vehiculo_models import InspeccionVehiculo
from app.services.viaje_services import ViajeService

@pytest.mark.parametrize('hours,vehicle,driver,allowed', [(0,1,1,True),(-1,1,1,True),(-24,1,1,False),(1,1,1,False),(0,2,1,False),(0,1,2,False)])
def test_daily_checklist_requires_current_colombia_day_and_matching_resources(hours,vehicle,driver,allowed):
    engine=create_engine('sqlite:///:memory:')
    InspeccionVehiculo.__table__.create(engine)
    now=datetime(2026,11,28,15)
    with Session(engine) as db:
        db.add(InspeccionVehiculo(client_inspection_id=uuid4(),vehiculo_id=vehicle,conductor_id=driver,viaje_id=uuid4(),estado_general='aprobada',items=[],capturada_en=now+timedelta(hours=hours),sincronizada_en=now))
        db.commit()
        service=ViajeService.__new__(ViajeService);service.repository=SimpleNamespace(db=db)
        with patch('app.services.viaje_services.utc_now_naive',return_value=now):
            if allowed: service._validar_inspeccion_diaria(1,1)
            else:
                with pytest.raises(HTTPException) as error: service._validar_inspeccion_diaria(1,1)
                assert error.value.status_code==409
    engine.dispose()

def test_daily_checklist_uses_colombia_date_at_utc_midnight():
    engine=create_engine('sqlite:///:memory:');InspeccionVehiculo.__table__.create(engine)
    now=datetime(2026,11,29,2)
    with Session(engine) as db:
        db.add(InspeccionVehiculo(client_inspection_id=uuid4(),vehiculo_id=1,conductor_id=1,viaje_id=uuid4(),estado_general='aprobada',items=[],capturada_en=datetime(2026,11,28,15),sincronizada_en=now));db.commit()
        service=ViajeService.__new__(ViajeService);service.repository=SimpleNamespace(db=db)
        with patch('app.services.viaje_services.utc_now_naive',return_value=now): service._validar_inspeccion_diaria(1,1)
    engine.dispose()
