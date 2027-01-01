![Baseplate, el dashboard de staff que diseña tu grupo](docs/images/banner.webp)

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-0D69AC?style=flat-square" alt="Licencia MIT"></a>
  <a href="https://github.com/4starringdead/baseplate/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/4starringdead/baseplate/ci.yml?branch=main&label=tests&style=flat-square" alt="Tests"></a>
  <img src="https://img.shields.io/badge/Node-22.18%2B-287F47?logo=nodedotjs&logoColor=white&style=flat-square" alt="Node 22.18 o posterior">
  <img src="https://img.shields.io/badge/Docker-ready-0D69AC?logo=docker&logoColor=white&style=flat-square" alt="Listo para Docker">
</p>

<p align="center">
  <a href="#pruébalo-en-un-minuto">Pruébalo</a> &nbsp;&nbsp; <a href="#instalarlo-de-verdad">Instalarlo</a> &nbsp;&nbsp; <a href="#conectar-roblox">Conectar Roblox</a> &nbsp;&nbsp; <a href="#dónde-están-los-datos">Los datos</a> &nbsp;&nbsp; <a href="README.md">English</a>
</p>

Baseplate lleva el día a día del equipo de staff de un grupo de Roblox: tiempo en el juego, cuotas, sesiones, ausencias, ascensos, formación y documentos. Está en tu propio servidor, es gratis, y tú decides cómo es cada página y qué tiene.

## Pruébalo en un minuto

Necesitas [Node](https://nodejs.org) 22.18 o posterior.

```bash
git clone https://github.com/4starringdead/baseplate.git
cd baseplate
npm install
npm run demo
```

Abre la dirección que te muestra, normalmente http://localhost:3000. Entras como propietario de Cozeu, una compañía hecha para probar, así que tócalo todo. Está en inglés; el idioma se cambia en Settings > General.

> [!WARNING]
> En la demo, quien la abre es el propietario. No la pongas en internet.

<details>
<summary>No arranca, o quieres empezar de cero</summary>
<br>

- **La carpeta ya existe.** La descargaste antes. Entra en ella y ejecuta `git pull`, y luego `npm install` y `npm run demo`.
- **Ves una versión antigua.** Hay otra copia abierta. Cada una tiene su dirección, así que mira la que te muestra este terminal.
- **Empezar de cero.** Párala y borra la carpeta `data`.

En un Mac también puedes hacer doble clic en `scripts/Open demo.command`.

</details>

## Cada sección es un lienzo

Arrastra, redimensiona y superpón más de 50 bloques, escribe tus textos y añade imágenes. Hay capas, alineación, una vista aparte para el móvil y versiones anteriores de cada página.

<img src="docs/images/editor.webp" alt="El editor del lienzo, con la portada de una compañía abierta">

## Puede parecerse a tu compañía

Empieza con uno de los ocho aspectos, o cambia cada color, fuente, esquina y menú. La misma página, de cuatro maneras:

<img src="docs/images/looks.webp" alt="La misma página de inicio con cuatro aspectos">

## Qué tiene

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/images/time.webp" alt="Tiempo en el juego">

**Tiempo en el juego**<br>
Cuándo entró cada persona, cuándo salió y cuánto cuenta para su cuota. El rato sin hacer nada no cuenta.

</td>
<td width="50%" valign="top">

<img src="docs/images/sessions.webp" alt="Sesiones">

**Sesiones**<br>
Una vez o cada semana, con plazas y lista de espera. Marca quién vino mirando quién estaba jugando.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/promotions.webp" alt="Ascensos y sanciones">

**Ascensos y sanciones**<br>
Lo que pide cada rango, quién está listo, propuestas que aprueba otra persona, y avisos con puntos y límites.

</td>
<td width="50%" valign="top">

<img src="docs/images/tasks.webp" alt="Tareas">

**Tareas**<br>
En un tablero o en una lista, para personas o para un departamento entero, con fechas, pasos y recordatorios.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/automations.webp" alt="Automatizaciones">

**Automatizaciones**<br>
«Si falla dos cuotas, ponle un aviso.» Escribes la regla una vez y funciona sola.

</td>
<td width="50%" valign="top">

<img src="docs/images/report.webp" alt="Informe semanal">

**Informe semanal**<br>
Cada lunes: horas, cuotas, sesiones, cambios de rango y quién ha destacado. Imprímelo o guárdalo en PDF.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<img src="docs/images/training.webp" alt="Formación">

**Formación**<br>
Cursos con lecciones, exámenes que se corrigen solos y una parte práctica que alguien aprueba.

</td>
<td width="50%" valign="top">

<img src="docs/images/person.webp" alt="Una página para cada persona">

**Una página para cada persona**<br>
Sus datos, su hora local, su cadena de mando, su actividad, su historial y sus ausencias.

</td>
</tr>
</table>

También tiene un resumen de lo que tienes pendiente, casos privados o anónimos, documentos con firmas e historial, formularios con página pública, departamentos, permisos por persona, listas propias, buscador y cambios al momento, en español o en inglés.

## También en el móvil

Cada página tiene su propia versión para el móvil, y la puedes cambiar.

<img src="docs/images/phone.webp" alt="La portada, el tiempo en el juego y las tareas en un móvil">

## Instalarlo de verdad

Necesitas un servidor con [Docker](https://docs.docker.com/get-docker/). Descarga allí el proyecto y crea tu archivo de ajustes:

```bash
git clone https://github.com/4starringdead/baseplate.git
cd baseplate
cp .env.example .env
```

Abre `.env`, escribe la dirección de tu dashboard en `PUBLIC_URL` y arráncalo:

```bash
docker compose up -d
docker compose logs
```

El último comando muestra tu código de instalación. Abre la dirección, escribe el código y tu usuario de Roblox, y un asistente hace el resto. Quien entra primero es el propietario. Antes de invitar a nadie, pon delante un proxy con HTTPS y `TRUST_PROXY=1`.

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

## Más

Las demás guías están en inglés: [instalación](docs/self-hosting.md), [Roblox](docs/roblox.md), [añadir bloques, secciones e idiomas](docs/developing.md) y [el manual](docs/site/index.html).

Si algo falla o echas algo de menos, [abre una incidencia](https://github.com/4starringdead/baseplate/issues/new/choose). Puedes escribirla en español.

## Licencia

[MIT](LICENSE). Sin relación con Roblox.
