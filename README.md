# Jarvis

Asistente personal: chat con Claude, dictado por voz y respuestas habladas.
La voz se genera **en local con [VoiceStudio](https://github.com/debpalash/VoiceStudio)**
(ElevenLabs queda como alternativa opcional).

## Uso en el PC (voz local)

1. Sube esta carpeta a un repositorio nuevo en GitHub (ver guía en el chat).
2. En Vercel, "Add New Project" → importa ese repositorio.
3. En "Environment Variables" añade:
   - `ANTHROPIC_API_KEY` = tu clave de https://console.anthropic.com
   - `ACCESS_CODE` = el código para entrar en Jarvis (elige uno largo; sin él, nadie puede entrar)
   - `ELEVENLABS_API_KEY` = tu clave de https://elevenlabs.io (opcional, para la voz)
   - `ELEVENLABS_VOICE_ID` = el id de la voz elegida en ElevenLabs (opcional, para la voz)
4. Despliega. Vercel te dará una URL como `https://jarvis-tuusuario.vercel.app`.
5. Abre esa URL en Safari (iPhone) → botón compartir → "Añadir a pantalla de inicio".
6. En PC, abre la misma URL en cualquier navegador.

## Memoria (Supabase, opcional)

Jarvis puede recordar el historial de conversaciones y un perfil de preferencias que se inyecta en el prompt del sistema.

1. Crea un proyecto en https://supabase.com.
2. En "SQL Editor", ejecuta `supabase/migrations/20261218000000_memoria_jarvis.sql`.
3. En Vercel añade `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API). Esta clave solo se usa en el servidor, nunca en el navegador.
4. Jarvis guarda solo las preferencias duraderas que le cuentes (herramienta `remember_preference`). Puedes verlas en `/api/preferences`.

Sin estas variables, Jarvis funciona como antes, sin memoria.

⚠️ La app aún no tiene autenticación: cualquiera con la URL puede leer el historial vía `/api/history`. Añadir un login antes de guardar datos personales.

## Herramientas (tool use)

Jarvis puede usar herramientas desde `app/api/chat/route.js`:

- **Búsqueda web** (`web_search`): la ejecuta Anthropic, no necesita otra clave. Se factura aparte por búsqueda en tu cuenta de Anthropic, y puede que tengas que activarla en la consola (Settings → Privacy / web search).
- **Fecha y hora** (`get_current_datetime`): se ejecuta en el servidor con la zona horaria del navegador.

Para añadir una herramienta nueva: define su esquema en `TOOLS` y su función en `handlers`.

## Código de acceso

Toda la app (la interfaz y las rutas `/api/chat` y `/api/speak`) está protegida por `ACCESS_CODE`.
Al abrir Jarvis se pide el código una vez; la sesión dura 30 días en ese dispositivo (botón 🔒 para salir).
Si cambias `ACCESS_CODE` en Vercel y vuelves a desplegar, todas las sesiones abiertas se cierran.

## Límites de uso

Para evitar gastos inesperados hay límites básicos por IP (ajustables con variables opcionales):

| Variable | Por defecto | Qué limita |
|---|---|---|
| `CHAT_REQUESTS_PER_MINUTE` | 20 | Mensajes a Claude por minuto |
| `SPEAK_REQUESTS_PER_MINUTE` | 20 | Respuestas habladas por minuto |
| `LOGIN_ATTEMPTS_PER_15MIN` | 10 | Intentos de código cada 15 minutos |

También se recortan los mensajes largos (4000 caracteres), el historial enviado (40 mensajes) y el texto hablado (1500 caracteres).
Los contadores viven en memoria: en Vercel son aproximados (cada instancia cuenta por separado).
Conviene además fijar un límite de gasto mensual en la consola de Anthropic y en ElevenLabs.

## Modelo de Claude

Por defecto se usa `claude-sonnet-5`. Para cambiarlo sin tocar código, define `ANTHROPIC_MODEL`
(por ejemplo `claude-sonnet-5-5`, la versión más reciente de Sonnet, al mismo precio).

## Desarrollo local

Copia `.env.example` a `.env.local`, rellena los valores y ejecuta `npm install` y `npm run dev`.

1. Instala y abre VoiceStudio. Debe responder en `http://localhost:3900`
   (la API compatible OpenAI está en `/v1/audio/speech`).
2. Copia `.env.example` a `.env.local` y pon tu `ANTHROPIC_API_KEY`.
3. Ejecuta:
   ```
   npm install
   npm run dev
   ```
4. Abre http://localhost:3000

Variables de voz (`.env.local`):

| Variable | Por defecto | Descripción |
|---|---|---|
| `TTS_PROVIDER` | `voicestudio` | `voicestudio` o `elevenlabs` |
| `VOICESTUDIO_URL` | `http://localhost:3900` | Dirección del servidor local |
| `VOICESTUDIO_VOICE` | `default` | Voz de VoiceStudio |
| `VOICESTUDIO_TIMEOUT_MS` | `120000` | Tiempo máximo por frase |
| `ELEVENLABS_API_KEY` / `ELEVENLABS_VOICE_ID` | — | Si existen, se usan si VoiceStudio falla |

La respuesta se trocea en frases: mientras suena una, ya se genera la siguiente.

## Nota sobre Vercel

La voz local **no es accesible desde Vercel** (`localhost` sería el servidor de Vercel).
Para usar VoiceStudio, ejecuta la app en el propio PC (o expón el puerto 3900 con un túnel).
