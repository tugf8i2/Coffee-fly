import FeedbackMessage from '../../componentes/comunes/MensajeRetroalimentacion';
import { useState } from 'react';
import { useFonts, DancingScript_600SemiBold } from '@expo-google-fonts/dancing-script';
import { Image, ImageBackground, KeyboardAvoidingView, Platform, ScrollView, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';

import CampoFormulario from '../../componentes/comunes/CampoFormulario';
import { API_BASE_URL, fetchApi } from '../../configuracion/ClienteApi';
import { identificarDispositivo } from '../../servicios/identidadDispositivo';
import { styles } from './IniciarSesion.styles';
import background from '../../assets/brand/coffee-landscape.jpg';
import panelBackground from '../../assets/brand/coffee-panel.jpg';
import logo from '../../assets/brand/login-logo.png';

export default function IniciarSesion({ onLogin }) {
  const [mottoFontLoaded] = useFonts({ DancingScript_600SemiBold });
  const { width } = useWindowDimensions();
  const desktop = width >= 900;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const submit = async () => {
    if (loading) return;
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password.trim()) {
      setError('Escribe tu correo y contraseña.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const device = await identificarDispositivo().catch(() => ({}));
      const response = await fetchApi(`${API_BASE_URL}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail, password, ...device }),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.detail || 'No se pudo iniciar sesión');
      await onLogin(data.user, data.access_token);
    } catch (reason) {
      setError(reason.message);
    } finally {
      setLoading(false);
    }
  };
  return <KeyboardAvoidingView style={styles.loginPage} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView style={styles.loginScroller} contentContainerStyle={styles.loginScroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} alwaysBounceVertical>
      <View style={[styles.loginLayout, !desktop && styles.loginLayoutMobile]}>
        <ImageBackground source={desktop ? panelBackground : background} resizeMode="cover" imageStyle={styles.coverImage} style={[styles.loginVisual, !desktop && styles.loginVisualMobile]}>
          {desktop && <View style={styles.caption}>
            <Text style={[styles.motto, mottoFontLoaded && styles.mottoFont]}>Del campo a su destino</Text>
          </View>}
        </ImageBackground>

        <View style={[styles.loginPanel, !desktop && styles.loginPanelMobile]}>
          <View style={[styles.loginCard, !desktop && styles.mobileForm]}>
            <View style={styles.brand}>
              <Image source={logo} style={styles.logo} resizeMode="contain" accessible={false} />
              <Text style={styles.brandName}>Coffee Fly</Text>
            </View>
            <Text accessibilityRole="header" style={styles.loginTitle}>Inicia sesión</Text>
            <Text style={styles.loginDescription}>Usa el correo asignado a tu cuenta.</Text>
            <View style={styles.loginFields}>
              <CampoFormulario
                label="Correo electrónico"
                value={email}
                onChangeText={setEmail}
                styles={styles}
                placeholder="nombre@ejemplo.com"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="username"
              />
              <CampoFormulario
                label="Contraseña"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                maxLength={20}
                styles={styles}
                placeholder="Ingresa tu contraseña"
                textContentType="password"
                onSubmitEditing={submit}
              />
            </View>
            {error ? <FeedbackMessage type="error">{error}</FeedbackMessage> : null}
            <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: loading, busy: loading }} style={[styles.loginButton, loading && styles.loading]} onPress={submit} disabled={loading}>
              <Text style={styles.loginButtonText}>{loading ? 'Iniciando sesión…' : 'Iniciar sesión'}</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.loginCopyright}>© 2026 Coffee Fly</Text>
        </View>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}
