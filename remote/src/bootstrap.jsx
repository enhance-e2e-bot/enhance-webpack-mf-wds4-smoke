import React from "react";
import { createRoot } from "react-dom/client";
import RemotePanel from "./RemotePanel.jsx";

const rootElement = document.querySelector("#root");
const root = rootElement.__wds4RemoteRoot || createRoot(rootElement);
rootElement.__wds4RemoteRoot = root;

function render() {
  root.render(<RemotePanel />);
}

render();

if (module.hot) {
  module.hot.accept("./RemotePanel.jsx", render);
}
