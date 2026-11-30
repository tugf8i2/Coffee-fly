import { estilosOperativos } from '../panel/estilosOperativos';
import FeedbackMessage from '../../componentes/comunes/MensajeRetroalimentacion';
import SelectorFecha from '../../componentes/comunes/SelectorFecha';
import { useCallback, useEffect, useState } from 'react';
import { Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { API_BASE_URL, fetchApi } from '../../configuracion';
import { bagSummary, weight } from '../../servicios/presentacionCarga';
import { styles as defaultStyles } from './HistorialEntregas.styles';
import { coordinatorModuleStyles } from '../coordinador/Coordinador.styles';

const statuses = ['todos', 'pendiente', 'en camino', 'entregado', 'cancelado'];

export default function HistorialEntregas({ token, go, user }) {
  const styles = Platform.OS === 'web' && user?.rol === 'coordinador' ? {...defaultStyles, ...coordinatorModuleStyles} : Platform.OS === 'web' && ['caficultor', 'conductor'].includes(user?.rol) ? {...defaultStyles, ...estilosOperativos} : defaultStyles;
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [farmer, setFarmer] = useState(''); const [vehicle, setVehicle] = useState('');
  const [status, setStatus] = useState('todos'); const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], total: 0, pagina: 1, tamano_pagina: 20 }); const [message, setMessage] = useState('');
  const load = useCallback(async (requestedPage = page) => {
    try {
      const query = new URLSearchParams({ pagina: String(requestedPage) });
      if (from) query.set('fecha_desde', `${from}T00:00:00`);
      if (to) query.set('fecha_hasta', `${to}T23:59:59`);
      if (farmer) query.set('caficultor_id', farmer);
      if (vehicle) query.set('vehiculo_id', vehicle);
      if (status !== 'todos') query.set('estado', status);
      const response = await fetchApi(`${API_BASE_URL}/entregas/historial?${query}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json();
      if (!response.ok) throw Error(data.detail || 'No se pudo consultar el historial.');
      setResult(data); setPage(requestedPage); setMessage('');
    } catch (error) { setMessage(error.message); }
  }, [from, to, farmer, vehicle, status, token, page]);
  useEffect(() => { load(1); }, []);
  const pages = Math.max(1, Math.ceil(result.total / 20));
  return <ScrollView contentContainerStyle={styles.page}>
    <Text style={styles.title}>Historial de entregas</Text>
    <Text style={styles.muted}>Filtra por fechas (máximo 90 días), caficultor, estado y vehículo. Los resultados se muestran de 20 en 20.</Text>
    {message ? <FeedbackMessage type="error">{message}</FeedbackMessage> : null}
    <View style={styles.formCard}>
      <SelectorFecha label="Desde" value={from} onChange={setFrom} styles={styles} maximumDate={to || undefined} />
      <SelectorFecha label="Hasta" value={to} onChange={setTo} styles={styles} minimumDate={from || undefined} />
      <Text style={styles.label}>ID de caficultor</Text><TextInput style={styles.input} value={farmer} onChangeText={(v) => setFarmer(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="Opcional" />
      <Text style={styles.label}>ID de vehículo</Text><TextInput style={styles.input} value={vehicle} onChangeText={(v) => setVehicle(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="Opcional" />
      <Text style={styles.label}>Estado</Text><View style={styles.statusActions}>{statuses.map((item) => <TouchableOpacity key={item} style={[styles.role, status === item && styles.roleActive]} onPress={() => setStatus(item)}><Text>{item}</Text></TouchableOpacity>)}</View>
      <TouchableOpacity style={styles.primary} onPress={() => load(1)}><Text style={styles.primaryText}>Aplicar filtros</Text></TouchableOpacity>
    </View>
    <Text style={styles.muted}>{result.total} entrega(s) encontrada(s).</Text>
    <View style={styles.grid}>{result.items.map((item) => <View key={item.id_entrega} style={styles.card}><Text style={styles.cardTitle}>{user?.rol === 'caficultor' ? item.estado_entrega : item.caficultor_nombre}</Text>{user?.rol === 'caficultor' && bagSummary(item) ? <Text>{bagSummary(item)}</Text> : null}<Text>Peso: {weight(item.cantidad_kg)}</Text>{user?.rol !== 'caficultor' && <Text>Estado: {item.estado_entrega}</Text>}<Text>Vehículo: {item.vehiculo_placa || 'Sin asignar'}</Text><Text>Fecha: {new Date(item.fecha_hora_entrega).toLocaleString()}</Text>{item.observaciones ? <Text>Observaciones: {item.observaciones}</Text> : null}</View>)}</View>
    {!result.items.length ? <Text style={styles.muted}>No hay entregas que coincidan con estos filtros.</Text> : null}
    <View style={styles.statusActions}><TouchableOpacity style={styles.statusButton} disabled={page <= 1} onPress={() => load(page - 1)}><Text style={styles.statusButtonText}>Anterior</Text></TouchableOpacity><Text style={styles.label}>Página {page} de {pages}</Text><TouchableOpacity style={styles.statusButton} disabled={page >= pages} onPress={() => load(page + 1)}><Text style={styles.statusButtonText}>Siguiente</Text></TouchableOpacity></View>
  </ScrollView>;
}
