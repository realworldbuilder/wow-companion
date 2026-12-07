// Where the app keeps its copy of the save, screenshots, icons, notes and chapters. COMPANION_DATA overrides.
import os from "node:os";
import path from "node:path";
export const DATA = process.env.COMPANION_DATA || path.join(os.homedir(), ".wow-companion");
