import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { account } from "./account/account.ts";
import { installCursor } from "./game/cursor.ts";
import "./styles.css";

installCursor();

/** The game opens without an answer after this long: signed in or not, it plays. */
const SIGN_IN_WAIT_MS = 10_000;

async function start(): Promise<void> {
  // Back from Google or Discord, the sign-in is finished first: the page then opens as that player (or goes out again).
  // Any other time this is over at once.
  if (account) {
    let gaveUp = false;
    const wait = new Promise<"late">((done) => setTimeout(done, SIGN_IN_WAIT_MS, "late"));
    const end = await Promise.race([account.finishSignIn(() => gaveUp), wait]);
    if (end === true) return;
    if (end === "late") {
      gaveUp = true;
      account.outcome = "failed";
    }
  }
  // No StrictMode: its double-mounted effects would create and destroy a WebGL context on the same canvas.
  createRoot(document.getElementById("root")!).render(<App />);
}

void start();
