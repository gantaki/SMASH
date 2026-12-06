import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4187";
// The game server of server.spec.mjs: ports of its own, beside a `pnpm dev` that may be running.
const gameServerPort = 4188;
const gameServerUdpPort = 34793;
const iceServers = [{ urls: "turn:127.0.0.1:34792?transport=tcp", username: "smash", credential: "local-match" }];

export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  timeout: 300_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    },
  },
  webServer: [
    {
      command: "pnpm --filter @smash/server start",
      url: `http://127.0.0.1:${gameServerPort}/health`,
      env: { PORT: String(gameServerPort), UDP_PORT: String(gameServerUdpPort) },
      gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    },
    {
      command: "pnpm --filter @smash/client dev --host 127.0.0.1 --port 4187 --strictPort --bypass-lock",
      url: baseURL,
      // No relay of our own: the tests route the public (wss://) relays to their own discovery relay (e2e/discovery.mjs).
      env: {
        VITE_ICE_SERVERS: JSON.stringify(iceServers),
        VITE_SIGNAL_RELAYS: "",
        VITE_GAME_SERVER: `ws://127.0.0.1:${gameServerPort}/play`,
      },
      gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    },
    {
      command: [
        "turnserver -n --listening-ip=127.0.0.1 --relay-ip=127.0.0.1 --listening-port=34792",
        "--min-port=56160 --max-port=56185 --relay-threads=1 --realm=smash.test --user=smash:local-match",
        "--lt-cred-mech --allow-loopback-peers --denied-peer-ip=0.0.0.0-255.255.255.255 --allowed-peer-ip=127.0.0.1",
        "--no-cli --no-tls --no-dtls --no-udp --db=:memory: --pidfile= --log-file=stdout",
      ].join(" "),
      port: 34792,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    },
  ],
});
