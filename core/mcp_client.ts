import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import * as path from "@std/path";

interface ServerConfig {
  name: string;
  command: string;
  args: string[];
  dir: string;
}

const clients = new Map<string, Client>();
const transports = new Map<string, StdioClientTransport>();

export async function initMcpClient(): Promise<void> {
  const uvPath = Deno.env.get("HOME") + "/.local/bin/uv";
  
  const servers: ServerConfig[] = [
    {
      name: "infra-mcp",
      command: uvPath,
      args: ["run", "main.py"],
      dir: path.resolve(Deno.cwd(), "mcp-servers/infra-mcp")
    },
    {
      name: "ml-mcp",
      command: uvPath,
      args: ["run", "main.py"],
      dir: path.resolve(Deno.cwd(), "mcp-servers/ml-mcp")
    },
    {
      name: "rag-mcp",
      command: uvPath,
      args: ["run", "main.py"],
      dir: path.resolve(Deno.cwd(), "mcp-servers/rag-mcp")
    }
  ];

  for (const server of servers) {
    if (clients.has(server.name)) continue;

    const transport = new StdioClientTransport({
      command: server.command, 
      args: ["--directory", server.dir, ...server.args],
      env: Deno.env.toObject(),
    });

    const client = new Client({
      name: `serverus-${server.name}-client`,
      version: "1.0.0",
    }, {
      capabilities: {
        tools: {}
      }
    });

    try {
      await client.connect(transport);
      clients.set(server.name, client);
      transports.set(server.name, transport);
      console.log(`✅ MCP Client connected to ${server.name} server.`);
    } catch (error) {
      console.error(`❌ Failed to connect to MCP server ${server.name}:`, error);
    }
  }
}

export async function getMcpTools() {
  const allTools: any[] = [];
  for (const [name, client] of clients.entries()) {
    try {
      const response = await client.listTools();
      response.tools.forEach((t: any) => {
        t._serverName = name;
        allTools.push(t);
      });
    } catch (error) {
      console.error(`❌ Failed to list MCP tools for ${name}:`, error);
    }
  }
  return allTools;
}

export async function callMcpTool(name: string, args: any): Promise<string> {
  const allTools = await getMcpTools();
  const tool = allTools.find((t: any) => t.name === name);
  
  if (!tool) {
    throw new Error(`MCP Tool ${name} no encontrado en ningún servidor.`);
  }

  const client = clients.get(tool._serverName);
  if (!client) throw new Error(`MCP Client para ${tool._serverName} no está inicializado`);

  try {
    const response = await client.callTool({
      name,
      arguments: args
    });
    
    if (response.isError) {
      return `Error executing tool: ${response.content.map((c: any) => c.text).join('\n')}`;
    }
    
    return response.content.map((c: any) => c.text).join('\n');
  } catch (error: any) {
    return `Exception executing MCP tool ${name}: ${error.message}`;
  }
}

export async function closeMcpClient() {
  for (const transport of transports.values()) {
    await transport.close();
  }
  transports.clear();
  clients.clear();
}
