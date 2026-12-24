// Same single-file page at the original preview URL and at the site's /icons/ path.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const file = new URL("../../public/icons/index.html", import.meta.url);
const port = Number(process.env.PORT || 8958);
const paths = new Set(["/", "/index.html", "/icons", "/icons/", "/icons/index.html"]);
const server = createServer(async (request, response) => {
  if (!paths.has(request.url.split("?")[0])) return response.writeHead(404).end();
  if (!["GET", "HEAD"].includes(request.method)) return response.writeHead(405).end();
  try {
    const html = await readFile(file);
    response
      .writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" })
      .end(html);
  } catch {
    response.writeHead(500).end("Run node scripts/icons/build.mjs first.");
  }
});
server.listen(port, "127.0.0.1", () =>
  console.log(`CubingPro 像素图标库 http://127.0.0.1:${server.address().port}/index.html`),
);
