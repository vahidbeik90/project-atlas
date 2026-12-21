// Mock server: real Worker, fixture provider shaped like the live /search response.
import http from "node:http";
import { readFile } from "node:fs/promises";
import worker from "../src/worker.js";

export const raw = {
  id: 1,
  title: "Fixture <b>title</b> with a fairly long name",
  description: "d",
  duration: "10:00",
  duration_seconds: 600,
  tags: ["Blonde Hair (Female)"],
  categories: [{ name: "Cat", slug: "cat" }],
  performers: [{ name: "Perf", slug: "perf" }],
  studio: { name: "Stu", slug: "stu" },
  stats: { views: 0 },
  thumbnail: "https://evil.test/a.webp",
  embed: { url: "https://pornalizer.app/player/embed/1/" }
};
export const calls = [];

const mime = path => ({
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8"
})[path.slice(path.lastIndexOf("."))] || "application/octet-stream";

export const env = {
  ASSETS: {
    fetch: async request => {
      const path = new URL(request.url).pathname;
      const file = path === "/" ? "index.html" : path.slice(1);
      try {
        return new Response(await readFile(new URL(`../public/${file}`, import.meta.url)), {
          headers: { "content-type": mime(file) }
        });
      } catch {
        return new Response("Not found", { status: 404 });
      }
    }
  }
};

globalThis.fetch = async input => {
  calls.push(String(input));
  const path = input.pathname.replace("/api/v1", "");
  if (path === "/videos/404") return new Response("", { status: 404 });
  if (path === "/videos/429") return new Response("", { status: 429 });
  if (path === "/videos/500") return new Response("secret", { status: 500 });
  if (/^\/videos\/\d+$/.test(path)) return Response.json(raw);
  if (/^\/(categories|tags|performers|studios)$/.test(path)) return Response.json({ results: [{ name: "Cat", slug: "cat", video_count: 3 }] });
  if (path === "/suggest") return Response.json({ performers: [{ name: "Perf", slug: "perf" }] });
  if (path.startsWith("/performers/")) return Response.json({ name: "Perf" });
  return Response.json({ results: [raw], next_page: 2 });
};

if (process.argv[2] === "listen") {
  http.createServer(async (request, response) => {
    const result = await worker.fetch(new Request(`http://localhost:8799${request.url}`), env);
    response.writeHead(result.status, Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
  }).listen(8799);
}
