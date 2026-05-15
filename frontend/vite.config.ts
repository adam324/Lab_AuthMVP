import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const backendUrl = env.REACT_APP_BACKEND_URL ?? "";

  return {
    plugins: [react()],
    define: {
      // Expose REACT_APP_BACKEND_URL to client code via import.meta.env
      "import.meta.env.REACT_APP_BACKEND_URL": JSON.stringify(backendUrl),
    },
    server: {
      host: "0.0.0.0",
      port: 3000,
      strictPort: true,
      // Allow any host so the k8s ingress can reach the dev server
      allowedHosts: true,
      hmr: {
        // HMR websocket via the same external https host (wss:// on 443)
        clientPort: 443,
        protocol: "wss",
      },
    },
  };
});
