import React from 'react';
import BannerCafe from '../../componentes/comunes/BannerCafe';
import Icon from './IconoRegistrador.web';

export default function ResumenCaficultor({ user, data, error, go, onRefresh }) {
  const metrics = Object.entries(data?.metricas || {});
  return <div className="op-summary farmer-summary">
    <BannerCafe compact eyebrow="Mi cosecha" title={`Hola, ${user?.nombre || user?.nombre_usuario || 'caficultor'}`}/>
    <button className="farmer-request" onClick={() => go('request')}><Icon name="clipboard"/>Solicitar recolección</button>
    {error && <div className="reg-alert" role="alert">{error}<button onClick={onRefresh}>Reintentar</button></div>}
    <section className="farmer-ledger" aria-label="Resumen de recolecciones">
      {metrics.map(([key, value]) => <div key={key}><strong>{typeof value === 'number' ? value.toLocaleString('es-CO') : value}</strong><span>{key.replaceAll('_', ' ')}</span></div>)}
    </section>
    {!metrics.length && <p role="status">{error ? 'Resumen no disponible.' : data ? 'Todavía no hay movimientos.' : 'Cargando tu resumen…'}</p>}
    <div className="farmer-links">
      <button onClick={() => go('farmerDashboard')}><Icon name="file"/><span><strong>Mi actividad</strong><small>Solicitudes, entregas y seguimiento</small></span></button>
      <button onClick={() => go('farmLocation')}><Icon name="pin"/><span><strong>Mi finca</strong><small>Punto de recogida del café</small></span></button>
    </div>
    <footer className="reg-footer"><span>{data?.actualizado_en && `Actualizado: ${new Date(data.actualizado_en).toLocaleString('es-CO')}`}</span><button className="reg-text-button" onClick={onRefresh}>Actualizar resumen</button></footer>
  </div>;
}
