import React, { Suspense, useEffect, useState } from "react";
import { hostCopy, hostSourceMapSecret } from "./copy.js";
import "./styles.css";

const RemotePanel = React.lazy(() => import("wds4Remote/RemotePanel"));
const backendOrigin = `http://localhost:${process.env.MF_BACKEND_PORT}`;

export function App() {
  const [backendLabel, setBackendLabel] = useState("loading wds4 host backend");
  const [socketLabel, setSocketLabel] = useState("loading wds4 host socket");

  useEffect(() => {
    let active = true;
    fetch(`${backendOrigin}/api/host-profile`, { credentials: "include" })
      .then((response) => response.json())
      .then((payload) => {
        if (active) setBackendLabel(payload.label);
      });
    const socket = new WebSocket(`${backendOrigin.replace("http://", "ws://")}/socket?scope=wds4-host`);
    socket.addEventListener("message", (event) => setSocketLabel(event.data));
    return () => {
      active = false;
      socket.close();
    };
  }, []);

  return (
    <main className="wds4-shell" data-source-map-secret={hostSourceMapSecret ? undefined : "unused"}>
      <section className="wds4-host-panel">
        <p className="eyebrow">webpack-dev-server 4 host</p>
        <h1 id="wds4-host-heading">{hostCopy.heading}</h1>
        <button id="wds4-host-action" type="button">
          {hostCopy.action}
        </button>
        <p id="wds4-host-backend">{backendLabel}</p>
        <p id="wds4-host-socket">{socketLabel}</p>
      </section>
      <Suspense fallback={<p id="wds4-remote-loading">Loading WDS4 federated remote</p>}>
        <RemotePanel />
      </Suspense>
    </main>
  );
}
