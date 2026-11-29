import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { preloadCharacters } from "./game/render/characters.ts";
import "./styles.css";

// glTF champion models load in the background while the menu is up; until one is ready its placeholder is drawn.
void preloadCharacters();

// No StrictMode: its double-mounted effects would create and destroy a WebGL context on the same canvas.
createRoot(document.getElementById("root")!).render(<App />);
