# Llamadas de Coffee Fly · validación y operación

Objetivo: verificar llamadas de voz y vídeo entre coordinador y conductor cuando uno usa Wi-Fi y el otro datos móviles, y al repetir llamadas sin reiniciar la app.

- [x] Crear acceso LiveKit limitado al viaje y a cada llamada desde el backend.
- [x] Preparar el cliente web que usa la APK para enviar audio y vídeo por LiveKit.
- [x] Guardar `LIVEKIT_URL`, `LIVEKIT_API_KEY` y `LIVEKIT_API_SECRET` como variables privadas de la App en Hostless. Falta validar los valores mediante una sesión real. No guardar valores en Git.
- [x] Probar en la publicación oficial llamadas en ambos sentidos, varias llamadas consecutivas y apagado y encendido de cámara.
- [x] CP-016 cerrado. El usuario confirmó el 28 de noviembre que la llamada se recuperó al pasar de Wi-Fi a datos móviles sin intermitencia.
- [x] Publicar el commit `658d5b8` en `master`: la API nueva responde en el dominio oficial.
- [x] Repetir tres llamadas web → APK sin reiniciar, con un móvil en Wi-Fi y otro en datos móviles (confirmado por el usuario).
- [x] Verificar nombre, tono y colgar en la llamada APK → web (confirmado por el usuario).
- [x] Comprobar que la cámara se ve en el otro dispositivo al encenderla, apagarla y volverla a encender, con audio continuo (confirmado por el usuario).
- [x] Comprobar una llamada web → APK de 60 segundos con audio continuo en ambos sentidos (confirmado por el usuario).
- [ ] Rotar la clave compartida por chat tras la prueba y actualizar el secret privado en Hostless.

La aplicación mantiene el sistema anterior mientras falte alguna variable LiveKit. Las llamadas requieren conexión a Internet; las funciones de datos sin conexión son un trabajo separado.

La comprobación funcional está cerrada por confirmación del usuario. Para la operación quedan la rotación del secreto y la comprobación autenticada del modo de medios en el entorno desplegado. [Estado de las pruebas](ESTADO_DE_PRUEBAS.md)
