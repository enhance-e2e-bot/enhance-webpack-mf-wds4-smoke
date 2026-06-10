const backendPort = Number(process.env.BACKEND_PORT ?? "9401");

const hostSecret = `backend-secret-wds4-host-${backendPort}`;
const remoteSecret = `backend-secret-wds4-remote-${backendPort}`;

function corsHeaders(request) {
  const origin = request.headers.get("Origin") ?? "*";
  return {
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Origin": origin,
    "Content-Type": "application/json",
    Vary: "Origin",
  };
}

function jsonForRequest(request, payload) {
  return new Response(JSON.stringify(payload), {
    headers: corsHeaders(request),
  });
}

Bun.serve({
  port: backendPort,
  fetch(request, server) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders(request), status: 204 });
    }
    if (url.pathname === "/socket") {
      if (server.upgrade(request, { data: { url: request.url } })) return undefined;
      return new Response("websocket upgrade failed", { status: 400 });
    }
    if (url.pathname === "/api/host-profile") {
      return jsonForRequest(request, {
        detail: hostSecret,
        label: "real backend wds4 host profile",
      });
    }
    if (url.pathname === "/api/remote-profile") {
      return jsonForRequest(request, {
        detail: remoteSecret,
        label: "real backend wds4 remote profile",
      });
    }
    return new Response("Not found", { status: 404 });
  },
  websocket: {
    open(ws) {
      const url = new URL(ws.data?.url ?? `http://localhost:${backendPort}/socket`);
      const scope = url.searchParams.get("scope") || "unknown";
      ws.send(`real backend wds4 websocket ${scope}`);
    },
  },
});

console.log(JSON.stringify({ backendPort }));
