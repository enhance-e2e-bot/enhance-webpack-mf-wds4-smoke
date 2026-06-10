import HtmlWebpackPlugin from "html-webpack-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";
import webpack from "webpack";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendPort = process.env.BACKEND_PORT ?? "9401";
const productionBuild = process.env.WDS4_PRODUCTION_BUILD === "1";
const remoteHmrHost = process.env.REMOTE_HMR_HOST;
const remoteHmrPath = process.env.REMOTE_HMR_PATH ?? "/wds4-remote-hmr";
const { ModuleFederationPlugin } = webpack.container;

export default {
  devtool: productionBuild ? false : "eval-source-map",
  entry: "./remote/src/entry.js",
  mode: productionBuild ? "production" : "development",
  output: {
    clean: true,
    filename: "remote-bundle.js",
    path: path.resolve(__dirname, productionBuild ? "dist-production" : "dist"),
    publicPath: "auto",
    uniqueName: "wds4Remote",
  },
  devServer: {
    allowedHosts: "all",
    client: {
      webSocketURL: {
        ...(remoteHmrHost ? { hostname: remoteHmrHost } : {}),
        pathname: remoteHmrPath,
      },
    },
    headers: {
      "Access-Control-Allow-Headers": "content-type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Origin": "*",
    },
    historyApiFallback: true,
    hot: true,
    static: path.resolve(__dirname, "public"),
    webSocketServer: {
      options: {
        path: remoteHmrPath,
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
      exposes: {
        "./RemotePanel": "./remote/src/RemotePanel.jsx",
      },
      filename: "remoteEntry.js",
      name: "wds4Remote",
      shared: {
        react: { eager: true, singleton: true, requiredVersion: false },
        "react-dom": { eager: true, singleton: true, requiredVersion: false },
      },
    }),
    new webpack.DefinePlugin({
      "process.env.MF_BACKEND_PORT": JSON.stringify(backendPort),
    }),
    new HtmlWebpackPlugin({ template: "./remote/public/index.html" }),
  ],
  resolve: { extensions: [".js", ".jsx"] },
};
