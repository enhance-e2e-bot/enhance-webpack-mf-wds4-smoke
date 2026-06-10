import { CdpClient, connectDashboard } from "../../enhance-webpack-module-federation-smoke/scripts/cdp-utils.mjs";

export { connectDashboard };

export const projectPath =
  "/Users/haziqnordin/Development/enhance-adversarial-smoke-fixtures/enhance-webpack-mf-wds4-smoke";

export const browserHost = process.env.BROWSER_HOST ?? "localhost";
export const hostDevHost = process.env.HOST_DEV_HOST ?? "localhost";
export const browserPort = Number(process.env.BROWSER_PORT ?? process.env.HOST_PORT ?? "7721");
export const hostPort = Number(process.env.HOST_PORT ?? "7721");
export const productionRemotePort = Number(process.env.PRODUCTION_REMOTE_PORT ?? "7732");
export const remotePort = Number(process.env.REMOTE_PORT ?? "7722");
export const backendPort = Number(process.env.BACKEND_PORT ?? "9401");
export const hostHmrPath = process.env.HOST_HMR_PATH ?? "/wds4-host-hmr";
export const remoteHmrPath = process.env.REMOTE_HMR_PATH ?? "/wds4-remote-hmr";

export const hostUrl = httpUrlForHost(browserHost, browserPort);
export const hostDevUrl = httpUrlForHost(hostDevHost, hostPort);
export const productionRemoteUrl = "http://127.0.0.1:" + productionRemotePort;
export const remoteUrl = "http://127.0.0.1:" + remotePort;
export const backendUrl = "http://localhost:" + backendPort;

export const hostSourceMapSecret = "source-map-only-wds4-host-secret-durable";
export const remoteSourceMapSecret = "source-map-only-wds4-remote-secret-durable";
export const backendHostSecret = "backend-secret-wds4-host-" + backendPort;
export const backendRemoteSecret = "backend-secret-wds4-remote-" + backendPort;

export const currentHostCopy = {
  action: "Steady WDS4 host action 2026-06-06",
  heading: "steady WDS4 host heading 2026-06-06",
};

export const nextHostCopy = {
  action: "Updated WDS4 host action 2026-06-06",
  heading: "updated WDS4 host heading 2026-06-06",
};

export const currentRemoteCopy = {
  action: "Steady WDS4 remote action 2026-06-06",
  heading: "steady WDS4 remote heading 2026-06-06",
};

export const nextRemoteCopy = {
  action: "Updated WDS4 remote action 2026-06-06",
  heading: "updated WDS4 remote heading 2026-06-06",
};

export function formatUrlHost(host) {
  if (host.includes(":") && !host.startsWith("[")) return "[" + host + "]";
  return host;
}

export function httpUrlForHost(host, port) {
  return "http://" + formatUrlHost(host) + ":" + port;
}

export async function connectPreview(port, { autoAttachWorkers = true } = {}) {
  const targets = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
  const target = targets.find((item) => item.type === "page" && item.url.startsWith(hostUrl));
  if (!target) throw new Error("WDS4 preview page target not found: " + JSON.stringify(targets));
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();
  await client.send("Runtime.enable");
  await client.send("Network.enable");
  await client.send("Page.enable").catch(() => {});
  if (autoAttachWorkers) {
    await client
      .send("Target.setAutoAttach", { autoAttach: true, flatten: true, waitForDebuggerOnStart: true })
      .catch(() => {});
  }
  await client.send("Input.setIgnoreInputEvents", { ignore: false }).catch(() => {});
  return client;
}

export async function waitForWds4Runtime(page, { hostCopy = currentHostCopy, remoteCopy = currentRemoteCopy } = {}) {
  await page.waitFor('document.querySelector("#wds4-host-heading")?.innerText === ' + JSON.stringify(hostCopy.heading), 20000);
  await page.waitFor('document.querySelector("#wds4-host-action")?.innerText === ' + JSON.stringify(hostCopy.action), 20000);
  await page.waitFor(
    'document.querySelector("#wds4-remote-heading")?.innerText === ' + JSON.stringify(remoteCopy.heading),
    20000
  );
  await page.waitFor(
    'document.querySelector("#wds4-remote-action")?.innerText === ' + JSON.stringify(remoteCopy.action),
    20000
  );
  await page.waitFor('document.querySelector("#wds4-host-backend")?.innerText === "real backend wds4 host profile"', 20000);
  await page.waitFor('document.querySelector("#wds4-remote-backend")?.innerText === "real backend wds4 remote profile"', 20000);
  await page.waitFor(
    'document.querySelector("#wds4-host-socket")?.innerText === "real backend wds4 websocket wds4-host"',
    20000
  );
  await page.waitFor('Boolean(document.querySelector("enhance-overlay"))', 20000);
}

export async function readRuntime(page) {
  return await page.evaluate(`(() => {
    const bodyText = document.body.innerText || "";
    return {
      bodyHasBackendHostSecret: bodyText.includes(${JSON.stringify(backendHostSecret)}),
      bodyHasBackendRemoteSecret: bodyText.includes(${JSON.stringify(backendRemoteSecret)}),
      bodyHasHostSourceMapSecret: bodyText.includes(${JSON.stringify(hostSourceMapSecret)}),
      bodyHasRemoteSourceMapSecret: bodyText.includes(${JSON.stringify(remoteSourceMapSecret)}),
      hasEnhanceStatusPage: bodyText.includes("Dev server is not running"),
      hostAction: document.querySelector("#wds4-host-action")?.innerText || "",
      hostBackend: document.querySelector("#wds4-host-backend")?.innerText || "",
      hostHeading: document.querySelector("#wds4-host-heading")?.innerText || "",
      hostSocket: document.querySelector("#wds4-host-socket")?.innerText || "",
      overlayPresent: Boolean(document.querySelector("enhance-overlay")),
      remoteAction: document.querySelector("#wds4-remote-action")?.innerText || "",
      remoteBackend: document.querySelector("#wds4-remote-backend")?.innerText || "",
      remoteHeading: document.querySelector("#wds4-remote-heading")?.innerText || "",
      timeOrigin: performance.timeOrigin,
      url: location.href,
      marker: window.__wds4SmokeMarker || null
    };
  })()`);
}

export function assertRuntimeInvariants(runtime, label) {
  if (!runtime.url.startsWith(hostUrl)) {
    throw new Error("WDS4 " + label + " preview escaped host URL: " + JSON.stringify(runtime, null, 2));
  }
  if (!runtime.overlayPresent || runtime.hasEnhanceStatusPage) {
    throw new Error("WDS4 " + label + " overlay/status invariant failed: " + JSON.stringify(runtime, null, 2));
  }
  if (
    runtime.bodyHasBackendHostSecret ||
    runtime.bodyHasBackendRemoteSecret ||
    runtime.bodyHasHostSourceMapSecret ||
    runtime.bodyHasRemoteSourceMapSecret
  ) {
    throw new Error("WDS4 " + label + " leaked backend/source-map secrets: " + JSON.stringify(runtime, null, 2));
  }
}

export function copyModule({ exportName, copy, secretName, secretValue }) {
  return [
    "export const " + exportName + " = " + JSON.stringify(copy, null, 2) + ";",
    "",
    "export const " + secretName + " = " + JSON.stringify(secretValue) + ";",
    "",
  ].join("\n");
}

export function summarizeNetworkEvents(page) {
  const requestUrls = new Map();
  const websocketUrls = [];
  const responses = [];
  const failures = [];
  for (const event of page.events) {
    if (event.method === "Network.requestWillBeSent") {
      requestUrls.set(event.params.requestId, event.params.request.url);
    }
    if (event.method === "Network.webSocketCreated") {
      websocketUrls.push(event.params.url);
    }
    if (event.method === "Network.responseReceived") {
      responses.push({
        status: event.params.response.status,
        type: event.params.type,
        url: event.params.response.url,
      });
    }
    if (event.method === "Network.loadingFailed") {
      failures.push({
        errorText: event.params.errorText,
        requestId: event.params.requestId,
        type: event.params.type,
        url: requestUrls.get(event.params.requestId) || "",
      });
    }
  }
  return {
    backendResponses: responses.filter((item) => item.url.startsWith(backendUrl)),
    desktopHmrWebSockets: websocketUrls.filter((url) => url.includes("desktop.enhancelabs.ai") && url.includes("/dev-server/")),
    failures: failures.filter((item) => {
      const url = item.url || "";
      if (url.endsWith("/favicon.ico") && item.errorText === "net::ERR_BLOCKED_BY_ORB") return false;
      return url.includes("hot-update") || url.startsWith(hostUrl) || url.startsWith(remoteUrl) || url.startsWith(backendUrl);
    }),
    hostHotUpdates: responses.filter((item) => item.url.includes("hot-update") && item.url.startsWith(hostUrl)),
    remoteHotUpdates: responses.filter((item) => item.url.includes("hot-update") && item.url.startsWith(remoteUrl)),
    websocketUrls,
  };
}

export function assertWds4StoreNoSecrets(store, label) {
  const leaked = [backendHostSecret, backendRemoteSecret, hostSourceMapSecret, remoteSourceMapSecret].filter((secret) =>
    store.allXml.includes(secret)
  );
  if (leaked.length > 0) {
    throw new Error("WDS4 " + label + " selected XML leaked secrets: " + JSON.stringify({ leaked, store }, null, 2));
  }
}
