const http = require("http");
const { spawn } = require("child_process");
const url = require("url");

const PORT = Number(process.env.WEBHOOK_PORT || 9000);
const TOKEN = process.env.DEPLOY_TOKEN || "yijing-deploy-2026";
const SCRIPT = process.env.DEPLOY_SCRIPT || "/root/deploy-yijing.sh";

let busy = false;

function runDeploy() {
  if (busy) return Promise.resolve({ ok: false, msg: "deploy already running" });
  busy = true;
  return new Promise((resolve) => {
    const child = spawn("bash", [SCRIPT], { stdio: "ignore", detached: true });
    child.unref();
    busy = false;
    resolve({ ok: true, msg: "deploy started" });
  });
}

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const token =
    (req.headers["x-gitee-token"] ||
      req.headers["x-deploy-token"] ||
      parsed.query.token ||
      "").toString();

  if (parsed.pathname !== "/deploy") {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("not found");
    return;
  }

  if (token !== TOKEN) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("forbidden");
    return;
  }

  if (req.method !== "POST" && req.method !== "GET") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("method not allowed");
    return;
  }

  let body = "";
  req.on("data", (chunk) => {
    body += chunk;
    if (body.length > 2e6) req.destroy();
  });
  req.on("end", async () => {
    const result = await runDeploy();
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(result));
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`webhook listening on :${PORT}/deploy`);
});
