# Baseplate

Un dashboard de staff para grupos de Roblox que alojas tú, donde cada sección es un lienzo que diseñas. [Read in English](README.md)

![El editor](docs/editor.png)

Al crear una compañía, un asistente te pregunta por tu grupo, tu aspecto y las secciones que quieres, y después abre cada una en un lienzo. Arrastra, redimensiona y superpón bloques, escribe tus textos y añade imágenes. Puedes volver a cambiarlo cuando quieras. También puedes editar el menú, todos los colores y textos, la página de entrada, y subir tus propias fuentes e imágenes.

Incluye formularios para solicitudes, exámenes y apelaciones, con página pública y revisión en equipo, y permisos por rango, por departamento y por persona.

El editor tiene capas, selección múltiple, alineación, ajuste en studs (con 0 se mueve libre), zoom, vista de móvil y versiones anteriores. Todo se actualiza al momento: quién está conectado, reacciones, notificaciones y un aviso si dos personas editan el mismo lienzo. Hay más de 45 bloques: encuestas, metas, cuentas atrás, cumpleaños, organigrama, calendario de actividad, horas con más gente, calendario de ausencias y muchos más, con una plantilla para cada sección. Cada persona tiene su página, con los datos que tú elijas, su hora local, su cadena de mando, su actividad, su historial y sus ausencias. Hay buscador con Ctrl K o ⌘K, ocho aspectos completos y diseños que puedes guardar en un archivo y compartir.

El manual completo, en inglés, está en [`docs/site`](docs/site/index.html): ábrelo en un navegador o publica esa carpeta como una web.

## Probarlo

Necesitas Node 22.18 o posterior.

```bash
npm install
npm run demo
```

Abre http://localhost:3000. La demo usa datos inventados. Tus cambios se guardan en `data/demo.db`: borra ese archivo para empezar de cero. Quien la abre entra como propietario, así que no la publiques en internet. Para verla en español: `DEMO_LANG=es npm run demo`.

## Instalarlo

```bash
cp .env.example .env    # pon tu dirección en PUBLIC_URL
docker compose up -d
docker compose logs     # muestra tu código de instalación
```

Abre la dirección, escribe el código y entra con tu usuario de Roblox. La primera persona que entra es la propietaria.

Sin Docker: `npm install && npm run build && npm start`, con las variables de `.env.example` exportadas en tu terminal o servicio.

Antes de invitar a nadie, pon delante un proxy con HTTPS (Caddy, Nginx, Cloudflare Tunnel), cambia `PUBLIC_URL` a la dirección https y pon `TRUST_PROXY=1`. El proxy no debe acumular las respuestas de `/api/w/…/events`, que mantienen todo al día (en Nginx, `proxy_buffering off`).

## Conectar Roblox

| Qué | Qué necesita |
| --- | --- |
| Tú, el propietario | El código de instalación del registro. También sirve más adelante si te quedas fuera |
| Que entren los demás | Una clave de Open Cloud en Ajustes > Integraciones: cada persona pega una frase en su perfil. O una app de OAuth de Roblox, mira `.env.example`, con un límite de 10 personas mientras Roblox no la revise. Puedes tener las dos |
| Rangos y miembros | Nada si tu grupo muestra su lista de miembros. Los grupos nuevos la ocultan: hazla pública en los ajustes del grupo o usa una clave de Open Cloud con `group:read` |
| Cambiar rangos desde el dashboard | Una clave de Open Cloud con `group:write`, en Ajustes > Integraciones. Solo puede dar los rangos que pueda dar quien la creó |
| Minutos en el juego | El script de Ajustes > Tu juego, que ya trae tu dirección y tu grupo. El dashboard tiene que estar en internet con https. Quien no hace nada en 5 minutos deja de contar (se puede cambiar) |

Los rangos se actualizan desde Roblox al entrar cada persona y cada 30 minutos.

## Dónde están los datos

Cada compañía trae su propia base de datos: **Supabase** o **MongoDB Atlas**, las dos con plan gratis. La persona propietaria pega la cadena de conexión en el asistente, o después en Ajustes > Base de datos, y hasta entonces no se puede cambiar nada. En la demo se puede saltar.

- El dashboard trabaja con un archivo local, para ir rápido, y envía cada cambio a la base de datos de la compañía un segundo después, más o menos. Si no responde, los cambios esperan y se envían cuando vuelva.
- La cadena de conexión se cifra (AES-256-GCM) con `data/secret.key` y nunca sale del servidor.
- En Supabase todo va en un esquema llamado `baseplate`, que su API pública no muestra. En MongoDB, en colecciones que empiezan por `baseplate_`.
- ¿Has perdido el servidor? Instálalo otra vez y elige "Ya tengo una compañía guardada en una base de datos".
- Lo que cambies a mano en la base de datos no se lee de vuelta. No conectes la misma compañía a dos servidores a la vez.
- Otros servidores de Postgres o MongoDB necesitan `DATABASE_HOSTS=any`.

## Copias de seguridad

La copia local de todo está en la carpeta `data` (el volumen `baseplate` en Docker): la base de datos, `secret.key` y las imágenes. Para la aplicación y copia la carpeta entera.

La guía para añadir bloques, secciones e idiomas está en el [README en inglés](README.md#make-it-yours).

## Licencia

MIT. Sin relación con Roblox.
