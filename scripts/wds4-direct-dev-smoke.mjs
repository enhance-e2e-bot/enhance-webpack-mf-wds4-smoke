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
    { name: "REMOTE_PORT", port: remotePort },
    { name: "BACKEND_PORT", port: backendPort },
  ],
});

let page = null;

try {
  page = await connectPreview(previewCdpPort);
  await page.send("Network.setCacheDisabled", { cacheDisabled: true });
  const currentUrl = await page.evaluate("location.href").catch(() => hostUrl + "/");
  const smokeUrl = new URL(currentUrl.startsWith(hostUrl) ? currentUrl : hostUrl + "/");
  smokeUrl.searchParams.set("wds4-direct-dev", String(Date.now()));
  await page.send("Page.navigate", { url: smokeUrl.toString() });
  await page.waitFor('document.readyState === "complete"', 20000);
  await waitForWds4Runtime(page);

  await clearOverlaySessionStores(page);
  const session = await startFreshOverlaySession(page, { name: "wds4-direct-dev" });
  await waitForWds4Runtime(page);
  await minimizeOverlayChat(page);
  await clearComposer(page);

  const marker = "wds4-marker-" + Date.now();
  await page.evaluate(`window.__wds4SmokeMarker = ${JSON.stringify(marker)}`);
  const initialRuntime = await readRuntime(page);
  assertRuntimeInvariants(initialRuntime, "initial");

  const hostUpdatedSource = copyModule({
    copy: nextHostCopy,
    exportName: "hostCopy",
    secretName: "hostSourceMapSecret",
    secretValue: hostSourceMapSecret,
  });
  writeFileSync(hostCopyPath, hostUpdatedSource);
  await waitForWds4Runtime(page, { hostCopy: nextHostCopy, remoteCopy: currentRemoteCopy });
  const hostEditedRuntime = await readRuntime(page);
  assertRuntimeInvariants(hostEditedRuntime, "host-edit");
  assertNoReload({ before: initialRuntime, after: hostEditedRuntime, label: "host edit" });

  await ensureInspectorOn(page);
  const hostHeadingSelection = await selectAndAssertFresh(page, {
    expectedText: nextHostCopy.heading,
    selector: "#wds4-host-heading",
  });
  assertWds4StoreNoSecrets(hostHeadingSelection.store, "host heading");
  const hostActionSelection = await selectAndAssertFresh(page, {
    expectedText: nextHostCopy.action,
    selector: "#wds4-host-action",
  });
  assertWds4StoreNoSecrets(hostActionSelection.store, "host action");

  writeFileSync(hostCopyPath, originalHostCopy);
  await waitForWds4Runtime(page, { hostCopy: currentHostCopy, remoteCopy: currentRemoteCopy });
  const hostRestoredRuntime = await readRuntime(page);
  assertRuntimeInvariants(hostRestoredRuntime, "host-restore");
  assertNoReload({ before: hostEditedRuntime, after: hostRestoredRuntime, label: "host restore" });

  const remoteUpdatedSource = copyModule({
    copy: nextRemoteCopy,
    exportName: "remoteCopy",
    secretName: "remoteSourceMapSecret",
    secretValue: remoteSourceMapSecret,
  });
  writeFileSync(remoteCopyPath, remoteUpdatedSource);
  await waitForWds4Runtime(page, { hostCopy: currentHostCopy, remoteCopy: nextRemoteCopy });
  const remoteEditedRuntime = await readRuntime(page);
  assertRuntimeInvariants(remoteEditedRuntime, "remote-edit");
  assertNoReload({ before: hostRestoredRuntime, after: remoteEditedRuntime, label: "remote edit" });

  const remoteHeadingSelection = await selectAndAssertFresh(page, {
    expectedText: nextRemoteCopy.heading,
    selector: "#wds4-remote-heading",
  });
  assertWds4StoreNoSecrets(remoteHeadingSelection.store, "remote heading");
  const remoteActionSelection = await selectAndAssertFresh(page, {
    expectedText: nextRemoteCopy.action,
    selector: "#wds4-remote-action",
  });
  assertWds4StoreNoSecrets(remoteActionSelection.store, "remote action");
  const remoteBackendSelection = await selectAndAssertFresh(page, {
    expectedText: "real backend wds4 remote profile",
    selector: "#wds4-remote-backend",
  });
  assertWds4StoreNoSecrets(remoteBackendSelection.store, "remote backend");

  writeFileSync(remoteCopyPath, originalRemoteCopy);
  await waitForWds4Runtime(page, { hostCopy: currentHostCopy, remoteCopy: currentRemoteCopy });
  const remoteRestoredRuntime = await readRuntime(page);
  assertRuntimeInvariants(remoteRestoredRuntime, "remote-restore");
  assertNoReload({ before: remoteEditedRuntime, after: remoteRestoredRuntime, label: "remote restore" });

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

function assertNoReload({ before, after, label }) {
  if (after.marker !== before.marker || after.timeOrigin !== before.timeOrigin) {
    throw new Error(
      "WDS4 " +
        label +
        " caused a document reload: " +
        JSON.stringify({ after: { marker: after.marker, timeOrigin: after.timeOrigin }, before }, null, 2)
    );
  }
}

function assertNetwork(network) {
  const hostBridge = network.desktopHmrWebSockets.find((url) => url.includes(hostHmrPath));
  if (!hostBridge) {
    throw new Error("WDS4 host HMR did not use the Enhance bridge: " + JSON.stringify(network, null, 2));
  }

  const remoteSocket = network.websocketUrls.find((url) => url.startsWith(remoteUrl.replace("http://", "ws://")) && url.includes(remoteHmrPath));
  if (!remoteSocket) {
    throw new Error("WDS4 remote HMR did not stay direct on the remote port: " + JSON.stringify(network, null, 2));
  }

  const remoteBridge = network.desktopHmrWebSockets.find((url) => url.includes(remoteHmrPath));
  if (remoteBridge) {
    throw new Error("WDS4 remote HMR was incorrectly bridged through the host: " + JSON.stringify(network, null, 2));
  }

  const backendSocket = network.websocketUrls.find((url) => url.startsWith(backendUrl.replace("http://", "ws://") + "/socket"));
  if (!backendSocket) {
    throw new Error("WDS4 backend WebSocket was not observed as direct backend traffic: " + JSON.stringify(network, null, 2));
  }

  if (network.hostHotUpdates.length === 0) {
    throw new Error("WDS4 host edit did not load host hot-update responses: " + JSON.stringify(network, null, 2));
  }
  if (network.remoteHotUpdates.length === 0) {
    throw new Error("WDS4 remote edit did not load remote hot-update responses: " + JSON.stringify(network, null, 2));
  }
  if (network.failures.length > 0) {
    throw new Error("WDS4 network failures during smoke: " + JSON.stringify(network, null, 2));
  }
}
