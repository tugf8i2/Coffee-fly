---
name: frontend-expo
description: Modificar pantallas web o móviles, estados de sesión y navegación por rol en Coffee Fly.
---

1. Lee `frontend/AGENTS.md` y la versión de Expo en `frontend/package.json`. Sigue la pantalla desde `frontend/src/aplicacion` hasta el módulo del rol y sus variantes web y nativa.
2. Localiza la llamada a la API, su consumidor y los estados de carga, vacío, error y reconexión. Para mapas, usa también las skills de rastreo por rol y rendimiento del mapa.
3. Comprueba montaje, abandono y retorno a la pantalla. En asignaciones cuenta las consultas de catálogos, notificaciones y resumen. Repite la confirmación con dos cargas y verifica el refresco de la selección.
4. Desde `frontend/`, ejecuta `npm ci`, `npm test` y `npm run export:web`. Si cambió código móvil, exporta con `npx expo export --platform android` y prueba en el dispositivo cuando el cambio dependa de GPS, cámara, WebView o segundo plano.
5. Registra rol, plataforma, flujo ejercitado y resultado. Distingue exportación de JavaScript, compilación de APK y ejecución física.
