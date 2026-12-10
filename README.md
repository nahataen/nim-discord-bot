# Agente Discord + NVIDIA NIM

Agente ligero para Discord conectado a NVIDIA NIM sin comandos `/`.

## Flujo
1. Verifica por Discord User ID (`OWNER_ID` / `ADMIN_ID`) si quien escribe es el **owner** o un **usuario común**.
2. **Owner**: tiene acceso exclusivo a herramientas para inspeccionar y manipular canales de Discord (categorías, canales, permisos, hilos, publicaciones, invitaciones y mensajes de canal). Si solicita algo para lo que no existe herramienta, responde explícitamente que no cuenta con ella.
3. **Usuario común**: modo solo chat usando `memoria/soul.md` y la memoria en disco (`memoria/memory.md` y `memoria/usuarios/`).
4. Toda salida se adapta al formato de Discord y se divide automáticamente si supera el límite por mensaje.

## Estructura esencial
- `index.js`: arranque de Discord y servidor HTTP en puerto `3000`.
- `src/config/config.js`: configuración desde variables de entorno.
- `src/permisos/permisos.js`: validación de owner por ID y permisos del bot.
- `src/ia/cliente.js`: cliente NVIDIA NIM usando `NVIDIA_MODEL`.
- `src/agente/1-habla-ia.js`, `2-pedidos.js`, `3-acciones.js`, `catalogo-discord.js`: agente y herramientas exclusivas de canales de Discord.
- `src/mencion/mencion.js`: entrada de mensajes y formato de salida para Discord.
- `src/contexto/`: motor que carga en caliente los archivos de `memoria/` (`soul.md`, `memory.md` y `memoria/prompts/*.md`).
