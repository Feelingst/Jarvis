# Jarvis

App base de chat con Claude, lista para desplegar en Vercel.

## Pasos para publicar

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
