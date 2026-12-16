import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

function dashboardSpaDevFallbackPlugin(): Plugin {
  return {
    name: "aohys-dashboard-spa-dev-fallback",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const rawUrl = req.url ?? "";
        const [pathname, search = ""] = rawUrl.split("?");
        if (
          req.method === "GET" &&
          pathname &&
          (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) &&
          !pathname.includes(".")
        ) {
          req.url = `/dashboard-app/index.html${search ? `?${search}` : ""}`;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  base: "/dashboard-app/",
  build: {
    assetsDir: "assets",
    rollupOptions: {
      output: {
        assetFileNames: (assetInfo) =>
          assetInfo.name?.endsWith(".css")
            ? "assets/dashboard.css"
            : "assets/[name][extname]",
        chunkFileNames: "assets/[name].js",
        entryFileNames: "assets/dashboard.js",
        manualChunks: (id) => {
          if (/node_modules\/\.pnpm\/(react|react-dom|scheduler)@/.test(id)) {
            return "react-runtime";
          }

          if (
            /node_modules\/\.pnpm\/(convex|@convex-dev\+better-auth|better-auth)@/.test(
              id,
            )
          ) {
            return "data-runtime";
          }

          return undefined;
        },
      },
    },
  },
  plugins: [dashboardSpaDevFallbackPlugin(), react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    port: 5180,
  },
});
