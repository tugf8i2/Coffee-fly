---
name: backend-fastapi
description: Cambiar la API FastAPI, las consultas SQLAlchemy y el esquema de Coffee Fly manteniendo permisos e integridad.
---

1. Sigue la ruta desde `backend/app/api` a los esquemas, servicios, repositorios y modelos. Identifica los contratos usados por web, APK y clientes con datos pendientes.
2. Verifica rol y pertenencia del recurso. Para asignaciones, conserva validación transaccional de carga, conductor y vehículo. Para sincronización, comprueba reintentos con el mismo identificador de cliente.
3. En listados, selecciona solo columnas necesarias y comprueba consultas por elemento. Compara la respuesta habitual con la compacta para preservar clientes anteriores.
4. Si cambia el esquema, revisa `backend/migrations` y prueba la actualización con PostgreSQL aislado. Desde `backend/`, instala `requirements-dev.lock.txt` y ejecuta `python -m pytest -q tests` con una base de prueba configurada.
5. Registra respuesta, códigos de estado, volumen y concurrencia. Actualiza la referencia de API y el caso afectado en `Docs/ESTADO_DE_PRUEBAS.md`.
