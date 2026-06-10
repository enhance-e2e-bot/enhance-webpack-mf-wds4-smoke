import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  assertRuntimeInvariants,
  assertWds4StoreNoSecrets,
  backendPort,
  backendUrl,
  browserPort,
  connectPreview,
  copyModule,
  currentHostCopy,
  currentRemoteCopy,
  hostHmrPath,
  hostPort,
  hostSourceMapSecret,
  hostUrl,
  nextHostCopy,
  nextRemoteCopy,
  productionRemotePort,
  productionRemoteUrl,
  readRuntime,
  remoteHmrPath,
  remotePort,
  remoteSourceMapSecret,
  remoteUrl,
  summarizeNetworkEvents,
  waitForWds4Runtime,
} from "./wds4-utils.mjs";
import { assertChromeAllowedPorts } from "../../enhance-webpack-module-federation-smoke/scripts/chrome-blocked-ports.mjs";
import {
  clearComposer,
  clearOverlaySessionStores,
  ensureInspectorOn,
  minimizeOverlayChat,
  selectAndAssertFresh,
  startFreshOverlaySession,
  storeSummary,
} from "../../enhance-webpack-module-federation-smoke/scripts/cdp-utils.mjs";

const previewCdpPort = Number(process.argv[2] ?? process.env.CDP_PORT ?? "55555");
const hostCopyPath = new URL("../host/src/copy.js", import.meta.url);
const remoteCopyPath = new URL("../remote/src/copy.js", import.meta.url);
const originalHostCopy = readFileSync(hostCopyPath, "utf8");
const originalRemoteCopy = readFileSync(remoteCopyPath, "utf8");

assertChromeAllowedPorts({
  ports: [
    { name: "BROWSER_PORT", port: browserPort },
    { name: "HOST_PORT", port: hostPort },
    { name: "PRODUCTION_REMOTE_PORT", port: productionRemotePort },
    { name: "REMOTE_PORT", port: remotePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

let page = null;

try {
  const rawBefore = await readRawProduction();
  assertRawProduction(rawBefore, "before");

  page = await connectPreview(previewCdpPort);
  await page.send("Network.setCacheDisabled", { cacheDisabled: true });
  const currentUrl = await page.evaluate("location.href").catch(() => hostUrl + "/");
  const smokeUrl = new URL(currentUrl.startsWith(hostUrl) ? currentUrl : hostUrl + "/");
  smokeUrl.searchParams.set("wds4-production-hijack", String(Date.now()));
  await page.send("Page.navigate", { url: smokeUrl.toString() });
  await page.waitFor('document.readyState === "complete"', 20000);
  await waitForWds4Runtime(page);

  await clearOverlaySessionStores(page);
  const session = await startFreshOverlaySession(page, { name: "wds4-production-hijack" });
  await waitForWds4Runtime(page);
  await minimizeOverlayChat(page);
  await clearComposer(page);

  const marker = "wds4-prod-marker-" + Date.now();
  await page.evaluate(`window.__wds4SmokeMarker = ${JSON.stringify(marker)}`);
  const initialRuntime = await readRuntime(page);
  assertRuntimeInvariants(initialRuntime, "initial");
  if (!initialRuntime.url.startsWith(hostUrl)) {
    throw new Error("WDS4 production-hijack did not stay on the production-looking URL: " + JSON.stringify(initialRuntime, null, 2));
  }

  writeFileSync(
    hostCopyPath,
    copyModule({
      copy: nextHostCopy,
      exportName: "hostCopy",
      secretName: "hostSourceMapSecret",
      secretValue: hostSourceMapSecret,
    })
  );
  await waitForWds4Runtime(page, { hostCopy: nextHostCopy, remoteCopy: currentRemoteCopy });
  const hostEditedRuntime = await readRuntime(page);
  assertRuntimeInvariants(hostEditedRuntime, "host-edit");
  assertNoReload({ before: initialRuntime, after: hostEditedRuntime, label: "host edit" });

  await ensureInspectorOn(page);
  const hostSelection = await selectAndAssertFresh(page, {
    expectedText: nextHostCopy.heading,
    selector: "#wds4-host-heading",
  });
  assertWds4StoreNoSecrets(hostSelection.store, "host heading");

  writeFileSync(hostCopyPath, originalHostCopy);
  await waitForWds4Runtime(page, { hostCopy: currentHostCopy, remoteCopy: currentRemoteCopy });
  const hostRestoredRuntime = await readRuntime(page);
  assertRuntimeInvariants(hostRestoredRuntime, "host-restore");
  assertNoReload({ before: hostEditedRuntime, after: hostRestoredRuntime, label: "host restore" });

  writeFileSync(
    remoteCopyPath,
    copyModule({
      copy: nextRemoteCopy,
      exportName: "remoteCopy",
      secretName: "remoteSourceMapSecret",
      secretValue: remoteSourceMapSecret,
    })
  );
  await waitForWds4Runtime(page, { hostCopy: currentHostCopy, remoteCopy: nextRemoteCopy });
  const remoteEditedRuntime = await readRuntime(page);
  assertRuntimeInvariants(remoteEditedRuntime, "remote-edit");
  assertNoReload({ before: hostRestoredRuntime, after: remoteEditedRuntime, label: "remote edit" });

  const remoteSelection = await selectAndAssertFresh(page, {
    expectedText: nextRemoteCopy.heading,
    selector: "#wds4-remote-heading",
  });
  assertWds4StoreNoSecrets(remoteSelection.store, "remote heading");
  const backendSelection = await selectAndAssertFresh(page, {
    expectedText: "real backend wds4 remote profile",
    selector: "#wds4-remote-backend",
  });
  assertWds4StoreNoSecrets(backendSelection.store, "remote backend");

  writeFileSync(remoteCopyPath, originalRemoteCopy);
  await waitForWds4Runtime(page, { hostCopy: currentHostCopy, remoteCopy: currentRemoteCopy });
  const remoteRestoredRuntime = await readRuntime(page);
  assertRuntimeInvariants(remoteRestoredRuntime, "remote-restore");
  assertNoReload({ before: remoteEditedRuntime, after: remoteRestoredRuntime, label: "remote restore" });

  const rawAfter = await readRawProduction();
  assertRawProduction(rawAfter, "after");
  assertRawHashesStable({ after: rawAfter, before: rawBefore });

  const store = await storeSummary(page);
  assertWds4StoreNoSecrets(store, "final store");
  const network = summarizeNetworkEvents(page);
  assertNetwork(network);

  console.log(
    JSON.stringify(
      {
        hostEditedRuntime,
        hostRestoredRuntime,
        initialRuntime,
        network,
        rawAfter,
        rawBefore,
        remoteEditedRuntime,
        remoteRestoredRuntime,
        selectedPillCount: store.contextPills.length,
        session,
      },
      null,
      2
    )
  );
} finally {
  writeFileSync(hostCopyPath, originalHostCopy);
  writeFileSync(remoteCopyPath, originalRemoteCopy);
  page?.close();
}

async function readRawProduction() {
  const html = await fetchText(hostUrl + "/");
  const scriptUrls = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((match) => new URL(match[1], hostUrl).toString());
  const scripts = [];
  for (const url of scriptUrls) {
    scripts.push({ body: await fetchText(url), url });
  }
  const remoteEntry = await fetchText(productionRemoteUrl + "/remoteEntry.js");
  const allText = [html, ...scripts.map((script) => script.body), remoteEntry].join("\n");
  return {
    allHash: sha256(allText),
    allText,
    htmlHash: sha256(html),
    remoteEntryHash: sha256(remoteEntry),
    scriptHashes: scripts.map((script) => ({ hash: sha256(script.body), url: script.url })),
    scriptUrls,
  };
}

async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("WDS4 raw production fetch failed " + response.status + " for " + url);
  return await response.text();
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function assertRawProduction(raw, label) {
  for (const text of [nextHostCopy.heading, nextHostCopy.action, nextRemoteCopy.heading, nextRemoteCopy.action]) {
    if (raw.allText.includes(text)) {
      throw new Error("WDS4 raw production " + label + " unexpectedly contained edited text " + JSON.stringify(text));
    }
  }
  if (raw.scriptUrls.length === 0) {
    throw new Error("WDS4 raw production " + label + " did not expose host scripts: " + JSON.stringify(raw, null, 2));
  }
}

function assertRawHashesStable({ after, before }) {
  if (before.allHash !== after.allHash) {
    throw new Error("WDS4 raw production changed during production-hijack smoke: " + JSON.stringify({ after, before }, null, 2));
  }
}

function assertNoReload({ before, after, label }) {
  if (after.marker !== before.marker || after.timeOrigin !== before.timeOrigin) {
    throw new Error(
      "WDS4 production-hijack " +
        label +
        " caused a document reload: " +
        JSON.stringify({ after: { marker: after.marker, timeOrigin: after.timeOrigin }, before }, null, 2)
    );
  }
}

function assertNetwork(network) {
  const hostBridge = network.desktopHmrWebSockets.find((url) => url.includes(hostHmrPath));
  if (!hostBridge) {
    throw new Error("WDS4 production-hijack host HMR did not use the Enhance bridge: " + JSON.stringify(network, null, 2));
  }

  const remoteSocket = network.websocketUrls.find((url) => url.startsWith(remoteUrl.replace("http://", "ws://")) && url.includes(remoteHmrPath));
  if (!remoteSocket) {
    throw new Error("WDS4 production-hijack remote HMR did not stay direct on the remote port: " + JSON.stringify(network, null, 2));
  }

  const remoteBridge = network.desktopHmrWebSockets.find((url) => url.includes(remoteHmrPath));
  if (remoteBridge) {
    throw new Error("WDS4 production-hijack remote HMR was incorrectly bridged through the host: " + JSON.stringify(network, null, 2));
  }

  const backendSocket = network.websocketUrls.find((url) => url.startsWith(backendUrl.replace("http://", "ws://") + "/socket"));
  if (!backendSocket) {
    throw new Error("WDS4 production-hijack backend WebSocket was not direct: " + JSON.stringify(network, null, 2));
  }

  if (network.hostHotUpdates.length === 0) {
    throw new Error("WDS4 production-hijack host edit did not load browser-origin hot updates: " + JSON.stringify(network, null, 2));
  }
  if (network.remoteHotUpdates.length === 0) {
    throw new Error("WDS4 production-hijack remote edit did not load remote hot updates: " + JSON.stringify(network, null, 2));
  }
  if (network.failures.length > 0) {
    throw new Error("WDS4 production-hijack network failures during smoke: " + JSON.stringify(network, null, 2));
  }
}
