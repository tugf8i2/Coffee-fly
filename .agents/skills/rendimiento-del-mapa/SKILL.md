---
name: rendimiento-del-mapa
description: Verificar consumo de red, actualización de símbolos y ciclo de vida del rastreo Coffee Fly.
---
1. Ejecuta las pruebas de frontend desde frontend con npm test -- --runInBand. Revisa backend/tests/integration_monitoring_live.py y las pruebas de tiempo real para la verificación con servidor de pruebas.
2. Compara una flota con un vehículo y otra con cincuenta. En Network cuenta peticiones a monitoreo/resumen durante tres ciclos. Debe haber una por ciclo en ambos casos. Filtrar la lista debe usar los datos en memoria.
3. Abre el detalle A, cambia a B y vuelve al resumen. Comprueba que solo el detalle visible mantiene un WebSocket y que el anterior deja de recibir mensajes.
4. Oculta la pestaña y regresa. Comprueba pausa de consultas, reanudación y antigüedad del GPS. En dispositivo verifica que el conductor sigue registrando su viaje.
5. Mide con el perfilador durante paneo y con vehículos detenidos. Verifica que cambiar las posiciones no recrea el mapa, la ruta ni los iconos. Registra plataforma, tamaño de flota y resultados observados.
