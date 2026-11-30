# Documentación de Coffee Fly

Revisión del 30 de noviembre de 2026. Consulte el estado de aceptación para saber qué se probó, en qué entorno y qué falta por validar. [Estado de las pruebas](ESTADO_DE_PRUEBAS.md) · [Control de cambios de requisitos](CONTROL_DE_CAMBIOS.md) · [Expediente del proyecto en Drive](https://drive.google.com/drive/folders/1NYiT9gOA8Bu41cpsM6EQluAtD7MNLe5E)

| Área | Referencias |
| --- | --- |
| Desarrollo | [Arquitectura y API](DOCUMENTACION-BACKEND-FRONTEND.md) · [Frontend](../frontend/README.md) · [Módulos](DOCUMENTACION-COMPLETA-FRONTEND-SRC.md) · [Componentes](DOCUMENTACION-COMPONENTES-FRONTEND.md) |
| Flujos operativos | [Coordinador](DISENO_COORDINADOR.md) · [Conductor](DISENO_CONDUCTOR.md) · [Vehículos, pesos y licencias](VEHICULOS_PESOS_LICENCIAS.md) · [Llamadas](MISION_LLAMADAS_LIVEKIT.md) |
| GPS y navegación | [Seguimiento por rol](GPS_TRACKING.md) · [Navegación](NAVIGATION_ARCHITECTURE.md) · [Guía del conductor](DISENO_GPS_CONDUCTOR.md) · [Rutas](ROUTING_ENGINE.md) · [Modo offline](NAVIGATION_OFFLINE.md) |
| Verificación | [Pruebas de navegación](NAVIGATION_TESTING.md) · [Protocolo físico GPS](PRUEBAS-FISICAS-GPS.md) · [Auditoría GPS](AUDITORIA-GPS-ARQUITECTURA.md) |
| Operación | [Hostless y memoria](HOSTLESS_DEPLOYMENT.md) · [Seguridad](SEGURIDAD_Y_OPERACION.md) · [Plan de respaldo](../documentacion_coffeefly/Plan_de_Respaldo_Coffee_Fly.docx) · [Vista previa local](../scripts/local-preview/README.md) |
| Infraestructura cartográfica | [OSRM](../infra/osrm/README.md) · [Valhalla](../infra/valhalla/README.md) · [Servidor de teselas](../infra/tiles/README.md) |
| Diseño y antecedentes | [Cambios de diseño](GUIA_CAMBIOS_DISENO.md) · [Modo oscuro](AUDITORIA_MODO_OSCURO.md) · [Bitácora de sesiones](MISION_ACTIVA.md) · [Entregables de formación y manuales](../documentacion_coffeefly/) |
| Datos | [Modelos vigentes](../backend/app/models/) · [Migraciones](../backend/migrations/) · [Diccionario preliminar](Diccionario%20de%20Datos%20Preliminar.docx) · [Diagrama relacional original](ER-Coffee%20Fly.pdf) |

## Skills del repositorio

| Trabajo | Procedimiento |
| --- | --- |
| Crear efectos de pixel art y exportar hojas de sprites | [PixelFX](../.agents/skills/pixelfx/SKILL.md) · [Biblioteca y herramientas de origen](https://github.com/patch-gg/pixelfx/tree/5294518ce7c72e48b6100a744596e0acf57f2826) · [Licencia MIT](../.agents/skills/pixelfx/LICENSE) |
| Revisar la jerarquía visual, la tipografía y el espaciado de una pantalla | [Unslop](../.agents/skills/unslop/SKILL.md), de Damir Sokolovsky · [Versión de origen](https://github.com/heydamir/unslop/tree/620163eedb3529d9cd23a3994ed8d287d06f760d) · [Licencia CC BY 4.0](../.agents/skills/unslop/LICENSE) |
| Modificar una pantalla, un rol o su navegación | [Frontend Expo](../.agents/skills/frontend-expo/SKILL.md) |
| Modificar endpoints, permisos o persistencia | [Backend FastAPI](../.agents/skills/backend-fastapi/SKILL.md) |
| Mantener mapas y medir consultas de flota | [Rastreo por rol](../.agents/skills/rastreo-por-rol/SKILL.md) · [Rendimiento del mapa](../.agents/skills/rendimiento-del-mapa/SKILL.md) |
| Verificar un requisito y registrar su cierre | [Pruebas y evidencia](../.agents/skills/pruebas-y-evidencia/SKILL.md) |
| Actualizar documentación y publicar una revisión | [Actualización y publicación](../.agents/skills/actualizacion-y-publicacion/SKILL.md) |
