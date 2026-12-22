import http from "node:http";
import { PORT } from "./src/config.js";
import { routeRequest } from "./src/router.js";

const server = http.createServer((req, res) => {
  routeRequest(req, res);
});

server.listen(PORT, () => {
  console.log(`ReplayPulse x402 listening on http://localhost:${PORT}`);
});
