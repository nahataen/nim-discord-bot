# Agente de Discord + NVIDIA NIM (sin comandos /)

Bot aparte de botpoppa. No toca Zyra ni botpoppa. Vive en su propio servidor nuevo de Quaxly.

**No hay comandos `/`.** Se le habla etiquetando al bot en un mensaje del servidor, en lenguaje natural. Ejemplo: `@NIMBot crea 5 canales de texto dentro de la categoría Juegos y crea el rol Mod`.

## Los 2 modos

- **Modo admin (solo el usuario definido en el env (no se adjunto hasta despliegue en producción)):** las herramientas. En `/ia` ya no existe nada: al etiquetar al bot en lenguaje natural, el agente arma un plan y ejecuta cambios en el servidor, o usa una herramienta guardada. Máximo 10 cambios por pedido.
- **Modo conversación (todos los demás):** solo responde mensajes. Si otra persona le pide crear/borrar/mover cosas, el bot responde que eso solo lo hace el admin. Ninguna herramienta se ejecuta sin ser el admin.

## Qué puede hacer el admin (herramientas)

- **Canales:** crear categorías y canales (texto, voz, anuncios, foro, media, escenario), renombrar, mover de categoría, editar tema/ritmo lento/nsfw/límite de usuarios/bitrate/posición, permisos por rol o usuario en un canal, sincronizar permisos, borrar.
- **Hilos y foro:** crear hilos (públicos, privados o desde un mensaje), crear publicaciones en foro/media, archivar/desbloquear/bloquear hilos, añadir o quitar miembros de un hilo.
- **Roles:** crear (color, mencionable, separado, permisos menos Administrator), editar, borrar, mover de posición, dar y quitar.
- **Miembros:** apodo, timeout (silenciar) y quitarlo, expulsar, banear/desbanear, mover/desconectar de voz, silenciar/ensordecer en voz.
- **Mensajes:** enviar o responder (con embed, botón de enlace o adjunto), encuestas (polls nativas), DM a un usuario, editar, borrar uno o varios, fijar/desfijar, reaccionar.
- **Servidor:** editar nombre/descripción, eventos programados (voz, escenario o externos), invitaciones, escenarios en vivo, emojis y stickers, webhooks (su URL nunca se muestra), regla de automoderación por palabras, ver auditoría reciente.
- **Del propio bot, en lenguaje natural:** qué modelo usa, listar modelos de NVIDIA, cambiar de modelo, ver/crear/usar herramientas guardadas, cada una en su propia carpeta `src/herramientas/extras/<herramienta>/<herramienta>.js` (solo las crea y usa el admin; una herramienta nueva solo puede lo que permite `ayuda`, con su permiso verificado).
- Las acciones destructivas (borrar, expulsar, banear) solo van si el pedido las dice expresamente. Cada herramienta verifica el permiso concreto del bot en Discord y, si falta, dice cuál activar. No hace falta Administrator.

## Memoria y comportamiento (carpeta `memoria/`)

- `memoria/soul.md` — su comportamiento y personalidad. Se lee en cada conversación; edítalo sin tocar código (si falta, el bot usa una personalidad de respaldo). Ningún proceso automático lo modifica: la adaptación a cada persona va en su propio memory.
- `memoria/memory.md` — registro general recopilado de lo que le escriben al bot (acotado a las últimas 100 entradas).
- `memoria/usuarios/<id>-<nombre>/memory.md` — por cada persona que le habla etiquetándolo: lo que le escribió (últimas 50 entradas breves) y notas. Cada quien tiene la suya.
- **Auto-compactado:** cuando un registro se llena (50 por persona, 100 el general), lo más viejo no se borra en silencio: se deduplica y se funde en una sola línea «Resumen automático» en Notas (temas más repetidos + ejemplos representativos, acotada), que se actualiza sola en cada compactación.
- Al conversar no carga todo el historial: un enrutador indexa la memoria y selecciona solo los fragmentos relevantes para el mensaje actual (más el más reciente de esa persona), además del alma completa (es corta) y los últimos 12 mensajes del canal donde lo etiquetan, recortados, para seguir el hilo grupal entre varios usuarios.
- Solo se guarda lo que le escriben a él (mensajes que lo etiquetan o que responde por ser un tema interesante); el resto del canal solo se lee como contexto en ese momento.
- Sin que lo etiqueten puede participar si el tema parece interesante (te nombra, pregunta abierta, debate…), con cooldown de 5 min por canal y 30 min por persona, y solo en modo conversación.
- En el canal 🚮・bot-testing (`1580482582217367622`) el admin puede hablarle sin @: solo sus mensajes de ahí (y de sus hilos) cuentan como dirigidos al bot, herramientas incluidas.
- Con Larry (@GenAi) hay rivalidad: si manda un mensaje en el canal, le responde etiquetándolo hasta 3 veces por día (contador en `memoria/contador-larry.json`); después, silencio hasta mañana.

## 1. Crea el bot en Discord (5 minutos)

1. Ve a https://discord.com/developers/applications > New Application. Ponle un nombre, por ejemplo `NIM Bot`.
2. A la izquierda, Bot > Reset Token. Copia ese token. Es como una contraseña, no lo pases por chat.
3. En esa misma página, baja a Privileged Gateway Intents y activa:
   - Message Content Intent
   - Server Members Intent
4. A la izquierda, General Information. Copia el Application ID. Ese es CLIENT_ID.
5. A la izquierda, OAuth2 > URL Generator. Marca **solo `bot`** (sin `applications.commands`, porque no hay comandos /).
   En Bot Permissions marca: View Channels, Send Messages, Read Message History, Manage Channels, Manage Roles, Use Slash Commands. Y además, para usar todas las herramientas del modo admin: Manage Messages, Manage Threads, Create Public Threads, Create Private Threads, Moderate Members, Kick Members, Ban Members, Manage Nicknames, Move Members, Mute Members, Deafen Members, Create Events, Manage Events, Manage Guild Expressions, Manage Webhooks, Manage Guild, View Audit Log, Create Instant Invite, Add Reactions.
   No marques Administrator.
6. Copia la dirección que se genera abajo, ábrela en el navegador, elige tu servidor y agrégalo.
7. El ID del servidor: en Discord, Ajustes > Avanzado > activa Modo desarrollador. Luego clic derecho al servidor > Copiar ID (ese es GUILD_ID). Tu usuario ya está fijo como único admin en el código (`src/config/config.js`, ADMIN_ID), no va en el .env.

El rol del bot tiene que estar por encima de los roles que va a dar. En Discord: Ajustes del servidor > Roles, arrastra el rol del bot arriba de esos roles.

## 2. Llave de NVIDIA NIM

1. Ve a https://build.nvidia.com, entra con tu cuenta.
2. Abre el modelo GLM-5.3-Flash y dale a Get API Key. Copia la llave que empieza con `nvapi-`.
3. Esa llave va en el `.env`, nunca en el código ni en el chat.

Si en tu cuenta el modelo aparece con otro nombre exacto, cambia NVIDIA_MODEL en el `.env` por ese nombre. También puedes pedírselo al agente en lenguaje natural: «@Bot lista los modelos» y «@Bot cambia al modelo <nombre exacto>». El modelo por defecto ya es de contexto máximo (1M tokens, según su ficha oficial en NVIDIA; es el tope del catálogo). Si tu modelo elegido es otro menor, pídele «@Bot usa el modelo con más contexto» y se cambia solo al de mayor contexto disponible en tu llave (1M; si ninguno de 1M estuviera, uno de 262K).

## 3. Dónde vive ahora

Este bot reemplazó a botpoppa en el servidor Zyra de Quaxly. Hay una copia de seguridad de botpoppa en el panel.

Para actualizarlo en Zyra: sube el zip nuevo, descomprímelo en la raíz, y no toques el `.env`, `memoria/memory.md` ni `memoria/usuarios/` que ya tienes. Luego en la consola corre: `npm install` (una vez) y arranca el servidor con `node index.js`. No hay comando de despliegue: al arrancar, el bot borra de Discord cualquier comando `/` antiguo que hubiera quedado registrado.

## 4. Prueba (etiquetando al bot, en lenguaje natural)

En tu servidor, como admin (`1319272465092051035`):

- `@Bot hola, ¿qué eres?` — debe responder como conversación.
- `@Bot crea un rol llamado Prueba` — debe crearlo.
- `@Bot crea 5 canales de texto dentro de la categoría Juegos` — debe crearlos y decir qué hizo.
- `@Bot ¿qué modelo usas?` — debe decir el modelo actual.
- `@Bot ¿qué herramientas tienes?` — lista tus herramientas guardadas (solo tú ves la lista así).

Como otra persona (sin ser tu cuenta):

- `@Bot crea un canal` — debe responder que eso solo lo hace el admin, sin crear nada.
- `@Bot hola` — responde como conversación normal.

Si dice que no pudo hablar con NVIDIA, revisa en el `.env` que la llave empiece con `nvapi-` y que el modelo sea exacto. Si una herramienta falla por permiso, el mensaje dice cuál permiso activar en el rol del bot.

## Archivos

- `index.js` — único `index.js`: arranca el agente, escucha mensajes y al iniciar quita los comandos `/` antiguos.
- `src/mencion/` — la única entrada: atiende mensajes que etiquetan al bot (modo admin con herramientas o modo conversación).
- `src/agente/` — el cerebro en lenguaje natural: `acciones.js` decide si es admin, `plan.js` pide el plan a la IA, `ejecutar.js` reparte a canales/roles/miembros/mensajes/servidor/configuración, y `buscar.js` encuentra cosas por nombre o ID.
- `src/ia/` — cliente de NVIDIA NIM (con thinking activado), modelos e identidad (admin o usuario normal).
- `src/permisos/` — quién es el admin (solo tu ID fijo) y qué permisos tiene el bot.
- `src/config/` — lee el `.env`, tiene el `ADMIN_ID` fijo y dice qué falta.
- `src/herramientas/` — herramientas guardadas: una carpeta por herramienta en `extras/<herramienta>/` (máx. 300 líneas por módulo); el cargador las valida y `ayuda` limita lo que pueden hacer.
- `src/limpieza/` — borra de Discord los comandos `/` antiguos al arrancar.
- `src/memoria/` — lee/escribe el soul, la memoria general y la memoria por usuario, todo acotado.
- `memoria/` — datos en disco: `soul.md`, `memory.md` y `usuarios/<id>/` (no sobreescribir al actualizar).
- `.env.example` — ejemplo de lo que debe tener el `.env` real.
