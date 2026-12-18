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

## Herramientas (tool use)

Jarvis puede usar herramientas desde `app/api/chat/route.js`:

- **Búsqueda web** (`web_search`): la ejecuta Anthropic, no necesita otra clave. Se factura aparte por búsqueda en tu cuenta de Anthropic, y puede que tengas que activarla en la consola (Settings → Privacy / web search).
- **Fecha y hora** (`get_current_datetime`): se ejecuta en el servidor con la zona horaria del navegador.

Para añadir una herramienta nueva: define su esquema en `TOOLS` y su función en `handlers`.
