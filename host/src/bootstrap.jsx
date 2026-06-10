import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";

const rootElement = document.querySelector("#root");
const root = rootElement.__wds4Root || createRoot(rootElement);
rootElement.__wds4Root = root;

function render() {
  root.render(<App />);
}

render();

if (module.hot) {
  module.hot.accept(["./App.jsx", "./copy.js", "./styles.css"], render);
}
