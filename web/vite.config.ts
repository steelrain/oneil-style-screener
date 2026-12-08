import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function fetchApi(): Plugin {
  return {
    name: "fetch-api",
    configureServer(server) {
      server.middlewares.use("/api/fetch", (req, res) => {
        const url = new URL(req.url || "/", "http://127.0.0.1");
        const symbol = (url.searchParams.get("symbol") || "").trim().toUpperCase();
        if (!/^[A-Z0-9.^][A-Z0-9.\-^]{0,13}$/.test(symbol)) {
          res.statusCode = 400;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ error: "티커 형식이 올바르지 않습니다." }));
          return;
        }
        const child = spawn("python3", [path.join(root, "scripts/fetch_one.py"), symbol], { cwd: root });
        const chunks: Buffer[] = [];
        const errors: Buffer[] = [];
        child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
        child.stderr.on("data", (chunk: Buffer) => errors.push(chunk));
        child.on("close", (code) => {
          res.setHeader("content-type", "application/json");
          const body = Buffer.concat(chunks);
          if (code !== 0 && body.length === 0) {
            res.statusCode = 502;
            res.end(JSON.stringify({ error: Buffer.concat(errors).toString() || "가져오기에 실패했습니다." }));
            return;
          }
          res.end(body);
        });
      });
    },
  };
}

export default defineConfig({
  base: "/oneil-style-screener/",
  plugins: [fetchApi()],
  server: { host: "0.0.0.0", port: 5173 },
  preview: { host: "0.0.0.0", port: 4173 },
});
