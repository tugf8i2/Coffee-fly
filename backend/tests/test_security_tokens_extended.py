from datetime import datetime, timedelta, timezone
import jwt
import pytest
from fastapi import HTTPException
from app.core import auth

@pytest.mark.parametrize('mutation', ['expired','future','issuer','audience','type','missing','signature','none','algorithm'])
def test_rejects_invalid_access_tokens(monkeypatch, mutation):
    secret = 'qa-secret-at-least-thirty-two-bytes-long'
    monkeypatch.setattr(auth, 'JWT_SECRET_KEY', secret)
    now = datetime.now(timezone.utc)
    payload = dict(sub='1', jti='qa-token', type='access', iat=now, nbf=now, exp=now+timedelta(minutes=5), iss=auth.JWT_ISSUER, aud=auth.JWT_AUDIENCE)
    key, algorithm = secret, 'HS256'
    if mutation == 'expired': payload['exp'] = now-timedelta(minutes=1)
    if mutation == 'future': payload['nbf'] = now+timedelta(minutes=5)
    if mutation == 'issuer': payload['iss'] = 'untrusted'
    if mutation == 'audience': payload['aud'] = 'another-app'
    if mutation == 'type': payload['type'] = 'refresh'
    if mutation == 'missing': del payload['jti']
    if mutation == 'signature': key = 'another-secret-at-least-thirty-two-bytes'
    if mutation == 'none': key, algorithm = '', 'none'
    if mutation == 'algorithm': algorithm = 'HS512'
    with pytest.raises(HTTPException) as error:
        auth._decode_access_token(jwt.encode(payload, key, algorithm=algorithm))
    assert error.value.status_code == 401
