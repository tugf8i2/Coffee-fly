# Estado de las pruebas de Coffee Fly

Revisión del 30 de noviembre de 2026 sobre `master` en `a7479e8`. El informe de ejecución del 28 de noviembre contiene 25 casos de requisitos y 15 de seguridad y cifrado. De los 40 casos, 30 están cerrados y 10 siguen parciales. [Informe de ejecución](https://docs.google.com/spreadsheets/d/1uNc3R03t5oWHxnrxKZw5DBs1EsaoC6N2XLZbUTxADCI/edit#gid=1884512068) · [Plan de calidad y trazabilidad](https://docs.google.com/spreadsheets/d/126s9YeSXtSMUpWJgNqEPg6EHXeKjvFRc2ZU4sdJ0ZaU/edit#gid=2063143220)

## Casos de prueba

Los 27 cierres locales cubren el escenario y el entorno del informe. Los tres cierres por confirmación corresponden a pruebas físicas de GPS y de recuperación de llamada que el usuario declaró aprobadas el 28 de noviembre. [Confirmaciones](https://docs.google.com/spreadsheets/d/1uNc3R03t5oWHxnrxKZw5DBs1EsaoC6N2XLZbUTxADCI/edit#gid=801743716)

| Caso | Requisito | Escenario | Estado | Alcance pendiente |
| --- | --- | --- | --- | --- |
| CP-001 | RF-01 | Registro de usuarios y roles | Cerrado · prueba local | — |
| CP-002 | RF-02 | Autenticación y sesiones revocables | Cerrado · prueba local | — |
| CP-003 | RF-03 | Solicitud de recolección de café | Cerrado · prueba local | — |
| CP-004 | RF-04 | Registro de entrega de café | Cerrado · prueba local | — |
| CP-005 | RF-05 | Actualización de estado y geocerca | Cerrado · confirmación del usuario | — |
| CP-006 | RF-06 | Consulta de historial de entregas | Cerrado · prueba local | — |
| CP-007 | RF-07 | Registro y gestión de vehículos | Cerrado · prueba local | — |
| CP-008 | RF-08 | Asignación de vehículo a entrega | Cerrado · prueba local | — |
| CP-009 | RF-09 | Consulta de estado de vehículos | Cerrado · prueba local | — |
| CP-010 | RF-10 | Seguimiento GPS en tiempo real | Cerrado · confirmación del usuario | — |
| CP-011 | RF-11 | Funcionamiento en modo offline | Parcial | GPS físico confirmado por el usuario. Quedan validaciones específicas de MBTiles nativo y recuperación de APK tras cierre. |
| CP-012 | RF-12 | Sincronización automática de datos | Cerrado · prueba local | — |
| CP-013 | RF-13 | Gestión de novedades en ruta | Parcial | Notificación de novedades entre dispositivos físicos durante ruta. |
| CP-014 | RF-14 | Generación y exportación de reportes | Cerrado · prueba local | — |
| CP-015 | RF-15 | Dashboard / Panel de inicio por rol | Cerrado · prueba local | — |
| CP-016 | RF-16 | Comunicaciones LiveKit por viaje | Cerrado · confirmación del usuario | — |
| CP-017 | RF-17 | Checklist operativo diario | Cerrado · prueba local | — |
| CP-018 | RF-18 | Asignación transaccional de viajes | Cerrado · prueba local | — |
| CP-019 | RNF-01 | Usabilidad y accesibilidad web | Parcial | Revisión manual de teclado, lector de pantalla y todas las pantallas y prueba de usabilidad con usuarios. |
| CP-020 | RNF-02 | Disponibilidad offline rural | Parcial | GPS físico confirmado por el usuario. Jornada offline extendida y modo avión físico no descritos específicamente en su confirmación. |
| CP-021 | RNF-03 | Rendimiento y tiempos de respuesta | Parcial | Volumen representativo, percentiles sostenidos y carga en infraestructura productiva. |
| CP-022 | RNF-04 | Seguridad, privacidad y Habeas Data | Parcial | Validación HTTPS y configuración productiva, prueba de penetración completa, política/consentimiento y canal de datos personales. |
| CP-023 | RNF-05 | Escalabilidad e integridad de BD | Parcial | Volumen y carga sostenida representativos de producción. |
| CP-024 | RNF-06 | Compatibilidad multiplataforma | Parcial | Instalar y ejecutar la APK corregida y una compilación de iOS. |
| CP-025 | RNF-07 | Confiabilidad y recuperación ante fallos | Parcial | Cierre forzado de APK, recuperación de claves/borrado del navegador y RPO/RTO productivos. |
| SEC-001 | RNF-04 | JWT: firma, algoritmo y vigencia | Cerrado · prueba local | — |
| SEC-002 | RF-02 | Contraseñas Argon2id | Cerrado · prueba local | — |
| SEC-003 | RNF-04 | Roles e identidad de recursos | Cerrado · prueba local | — |
| SEC-004 | RNF-04 | Cabeceras y CORS | Cerrado · prueba local | — |
| SEC-005 | RNF-04 | Dependencias vulnerables | Cerrado · prueba local | — |
| SEC-006 | RNF-04 | Análisis estático Bandit | Cerrado · prueba local | — |
| SEC-007 | RNF-04 | Origen de navegación y puente WebView | Parcial | Validación de las guardas en una APK reconstruida e instalada. Se verificó código y pruebas unitarias. |
| ENC-001 | RF-11 | AES-256-GCM y texto Unicode | Cerrado · prueba local | — |
| ENC-002 | RF-11 | Nonce distinto por escritura | Cerrado · prueba local | — |
| ENC-003 | RF-11 | Integridad y manipulación | Cerrado · prueba local | — |
| ENC-004 | RNF-04 | Clave errónea y no exportable | Cerrado · prueba local | — |
| ENC-005 | RF-11 | Migración y corrupción | Cerrado · prueba local | — |
| ENC-006 | RNF-07 | Persistencia tras recargar | Cerrado · prueba local | — |
| ENC-007 | RF-12 | Concurrencia y separación de usuarios | Cerrado · prueba local | — |
| ENC-008 | RF-11 | Cifrado en Android físico | Cerrado · prueba local | — |

## Correcciones

| Defecto | Escenario reproducido | Estado de la corrección |
| --- | --- | --- |
| DEF-001 · Media | El manual solicita copiar .env.example, pero la plantilla raíz no existe. | Cerrado · corrección verificada |
| DEF-002 · Alta | Backend y frontend aceptaban 7 caracteres; el requisito pide mínimo 8. | Cerrado · corrección verificada |
| DEF-003 · Alta | La API permitía iniciar el viaje sin inspección diaria. El flujo inicial lo reprodujo. | Cerrado · corrección verificada |
| DEF-004 · Media | El registro quitaba tzinfo sin convertir: una hora -05:00 quedaba guardada como si fuera UTC. | Cerrado · corrección verificada |
| DEF-005 · Alta | Cola y cachés web en localStorage legible; corrupción borraba datos. | Cerrado · corrección verificada |
| DEF-006 · Alta | Mensajes de GPS/cámara del WebView sin validación global de origen; navegación externa no restringida. | Parcial · falta probar la corrección en una APK instalada |
| DEF-007 · Alta | npm: 12 alertas, incluida crítica. pip-audit: 61 avisos en cuatro paquetes. | Cerrado · corrección verificada |
| DEF-008 · Media | axe-core detectó contraste 4,48:1 y atribuciones del mapa distinguibles solo por color. | Cerrado · corrección verificada |

## Regresión posterior en `master`

La revisión de asignaciones pasó 169 pruebas de backend y 195 de frontend. En diez ciclos locales con PostgreSQL, el pico de memoria residente de la API después del inicio de sesión pasó de 190,0 a 98,3 MiB. El pico incluyendo el inicio de sesión fue de 156,7 MiB con el cambio. Dos coordinadores intentaron asignar la misma carga y se creó un solo viaje. CP-021 conserva estado parcial hasta medir carga sostenida en producción. [Cambio de asignaciones](https://github.com/tugf8i2/Coffee-fly/pull/28)

## Exportación de reportes · tarea #25

La regresión de CP-014 comprobó el contrato abstracto, la generación de PDF y Excel, la validación y el aislamiento de las notas entre descargas. Las pruebas de la API cubren los permisos de ambos roles y el rechazo de formatos desconocidos. El 30 de noviembre de 2026 pasaron 170 pruebas de backend y 25 subpruebas con Python 3.12. [Pruebas de API](../backend/tests/test_report_api.py) · [Implementación y criterios de POO](DOCUMENTACION-BACKEND-FRONTEND.md#programación-orientada-a-objetos-en-la-exportación-de-reportes)
