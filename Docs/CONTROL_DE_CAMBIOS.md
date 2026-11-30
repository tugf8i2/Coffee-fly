# Control de cambios de requisitos

Revisión documental del 30 de noviembre de 2026. La especificación inicial de Cumbre Cafetera describe el registro de vehículos y conductores por un administrador u operador. La versión 5.0 incorpora trabajo sin conexión y seguimiento. La especificación 6.0 y la matriz de calidad detallan los roles y los criterios evaluados en Coffee Fly. Las revisiones posteriores se identifican por su commit en Git.

| Referencia | Alcance anterior | Cambio y motivo | Comprobación |
| --- | --- | --- | --- |
| Proyecto inicial → v6.0 | Administración y operación de rutas con permisos generales | El registrador gestiona usuarios y el coordinador asigna recursos. El conductor opera su viaje y el caficultor solicita y consulta su recolección. La separación limita el acceso a la información del viaje. | RF-01, RF-03 y RF-08 · CP-001, CP-003 y CP-008 cerrados |
| v5.0 → implementación vigente | La especificación de seguridad indicaba bcrypt | La aplicación utiliza Argon2id para almacenar contraseñas. El criterio verifica el algoritmo y la protección de credenciales. | SEC-002 cerrado en entorno local |
| v6.0 → `c876c99` | Seguimiento GPS del transporte | El mapa adapta la visibilidad al rol y muestra la antigüedad del punto para interpretar datos que llegan con retraso. | CP-010 cerrado por confirmación física y [cambio #27](https://github.com/tugf8i2/Coffee-fly/pull/27) |
| v6.0 → `a8b3dd6` | Asignación de conductor, vehículo y carga | La asignación conserva las reglas transaccionales y reduce la lectura de fotos y las consultas concurrentes para operar con memoria limitada. | CP-008 y CP-018 cerrados localmente. CP-021 parcial en producción. [Cambio #28](https://github.com/tugf8i2/Coffee-fly/pull/28) |

Fuentes de requisitos y de ejecución. [Proyecto inicial](https://docs.google.com/document/d/1bJA8Tyrg2aMeOIikNVXSCiyVY2JweOVi/edit) · [Especificación v5.0](https://drive.google.com/open?id=1Y5kQHWJEmycBUyfNc1erUM-PXkUoHba2) · [Especificación v6.0](../documentacion_coffeefly/Coffee%20FLy_Actualizado_v6.0.docx) · [Resultados por caso](ESTADO_DE_PRUEBAS.md)
