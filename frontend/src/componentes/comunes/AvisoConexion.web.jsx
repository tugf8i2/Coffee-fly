import { useEffect, useState, useSyncExternalStore } from 'react';
import { Image } from 'react-native';
import pajaro from '../../assets/brand/pajaro-estado.png';
import hojas from '../../assets/brand/hojas-pixelfx.png';
import { haySolicitudes, observarSolicitudes } from '../../servicios/actividadRed';
import usarAvisoConexion from '../../ganchos/usarAvisoConexion';
import './AvisoConexion.css';

const uri = (asset) => typeof asset === 'string' ? asset : asset?.uri || Image.resolveAssetSource?.(asset)?.uri;

function Pajaro() {
  return <span className="cf-status-bird" aria-hidden="true">
    <span className="cf-status-leaves" style={{ backgroundImage: `url("${uri(hojas)}")` }} />
    <img src={uri(pajaro)} alt="" />
  </span>;
}

export default function AvisoConexion({ status, children, restaurando = false }) {
  const notice = usarAvisoConexion(status);
  const pending = useSyncExternalStore(observarSolicitudes, haySolicitudes, () => false);
  const [delayed, setDelayed] = useState(false);
  useEffect(() => {
    if (!pending) {
      setDelayed(false);
      return;
    }
    const timer = setTimeout(() => setDelayed(true), 650);
    return () => clearTimeout(timer);
  }, [pending]);
  const offline = status === 'offline' || status === 'server_unreachable';
  const waiting = restaurando || (pending && delayed && !offline);
  return <div className="cf-connection-root">
    {children}
    {notice && <div className="cf-connection-overlay" role="alert" aria-live="assertive">
      <div className="cf-connection-card">
        <span className="cf-connection-symbol" aria-hidden="true">{notice.kind === 'offline' ? '◌' : '✓'}</span>
        <h2>{notice.kind === 'offline' ? 'Modo sin conexión activado' : 'Conexión restablecida'}</h2>
        <p>{notice.kind === 'offline'
          ? 'El GPS y los datos compatibles se guardan en este dispositivo para sincronizarlos al volver la conexión.'
          : 'Estamos sincronizando los datos pendientes automáticamente.'}</p>
        <strong>Este aviso se cierra en {notice.seconds} s</strong>
      </div>
    </div>}
    {!notice && waiting && <div className={restaurando ? 'cf-status-start' : 'cf-status-wait'} role="status">
      <Pajaro /><strong>{restaurando ? 'Restaurando tu sesión…' : 'Esperando respuesta de Coffee Fly…'}</strong>
    </div>}
  </div>;
}
