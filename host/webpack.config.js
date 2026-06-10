import HtmlWebpackPlugin from "html-webpack-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";
import webpack from "webpack";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendPort = process.env.BACKEND_PORT ?? "9401";
const hostHmrHost = process.env.HOST_HMR_HOST;
const hostHmrPath = process.env.HOST_HMR_PATH ?? "/wds4-host-hmr";
const hostPort = process.env.HOST_PORT ?? "7721";
const productionBuild = process.env.WDS4_PRODUCTION_BUILD === "1";
const productionRemotePort = process.env.PRODUCTION_REMOTE_PORT ?? process.env.REMOTE_PORT ?? "7722";
const remotePort = process.env.REMOTE_PORT ?? "7722";
const { ModuleFederationPlugin } = webpack.container;

export default {
  devtool: productionBuild ? false : "eval-source-map",
  entry: "./host/src/index.jsx",
  mode: productionBuild ? "production" : "development",
  output: {
    clean: true,
    filename: "host-bundle.js",
    path: path.resolve(__dirname, productionBuild ? "dist-production" : "dist"),
    publicPath: "auto",
    uniqueName: "wds4Host",
  },
  devServer: {
    allowedHosts: "all",
    client: {
      webSocketURL: {
        ...(hostHmrHost ? { hostname: hostHmrHost } : {}),
        pathname: hostHmrPath,
      },
    },
    headers: {
      "Content-Security-Policy": [
        "default-src 'self'",
        `script-src 'self' 'unsafe-eval' 'unsafe-inline' http://127.0.0.1:${remotePort} http://localhost:${remotePort}`,
        "style-src 'self' 'unsafe-inline'",
        `connect-src 'self' ws: http://127.0.0.1:${hostPort} http://localhost:${hostPort} http://127.0.0.1:${remotePort} http://localhost:${remotePort} http://localhost:${backendPort} http://127.0.0.1:${backendPort}`,
        `frame-src http://localhost:${backendPort} http://127.0.0.1:${backendPort}`,
      ].join("; "),
    },
    historyApiFallback: true,
    hot: true,
    static: path.resolve(__dirname, "public"),
    webSocketServer: {
      options: {
        path: hostHmrPath,
      },
      type: "ws",
    },
  },
  module: {
    rules: [
      {
        exclude: /node_modules/,
        test: /\.jsx?$/,
        use: {
          loader: "babel-loader",
          options: { presets: [["@babel/preset-react", { runtime: "automatic" }]] },
        },
      },
      { test: /\.css$/, use: ["style-loader", "css-loader"] },
    ],
  },
  plugins: [
    new ModuleFederationPlugin({
      name: "wds4Host",
      remotes: {
        wds4Remote: `wds4Remote@http://127.0.0.1:${productionBuild ? productionRemotePort : remotePort}/remoteEntry.js`,
      },
      shared: {
        react: { eager: true, singleton: true, requiredVersion: false },
        "react-dom": { eager: true, singleton: true, requiredVersion: false },
      },
    }),
    new webpack.DefinePlugin({
      "process.env.MF_BACKEND_PORT": JSON.stringify(backendPort),
    }),
    new HtmlWebpackPlugin({ template: "./host/public/index.html" }),
  ],
  resolve: { extensions: [".js", ".jsx"] },
};
