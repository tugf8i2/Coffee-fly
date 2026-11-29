import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';
import { vehicleFeatures } from './simbolosVehiculos';

export default function useVehicleSymbols(markers) {
  const target = useMemo(() => vehicleFeatures(markers), [markers]);
  const [display, setDisplay] = useState(target);
  const previous = useRef(target);
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    if (Platform.OS === 'web') {
      const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
      const sync = () => setReduce(Boolean(query?.matches));
      sync();
      query?.addEventListener('change', sync);
      return () => query?.removeEventListener('change', sync);
    }
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (active) setReduce(value);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  useEffect(() => {
    const start = new Map(
      previous.current.features.map((f) => [f.properties.key, f.geometry.coordinates]),
    );
    const changed = target.features.some((f) => {
      const point = start.get(f.properties.key);
      return (
        point &&
        f.properties.image === 'camion' &&
        point.some((v, i) => v !== f.geometry.coordinates[i])
      );
    });
    const show = (data) => {
      previous.current = data;
      setDisplay(data);
    };
    if (!changed || reduce) {
      show(target);
      return;
    }
    const began = Date.now();
    const timer = setInterval(() => {
      const hidden =
        AppState.currentState === 'background' ||
        (typeof document !== 'undefined' && document.hidden);
      const t = hidden ? 1 : Math.min(1, (Date.now() - began) / 400);
      if (t === 1) {
        clearInterval(timer);
        show(target);
        return;
      }
      show({
        ...target,
        features: target.features.map((f) => {
          const p = start.get(f.properties.key);
          if (!p || f.properties.image !== 'camion') return f;
          const coordinates = f.geometry.coordinates.map((v, i) => p[i] + (v - p[i]) * t);
          return { ...f, geometry: { ...f.geometry, coordinates } };
        }),
      });
    }, 50);
    return () => clearInterval(timer);
  }, [target, reduce]);
  return display;
}
