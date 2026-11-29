import { useMemo, useState } from 'react';
import usePolling from './usarSondeo';
import { seleccionarPosicionSeguimiento } from '../servicios/posicionSeguimiento';

export default function useTrackingPosition(points) {
  const [now, setNow] = useState(Date.now);
  usePolling(() => setNow(Date.now()), 15000);
  return useMemo(() => seleccionarPosicionSeguimiento(points, Math.max(now, Date.now())), [points, now]);
}
