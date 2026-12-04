import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { FRAME_DELAY_MS } from "./useFrame";

createRoot(document.getElementById("root")!).render(<App frameDelayMs={FRAME_DELAY_MS} />);
