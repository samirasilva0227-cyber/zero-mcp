
import express from "express";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

const app = express();
app.use(express.json({ limit: "1mb" }));

const TOKEN = process.env.ZERO_TOKEN;
if (!TOKEN) throw new Error("Configure ZERO_TOKEN no Render.");

const queue = [];
const pending = new Map();

function auth(req, res, next) {
  if (req.headers.authorization !== `Bearer ${TOKEN}`) {
    return res.status(401).json({ error: "Token inválido" });
  }
  next();
}

app.get("/", (_req, res) => {
  res.send("ZERO MCP ONLINE");
});

// Ponte Roblox: recebe comandos
app.get("/bridge/next", auth, (_req, res) => {
  res.json(queue.shift() || null);
});

// Ponte Roblox: devolve resultados
app.post("/bridge/result", auth, (req, res) => {
  const { id, result, error } = req.body || {};
  if (!id || !pending.has(id)) {
    return res.status(404).json({ error: "Comando não encontrado" });
  }

  pending.set(id, { result, error, done: true });
  res.json({ ok: true });
});

function sendCommand(action, data = {}) {
  const id = randomUUID();
  queue.push({ id, action, ...data });
  pending.set(id, { done: false });
  return id;
}

app.all("/mcp", auth, async (req, res) => {
  const server = new McpServer({
    name: "ZERO MCP",
    version: "1.0.0"
  });

  server.tool(
    "roblox_ping",
    "Verifica se o servidor ZERO MCP está online",
    {},
    async () => ({
      content: [{ type: "text", text: "ZERO MCP online!" }]
    })
  );

  server.tool(
    "roblox_create_part",
    "Cria uma peça no Roblox através da ponte",
    {
      name: z.string().default("ZERO Part"),
      x: z.number().default(0),
      y: z.number().default(5),
      z: z.number().default(0)
    },
    async ({ name, x, y, z }) => {
      const id = sendCommand("CREATE_PART", {
        name,
        position: { x, y, z }
      });

      return {
        content: [{
          type: "text",
          text: `Comando ${id} enviado à ponte Roblox.`
        }]
      };
    }
  );

  server.tool(
    "roblox_list_workspace",
    "Lista os objetos do Workspace",
    {},
    async () => {
      const id = sendCommand("LIST_WORKSPACE");
      return {
        content: [{
          type: "text",
          text: `Pedido ${id} enviado à ponte Roblox.`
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
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.status(500).end("Erro MCP");
  } finally {
    await transport.close();
    await server.close();
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => {
  console.log("ZERO MCP ativo na porta " + PORT);
});
