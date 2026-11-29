import { GeoJSONSource, Images, Layer } from '@maplibre/maplibre-react-native';
import { plateLayout, platePaint, truckImages, truckLayout } from './simbolosVehiculos';
import useVehicleSymbols from './usarSimbolosVehiculos';

export default function CapaVehiculos({ markers, onSelect }) {
  const data = useVehicleSymbols(markers);
  return (
    <>
      <Images images={truckImages} />
      <GeoJSONSource
        id="cf-vehiculos"
        data={data}
        onPress={onSelect && ((e) => onSelect(e.nativeEvent.features[0]?.properties?.key))}
      >
        <Layer id="cf-camiones" type="symbol" layout={truckLayout} />
        <Layer id="cf-placas" type="symbol" layout={plateLayout} paint={platePaint} />
      </GeoJSONSource>
    </>
  );
}
