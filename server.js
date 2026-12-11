
import express from "express";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const app = express();
app.use(express.json());

const TOKEN = process.env.ZERO_TOKEN;

if (!TOKEN) {
  throw new Error("Configure ZERO_TOKEN nas variáveis de ambiente.");
}

const queue = [];
const results = new Map();

function authorized(req, res, next) {
  if (req.headers.authorization !== `Bearer ${TOKEN}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
}

// Roblox busca comandos nesta rota
app.get("/bridge/next", authorized, (req, res) => {
  const command = queue.shift();
  res.json(command || null);
});

// Roblox devolve o resultado nesta rota
app.post("/bridge/result", authorized, (req, res) => {
  const { id, result, error } = req.body || {};

  if (!id || (!results.has(id) && !queue.some(c => c.id === id))) {
    return res.status(404).json({ error: "Unknown command" });
  }

  results.set(id, { result, error });
  res.json({ ok: true });
});

app.get("/", (req, res) => {
  res.send("ZERO MCP Server online");
});

app.post("/mcp", async (req, res) => {
  if (req.headers.authorization !== `Bearer ${TOKEN}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const server = new McpServer({
    name: "ZERO MCP",
    version: "1.0.0"
  });

  server.tool("roblox_ping", "Testa a conexão com a ponte Roblox", {}, async () => ({
    content: [{ type: "text", text: "ZERO MCP online. A ponte Roblox precisa estar conectada." }]
  }));

  server.tool(
    "roblox_create_part",
    "Envia um comando para criar uma peça no Roblox",
    {
      name: z.string().default("ZERO Part"),
      x: z.number().default(0),
      y: z.number().default(5),
      z: z.number().default(0)
    },
    async ({ name, x, y, z }) => {
      const id = randomUUID();
      queue.push({
        id,
        action: "CREATE_PART",
        name,
        position: { x, y, z }
      });

      return {
        content: [{
          type: "text",
          text: `Comando ${id} enviado à fila. Aguarde a ponte Roblox executar.`
        }]
      };
    }
  );

  server.tool(
    "roblox_list_workspace",
    "Solicita uma lista dos objetos do Workspace",
    {},
    async () => {
      const id = randomUUID();
      queue.push({ id, action: "LIST_WORKSPACE" });

      return {
        content: [{
          type: "text",
          text: `Solicitação ${id} enviada à fila Roblox.`
        }]
      };
    }
  );

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.status(500).end("MCP error");
  } finally {
    await transport.close();
    await server.close();
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`ZERO MCP running on port ${PORT}`);
});
    
