import { browserPort, connectDashboard, hostDevUrl, hostPort, hostUrl, projectPath } from "./wds4-utils.mjs";

const expectedName =
  browserPort === hostPort
    ? `${process.env.PLAYGROUND_NAME_PREFIX ?? "Webpack MF WDS4 Smoke"} ${hostPort}`
    : `${process.env.PLAYGROUND_NAME_PREFIX ?? "Webpack MF WDS4 Smoke"} ${browserPort}->${hostPort}`;

const dashboard = await connectDashboard();
const bridgeCheck = await dashboard.evaluate(`({
  hasBridge: Boolean(window.enhanceDesktop),
  keys: Object.keys(window.enhanceDesktop || {}).sort()
})`);
if (!bridgeCheck.hasBridge) {
  throw new Error("Enhance desktop bridge is missing: " + JSON.stringify(bridgeCheck));
}

const existingLocal = await dashboard.evaluate("window.enhanceDesktop.getLocalPlaygrounds()");
const existing = existingLocal.find(
  (playground) => playground.host?.projectPath === projectPath && playground.host?.devServerUrl === hostDevUrl
);

let playgroundId = existing?.playgroundId;
let createResult = null;
if (!playgroundId || existing?.name !== expectedName) {
  createResult = await dashboard.evaluate(`window.enhanceDesktop.createLocalPlayground({
    name: ${JSON.stringify(expectedName)},
    projectPath: ${JSON.stringify(projectPath)},
    devServerUrl: ${JSON.stringify(hostDevUrl)},
    hostUrl: ${JSON.stringify(hostUrl)}
  })`);
  playgroundId = createResult.playgroundId;
}

const jumpResult = await dashboard.evaluate(`window.enhanceDesktop.jumpIn(${JSON.stringify(playgroundId)})`);
const status = await dashboard.evaluate(`window.enhanceDesktop.getPlaygroundStatus(${JSON.stringify(playgroundId)})`);
const verifiedPreview = await waitForStableExpectedPreview({ dashboard, playgroundId });
dashboard.close();

console.log(
  JSON.stringify(
    {
      reused: Boolean(existing) && !createResult,
      createResult,
      playgroundId,
      jumpResult,
      status,
      chromeStatus: verifiedPreview.chromeStatus,
      verifiedPreview,
    },
    null,
    2
  )
);

async function waitForStableExpectedPreview({ dashboard, playgroundId }) {
  const timeoutMs = Number(process.env.OPEN_PLAYGROUND_VERIFY_TIMEOUT_MS ?? "10000");
  const stableMs = Number(process.env.OPEN_PLAYGROUND_VERIFY_STABLE_MS ?? "1500");
  const startedAt = Date.now();
  let stableStartedAt = 0;
  let lastState = null;

  while (Date.now() - startedAt < timeoutMs) {
    lastState = await readPreviewState({ dashboard, playgroundId });
    if (expectedPreviewState(lastState).ok) {
      stableStartedAt ||= Date.now();
      if (Date.now() - stableStartedAt >= stableMs) {
        return { ...lastState, stableMs: Date.now() - stableStartedAt, verified: true };
      }
    } else {
      stableStartedAt = 0;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error("Opened WDS4 playground did not stay on the expected preview target: " + JSON.stringify(lastState, null, 2));
}

async function readPreviewState({ dashboard, playgroundId }) {
  const local = await dashboard.evaluate(`(async () => {
    const playgrounds = await window.enhanceDesktop.getLocalPlaygrounds();
    return playgrounds.find((playground) => playground.playgroundId === ${JSON.stringify(playgroundId)}) || null;
  })()`);
  const chromeStatus = await dashboard.evaluate(`window.enhanceDesktop.chromeStatus(${JSON.stringify(playgroundId)})`);
  return {
    chromeStatus,
    expected: {
      devServerUrl: hostDevUrl,
      name: expectedName,
      projectPath,
      urlPrefix: hostUrl,
    },
    playground: local
      ? {
          host: local.host,
          name: local.name,
          playgroundId: local.playgroundId,
        }
      : null,
  };
}

function expectedPreviewState(state) {
  const playground = state.playground;
  const chromeStatus = state.chromeStatus;
  const ok =
    playground?.name === expectedName &&
    playground?.host?.projectPath === projectPath &&
    playground?.host?.devServerUrl === hostDevUrl &&
    chromeStatus?.state === "connected" &&
    typeof chromeStatus.url === "string" &&
    chromeStatus.url.startsWith(hostUrl + "/");
  return { ok };
}
