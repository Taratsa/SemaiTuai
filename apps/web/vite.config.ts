import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { connect, createServer } from "node:net";
import { defineConfig, type Plugin } from "vite";

const PORT = 5273;

/** Vite listens on one address; forward the Tailscale one to it (HTTP and WebSocket alike). */
function tailscaleForward(ip: string): Plugin {
  return {
    name: "tailscale-forward",
    configureServer(server) {
      const forward = createServer((client) => {
        const upstream = connect(PORT, "127.0.0.1");
        client.on("error", () => upstream.destroy());
        upstream.on("error", () => client.destroy());
        client.pipe(upstream).pipe(client);
      });
      forward.on("error", (error) => server.config.logger.error(`Tailscale bind failed: ${error.message}`));
      forward.listen(PORT, ip, () => server.config.logger.info(`  ➜  Tailscale: http://${ip}:${PORT}/`));
      server.httpServer?.once("close", () => forward.close());
    },
  };
}

/** In dev only, load the axe-core audit hook; production builds never see this module. */
function axeDevAudit(): Plugin {
  return {
    name: "axe-dev-audit",
    apply: "serve",
    transformIndexHtml() {
      return [{ tag: "script", attrs: { type: "module", src: "/src/lib/a11y-dev.ts" }, injectTo: "body" }];
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    axeDevAudit(),
    ...(process.env.TAILSCALE_IP ? [tailscaleForward(process.env.TAILSCALE_IP)] : []),
  ],
  server: {
    host: "127.0.0.1",
    port: PORT,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3401",
        changeOrigin: false,
      },
      "/collab": {
        target: "ws://127.0.0.1:3402",
        ws: true,
        changeOrigin: false,
      },
    },
  },
  resolve: {
    dedupe: ["react", "react-dom", "yjs", "@tiptap/core", "@tiptap/react"],
  },
});
