import "@fontsource/inter/300.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "./styles.css";
import { fail, run } from "./app";

async function boot(): Promise<void> {
  // three.js lives in its own chunk with the stage, so the loader can show while it arrives.
  let stage: typeof import("./scene/stage");
  try {
    stage = await import("./scene/stage");
  } catch (e) {
    console.error(e);
    fail("The 3D library didn't load. Reload the page to try again.");
    return;
  }
  try {
    await run(stage.createStage);
  } catch (e) {
    console.error(e);
    fail("This animation needs WebGL and Web Audio, which aren't available in this browser.");
  }
}

void boot();
