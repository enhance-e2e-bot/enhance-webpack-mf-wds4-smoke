import React, { useEffect, useState } from "react";
import { remoteCopy, remoteSourceMapSecret } from "./copy.js";

const backendOrigin = `http://localhost:${process.env.MF_BACKEND_PORT}`;

export default function RemotePanel() {
  const [backendLabel, setBackendLabel] = useState("loading wds4 remote backend");
  const [, setHotVersion] = useState(0);

  useEffect(() => {
    let active = true;
    fetch(`${backendOrigin}/api/remote-profile`, { credentials: "include" })
      .then((response) => response.json())
      .then((payload) => {
        if (active) setBackendLabel(payload.label);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleUpdate = () => setHotVersion((version) => version + 1);
    window.addEventListener("wds4-remote-copy-update", handleUpdate);
    return () => window.removeEventListener("wds4-remote-copy-update", handleUpdate);
  }, []);

  return (
    <section className="wds4-remote-panel" data-source-map-secret={remoteSourceMapSecret ? undefined : "unused"}>
      <p className="eyebrow">webpack-dev-server 4 remote</p>
      <h2 id="wds4-remote-heading">{remoteCopy.heading}</h2>
      <button id="wds4-remote-action" type="button">
        {remoteCopy.action}
      </button>
      <p id="wds4-remote-backend">{backendLabel}</p>
    </section>
  );
}

if (module.hot) {
  module.hot.accept(["./copy.js"], () => {
    window.dispatchEvent(new Event("wds4-remote-copy-update"));
  });
}
