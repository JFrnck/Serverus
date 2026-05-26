FROM debian:bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y \
    curl \
    unzip \
    python3 \
    python3-pip \
    python3-venv \
    docker.io \
    && rm -rf /var/lib/apt/lists/*

ENV DENO_INSTALL="/root/.deno"
RUN curl -fsSL https://deno.land/x/install/install.sh | sh
ENV PATH="$DENO_INSTALL/bin:$PATH"

RUN curl -LsSf https://astral.sh/uv/install.sh | sh
ENV PATH="/root/.local/bin:$PATH"

WORKDIR /app
COPY . /app

RUN cd mcp-servers/infra-mcp && uv sync
RUN cd mcp-servers/ml-mcp && uv sync
RUN cd mcp-servers/rag-mcp && uv sync

# Usamos ENTRYPOINT vacío para permitir flexibilidad (como bash interactivo)
# o corremos Serverus directamente
CMD ["deno", "run", "-A", "--unstable-kv", "main.ts"]
