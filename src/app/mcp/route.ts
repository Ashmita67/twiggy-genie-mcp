import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { extractBearerToken, verifyBearerToken } from "@/lib/auth";
import { createTwiggyMcpServer } from "@/lib/mcp-server";

export const dynamic = "force-dynamic";

function unauthorizedResponse(message: string): Response {
  return Response.json(
    {
      error: "UNAUTHORIZED",
      message,
    },
    {
      status: 401,
      headers: {
        "WWW-Authenticate": "Bearer",
      },
    }
  );
}

function methodNotAllowedResponse(): Response {
  return Response.json(
    {
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed. This MCP server runs in stateless mode.",
      },
      id: null,
    },
    {
      status: 405,
      headers: {
        Allow: "POST",
      },
    }
  );
}

async function authenticateRequest(request: Request) {
  const rawToken = extractBearerToken(request.headers.get("authorization"));
  if (!rawToken) {
    return null;
  }
  return verifyBearerToken(rawToken);
}

export async function POST(request: Request): Promise<Response> {
  const auth = await authenticateRequest(request);
  if (!auth) {
    return unauthorizedResponse("Missing, invalid, or expired Bearer token.");
  }

  const server = createTwiggyMcpServer(auth.user);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } catch (err) {
    console.error("[mcp:route] transport error", err);
    return Response.json(
      {
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal server error",
        },
        id: null,
      },
      { status: 500 }
    );
  } finally {
    await transport.close();
    await server.close();
  }
}

export async function GET(request: Request): Promise<Response> {
  const auth = await authenticateRequest(request);
  if (!auth) {
    return unauthorizedResponse("Missing, invalid, or expired Bearer token.");
  }
  return methodNotAllowedResponse();
}

export async function DELETE(request: Request): Promise<Response> {
  const auth = await authenticateRequest(request);
  if (!auth) {
    return unauthorizedResponse("Missing, invalid, or expired Bearer token.");
  }
  return methodNotAllowedResponse();
}
