// A website you can break on purpose, for trying KageWatch locally.
//   node scripts/target.mjs [port]
// Then type "down", "slow" or "up" and press Enter.
// Needs PROBE_ALLOW_PRIVATE_HOSTS=localhost, as in .env.example.
import { createServer } from "node:http";
import { createInterface } from "node:readline";

const port = Number(process.argv[2] ?? 4000);
let mode = "up";

createServer((_request, response) => {
  const answer = (status, body) => response.writeHead(status, { "content-type": "text/plain" }).end(`${body}\n`);
  if (mode === "down") return answer(503, "down");
  if (mode === "slow") return setTimeout(answer, 3000, 200, "slow but ok");
  answer(200, "ok");
}).listen(port, () => console.log(`http://localhost:${port} is up. Type down, slow or up.`));

createInterface({ input: process.stdin }).on("line", (line) => {
  const next = line.trim().toLowerCase();
  if (!["up", "down", "slow"].includes(next)) return console.log("Type down, slow or up.");
  mode = next;
  console.log(`The site is now ${mode}.`);
});
