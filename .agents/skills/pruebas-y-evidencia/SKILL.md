---
name: pruebas-y-evidencia
description: Verificar casos CP, SEC, ENC y defectos de Coffee Fly con pruebas locales, físicas o de producción.
---

1. Identifica el requisito, ID y criterio de aceptación en `Docs/ESTADO_DE_PRUEBAS.md`. Sigue los enlaces a la matriz y al informe de ejecución. Conserva la diferencia entre prueba diseñada y resultado observado.
2. Reproduce con datos ficticios y registra commit, plataforma, entorno, pasos, resultado esperado y observado. Para fallos de memoria mide el mismo flujo y volumen antes y después, diferenciando RSS del proceso y memoria de la instancia.
3. Para asignaciones concurrentes comprueba que se crea un solo viaje. Para offline comprueba que se conserva la operación, se sincroniza una vez y se recupera la sesión en la plataforma indicada.
4. Marca el caso como cerrado localmente o por confirmación del usuario cuando la evidencia cubra su criterio. Si falta una condición, indica exactamente cuál y conserva el estado parcial. Vincula la regresión al defecto por ID.
5. Actualiza la matriz y la guía específica en Git. Conserva fecha y enlace de la evidencia original. Mantén datos de personas y secretos fuera de las capturas y del repositorio.
