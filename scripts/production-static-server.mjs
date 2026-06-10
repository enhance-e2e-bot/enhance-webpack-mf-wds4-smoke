import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  backendPort,
  browserPort,
  productionRemotePort,
  productionRemoteUrl,
  remotePort,
} from "./wds4-utils.mjs";
import { assertChromeAllowedPorts } from "../../enhance-webpack-module-federation-smoke/scripts/chrome-blocked-ports.mjs";

const mode = process.argv[2] ?? "host";
if (!["host", "remote"].includes(mode)) {
  throw new Error("production-static-server mode must be host or remote");
}

assertChromeAllowedPorts({
  ports: [
    { name: "BROWSER_PORT", port: browserPort },
    { name: "PRODUCTION_REMOTE_PORT", port: productionRemotePort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.resolve(projectRoot, mode === "host" ? "host/dist-production" : "remote/dist-production");
const port = mode === "host" ? browserPort : productionRemotePort;

if (!existsSync(root)) {
  throw new Error("Missing WDS4 production build output: " + root);
}

function contentType(filePath) {
  const extension = path.extname(filePath);
  if (extension === ".html") return "text/html; charset=utf-8";
  if (extension === ".js") return "text/javascript; charset=utf-8";
  if (extension === ".json") return "application/json";
  if (extension === ".css") return "text/css; charset=utf-8";
  return "application/octet-stream";
}

function hostCsp() {
  const remoteOrigins = [
    "http://127.0.0.1:" + productionRemotePort,
    "http://localhost:" + productionRemotePort,
    "http://127.0.0.1:" + remotePort,
    "http://localhost:" + remotePort,
  ];
  const backendOrigins = ["http://localhost:" + backendPort, "http://127.0.0.1:" + backendPort];
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' " + remoteOrigins.join(" "),
    "style-src 'self' 'unsafe-inline'",
    "connect-src 'self' " + remoteOrigins.join(" ") + " " + backendOrigins.join(" "),
    "frame-src " + backendOrigins.join(" "),
    "object-src 'none'",
    "base-uri 'self'",
  ].join("; ");
}

function headersFor(filePath) {
  return {
    "Cache-Control": "no-store",
    "Content-Type": contentType(filePath),
    ...(mode === "host" ? { "Content-Security-Policy": hostCsp() } : {}),
    ...(mode === "remote"
      ? {
          "Access-Control-Allow-Headers": "content-type",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Origin": "*",
        }
      : {}),
  };
}

Bun.serve({
  port,
  fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: headersFor("index.html"), status: 204 });
    }
    const url = new URL(request.url);
    const normalized = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.(\/|\\|$))+/, "");
    const relative = normalized.replace(/^\/+/, "") || "index.html";
    const candidate = path.resolve(root, relative);
    const rootPrefix = root + path.sep;
    const safeCandidate = candidate === root || candidate.startsWith(rootPrefix);
    if (!safeCandidate) return new Response("Forbidden", { status: 403 });

    const filePath =
      existsSync(candidate) && statSync(candidate).isFile()
        ? candidate
        : mode === "host"
          ? path.resolve(root, "index.html")
          : "";
    if (!filePath || !existsSync(filePath)) {
      return new Response("Not found", { headers: headersFor("index.html"), status: 404 });
    }
    return new Response(readFileSync(filePath), { headers: headersFor(filePath) });
  },
});

console.log(JSON.stringify({ mode, port, productionRemoteUrl, root }));
await new Promise(() => {});
