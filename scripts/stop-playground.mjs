import { connectDashboard, hostDevUrl, projectPath } from "./wds4-utils.mjs";

const dashboard = await connectDashboard();
const existingLocal = await dashboard.evaluate("window.enhanceDesktop.getLocalPlaygrounds()");
const existing = existingLocal.find(
  (playground) => playground.host?.projectPath === projectPath && playground.host?.devServerUrl === hostDevUrl
);

let stopResult = null;
let status = null;
if (existing?.playgroundId) {
  stopResult = await dashboard.evaluate(`window.enhanceDesktop.stopPlayground(${JSON.stringify(existing.playgroundId)})`);
  status = await dashboard.evaluate(`window.enhanceDesktop.getPlaygroundStatus(${JSON.stringify(existing.playgroundId)})`);
}

dashboard.close();
console.log(JSON.stringify({ playgroundId: existing?.playgroundId ?? null, stopResult, status }, null, 2));
