# Serverus

Serverus (anteriormente Codie) es una Plataforma de Operaciones de Seguridad (SecOps) autónoma y orquestada, diseñada con arquitectura "Cerebro en TypeScript, Brazos en Python" utilizando el estándar **MCP (Model Context Protocol)**. 

Serverus proporciona capacidades completas de auditoría ofensiva y defensiva (Pentesting, CSPM, Análisis de Logs Ruidosos con Machine Learning, y Memoria Vectorial RAG) directamente desde la terminal o contenedor.

## Características Principales

1. **Cerebro en Deno (TypeScript):** Un enrutador inteligente y persistente (Deno KV) que decide qué herramientas usar usando el enfoque Human in the Loop (HITL) o de forma autónoma.
2. **Servidores MCP en Python:**
   - `infra-mcp`: Contenerización de ataques (Docker-out-of-Docker) y CSPM local (Checkov).
   - `ml-mcp`: Machine Learning (Scikit-Learn) para el análisis de logs ruidosos y detección de anomalías.
   - `rag-mcp`: Memoria cognitiva vectorial (ChromaDB) para ingestar y referenciar documentación técnica y exploits.
3. **Modo Watchdog:** Auditoría continua sin intervención, con reporte de diferencias y webhooks a Slack/Discord.
4. **Reportes Ejecutivos:** Compilación automática de estado de infraestructura en un Markdown unificado.

## Arquitectura de Despliegue (Docker Plug & Play)

Serverus soporta un despliegue inmediato mediante `docker-compose`. La imagen híbrida contiene tanto el runtime de Deno como entornos pre-configurados de Python (gestionados con `uv`).

### Requisitos
- Docker y Docker Compose
- (Opcional) Configuración de Kubernetes en `~/.kube/config`
- Clave de API de tu LLM favorito (OpenAI, Gemini, Anthropic, Ollama local).

### Instalación Rápida

1. Clona el repositorio:
   ```bash
   git clone <tu-repo> Serverus
   cd Serverus
   ```

2. Configura el entorno:
   Copia el archivo `.env.example` a `.env` y rellena tus claves de API y configuración.
   ```bash
   cp .env.example .env
   ```
   *(Nota: Serverus leerá las variables de `.env`, pero si lo corres en local, también buscará configuraciones interactivas pasadas en `~/.codie/config.json`).*

3. Construye la imagen (esto instalará Deno y sincronizará los paquetes de Python de los servidores MCP):
   ```bash
   docker-compose build
   ```

4. **Configura el comando rápido (Recomendado):**
   Para abrir la interfaz simplemente escribiendo `serverus` en tu terminal, añade este alias (ej. en tu `~/.zshrc` o `~/.bashrc`):
   ```bash
   alias serverus="docker-compose -f $(pwd)/docker-compose.yml run --rm serverus"
   ```

## Uso

### Modo Interactivo (CLI Standard)
Si creaste el alias en el paso 4, simplemente escribe:
```bash
serverus
```
*(Si no, lanza el contenedor manualmente con `docker-compose run --rm serverus`)*

Dentro de la consola, podrás charlar directamente con el agente para realizar auditorías.

### Modo Watchdog (Auditoría Continua)
Si deseas que Serverus audite pasivamente en segundo plano y te notifique si hay cambios en la postura de seguridad:
```bash
docker-compose run -d serverus deno run -A --unstable-kv main.ts --watchdog
```
*Se recomienda tener configurado `WEBHOOK_URL` en tu `.env` para recibir la notificación.*

## Volúmenes y Persistencia

El `docker-compose.yml` preconfigurado monta los siguientes volúmenes:
- `/var/run/docker.sock`: Para permitir que `infra-mcp` lance contenedores (Docker-out-of-Docker).
- `./knowledge_base`: Para la base de datos ChromaDB (memoria RAG).
- `./core_data`: Para la base de datos Deno KV (memoria Target State a corto plazo).
- `./outputs`: Para los reportes ejecutivos Markdown.

## Desarrollo Local
Serverus está construido usando librerías modernas. Si prefieres correrlo nativamente sin Docker, necesitas:
- Deno v2+
- Python 3.12+ y `uv`

Ejecuta la sincronización en los MCP:
```bash
cd mcp-servers/infra-mcp && uv sync
cd ../ml-mcp && uv sync
cd ../rag-mcp && uv sync
```
Y luego inicia la aplicación:
```bash
deno run -A --unstable-kv main.ts
```
