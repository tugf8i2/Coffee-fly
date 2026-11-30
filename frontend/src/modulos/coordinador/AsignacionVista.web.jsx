import { useState } from 'react';
import Icon from '../panel/IconoRegistrador.web';

export default function AsignacionVista({
  deliveries,
  vehicles,
  drivers,
  cooperatives,
  selectedDeliveries,
  selectedVehicle,
  selectedDriver,
  selectedCooperative,
  setSelectedDeliveries,
  setSelectedVehicle,
  setSelectedDriver,
  setSelectedCooperative,
  selectedWeight,
  saving,
  refreshing,
  message,
  messageType,
  onAssign,
  onRefresh,
  onCancel,
  onHistory,
  onIncomplete,
  vehicleEligibility = {},
  driverEligibility = {},
  checkingVehicles = false,
  checkingDrivers = false,
}) {
  const [vehicleSearch, setVehicleSearch] = useState('');
  const [driverSearch, setDriverSearch] = useState('');
  const choice = (selected) => `coord-choice ${selected ? 'selected' : ''}`;
  const visibleVehicles = vehicles.filter(item =>
    `${item.placa} ${item.tipo_vehiculo}`.toLowerCase().includes(vehicleSearch.trim().toLowerCase()));
  const visibleDrivers = drivers.filter(item =>
    item.nombre_conductor.toLowerCase().includes(driverSearch.trim().toLowerCase()));
  const count = selectedDeliveries.length;
  const weight = `${selectedWeight.toLocaleString('es-CO')} kg`;
  const capacity = vehicleEligibility[selectedVehicle?.id_vehiculo];
  const license = driverEligibility[selectedDriver?.id_conductor];
  function nextStep() {
    if (!count) return 'Selecciona al menos una carga.';
    if (count > 50) return 'Elige un máximo de 50 cargas por viaje.';
    if (checkingVehicles) return 'Verificando capacidad y documentos…';
    if (!selectedVehicle || !capacity?.compatible) return 'Elige un vehículo compatible con la carga.';
    if (checkingDrivers) return 'Verificando licencias…';
    if (!selectedDriver || !license?.compatible) return 'Elige un conductor compatible con el vehículo.';
    if (!selectedCooperative) return 'Selecciona la cooperativa de destino.';
    return '';
  }
  const pending = nextStep();
  return (
    <div className="coord-assignment-page">
      <div className="coord-heading">
        <div>
          <h1>Asignar transporte</h1>
          <p>
            Selecciona las cargas, un vehículo, un conductor y la cooperativa de
            destino.
          </p>
        </div>
      </div>
      {message && (
        <div
          className="coord-notice"
          role={messageType === 'error' ? 'alert' : 'status'}
        >
          {message}
        </div>
      )}
      <section className="coord-card">
        <h2>
          <Icon name="clipboard" size={20} />
          Cargas pendientes
        </h2>
        <p>{count} {count === 1 ? 'carga seleccionada' : 'cargas seleccionadas'} · {weight}</p>
        <div className="coord-loads">
          {deliveries.map((item) => {
            const selected = selectedDeliveries.some(
              (load) => load.id_entrega === item.id_entrega,
            );
            return (
              <button
                key={item.id_entrega}
                className={choice(selected)}
                role="checkbox"
                aria-checked={selected}
                disabled={saving}
                onClick={() =>
                  setSelectedDeliveries((current) =>
                    selected
                      ? current.filter(
                          (load) => load.id_entrega !== item.id_entrega,
                        )
                      : [...current, item],
                  )
                }
              >
                <div>
                  <strong>{item.caficultor_nombre}</strong>
                  <small>
                    {item.cantidad_kg.toLocaleString('es-CO')} kg · CF-
                    {String(item.id_entrega).slice(0, 8)}
                  </small>
                </div>
                <span className="coord-choice-dot" />
              </button>
            );
          })}
        </div>
        {!deliveries.length && <p>No hay cargas pendientes de asignación.</p>}
      </section>
      <div className="coord-assignment-grid">
        <section className="coord-card">
          <h2>
            <Icon name="truck" size={20} />
            Vehículos · capacidad y documentos
          </h2>
          <label className="coord-search">
            <input
              aria-label="Buscar vehículo para asignar"
              placeholder="Buscar vehículo…"
              value={vehicleSearch}
              onChange={(event) => setVehicleSearch(event.target.value)}
            />
          </label>
          {visibleVehicles.map((item) => (
              <button
                key={item.id_vehiculo}
                role="radio"
                aria-checked={selectedVehicle?.id_vehiculo === item.id_vehiculo}
                disabled={saving || (selectedWeight > 0 && vehicleEligibility[item.id_vehiculo]?.compatible !== true)}
                className={choice(
                  selectedVehicle?.id_vehiculo === item.id_vehiculo,
                )}
                onClick={() => {
                  setSelectedVehicle(item);
                  setSelectedDriver(null);
                }}
              >
                <span className="coord-truck-icon">
                  <Icon name="truck" size={38} />
                </span>
                <div>
                  <strong>{item.placa}</strong>
                  <small>
                    {item.tipo_vehiculo} ·{' '}
                    {(item.capacidad_kg / 1000).toLocaleString('es-CO')} t
                  </small>
                  <small>
                    {item.estado_vehiculo === 'en camino' ? 'En ruta · próximo viaje en cola' : 'Disponible para iniciar'}
                  </small>
                  {selectedWeight > 0 && <small>Capacidad restante: {vehicleEligibility[item.id_vehiculo]?.capacidad_restante_kg?.toLocaleString('es-CO') ?? '—'} kg</small>}
                  {vehicleEligibility[item.id_vehiculo]?.motivos?.map((reason) => <small key={reason} className="coord-assignment-reason">{reason}</small>)}
                </div>
                <span className="coord-choice-dot" />
              </button>
            ))}
          {checkingVehicles && <p>Verificando vehículos con el servidor…</p>}
          {vehicles.length > 0 && !visibleVehicles.length && <p>No hay vehículos que coincidan con la búsqueda.</p>}
          {!vehicles.length && <p>No hay vehículos programables.</p>}
        </section>
        <section className="coord-card">
          <h2>
            <Icon name="driver" size={20} />
            Conductores
          </h2>
          <label className="coord-search">
            <input
              aria-label="Buscar conductor para asignar"
              placeholder="Buscar conductor…"
              value={driverSearch}
              onChange={(event) => setDriverSearch(event.target.value)}
            />
          </label>
          {visibleDrivers.map((item, index) => (
              <button
                key={item.id_conductor || index}
                role="radio"
                aria-checked={
                  !!item.id_conductor &&
                  selectedDriver?.id_conductor === item.id_conductor
                }
                disabled={saving || !selectedVehicle || driverEligibility[item.id_conductor]?.compatible !== true}
                className={choice(
                  !!item.id_conductor &&
                    selectedDriver?.id_conductor === item.id_conductor,
                )}
                onClick={() => {
                  if (!item.id_conductor || !item.tiene_foto_licencia)
                    return onIncomplete(item);
                  setSelectedDriver(item);
                }}
              >
                <span className="coord-avatar">
                  {item.foto_perfil ? <img src={item.foto_perfil} alt={`Foto de ${item.nombre_conductor}`}/> : <Icon name="user" size={27} />}
                </span>
                <div>
                  <strong>{item.nombre_conductor}</strong>
                  <small>Licencia: {item.licencia || 'No registrada'}</small>
                  <small>Vence: {driverEligibility[item.id_conductor]?.fecha_vencimiento_licencia || 'sin fecha'}</small>
                  <small>
                    {!selectedVehicle ? 'Pendiente de elegir vehículo' : checkingDrivers ? 'Verificando licencia…'
                      : driverEligibility[item.id_conductor]?.compatible === false ? 'No compatible'
                      : driverEligibility[item.id_conductor]?.compatible ? 'Compatible' : 'Sin verificar'}
                  </small>
                  {driverEligibility[item.id_conductor]?.motivos?.map((reason) => <small key={reason} className="coord-assignment-reason">{reason}</small>)}
                </div>
                <span className="coord-choice-dot" />
              </button>
            ))}
          {!selectedVehicle && <p>Selecciona primero un vehículo.</p>}
          {checkingDrivers && <p>Verificando licencias con el servidor…</p>}
          {drivers.length > 0 && !visibleDrivers.length && <p>No hay conductores que coincidan con la búsqueda.</p>}
          {!drivers.length && <p>No hay conductores registrados.</p>}
        </section>
      </div>
      <section className="coord-card">
        <h2>
          <Icon name="pin" size={20} />
          Cooperativa de destino
        </h2>
        <div className="coord-loads">
          {cooperatives.map((item) => (
            <button
              key={item.id_cooperativa}
              role="radio"
              aria-checked={
                selectedCooperative?.id_cooperativa === item.id_cooperativa
              }
              disabled={saving}
              className={choice(
                selectedCooperative?.id_cooperativa === item.id_cooperativa,
              )}
              onClick={() => setSelectedCooperative(item)}
            >
              <div>
                <strong>{item.nombre}</strong>
                <small>{item.direccion}</small>
                <small>
                  {item.ciudad}, {item.departamento}
                </small>
              </div>
              <span className="coord-choice-dot" />
            </button>
          ))}
        </div>
        {!cooperatives.length && (
          <p>
            El registrador debe crear una cooperativa con ubicación antes de
            asignar.
          </p>
        )}
      </section>
      <section className="coord-card coord-trip-review">
        <h2>Resumen del viaje</h2>
        <dl>
          <div><dt>Cargas</dt><dd>{count} · {weight}</dd></div>
          <div><dt>Vehículo</dt><dd>{selectedVehicle?.placa || 'Sin seleccionar'}</dd></div>
          <div><dt>Conductor</dt><dd>{selectedDriver?.nombre_conductor || 'Sin seleccionar'}</dd></div>
          <div><dt>Destino</dt><dd>{selectedCooperative?.nombre || 'Sin seleccionar'}</dd></div>
        </dl>
        <p role="status">{saving ? 'Guardando la asignación…' : pending || 'Viaje listo para asignar.'}</p>
        <button className="coord-button" disabled={saving || Boolean(pending)} onClick={onAssign}>
          {saving ? 'Asignando viaje…' : 'Confirmar asignación'}
        </button>
      </section>
      <div className="coord-actions">
        <button
          className="coord-button secondary"
          disabled={saving}
          onClick={onHistory}
        >
          Historial de asignaciones
        </button>
        <button
          className="coord-button secondary"
          disabled={saving || refreshing}
          onClick={onRefresh}
        >
          {refreshing ? 'Actualizando…' : 'Actualizar disponibilidad'}
        </button>
        <button
          className="coord-button secondary"
          disabled={saving}
          onClick={onCancel}
        >
          Cancelar
        </button>

      </div>
    </div>
  );
}
