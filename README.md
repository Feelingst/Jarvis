# Jarvis

App base de chat con Claude, lista para desplegar en Vercel.

## Pasos para publicar

1. Sube esta carpeta a un repositorio nuevo en GitHub (ver guía en el chat).
2. En Vercel, "Add New Project" → importa ese repositorio.
3. En "Environment Variables" añade:
   - `ANTHROPIC_API_KEY` = tu clave de https://console.anthropic.com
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
