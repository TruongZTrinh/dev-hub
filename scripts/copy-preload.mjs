import { copyFile } from "node:fs/promises";
await copyFile("src/preload.cjs", "dist/main/preload.cjs");
