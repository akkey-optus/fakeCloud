import path from "node:path";

export const STATE_ROOT = path.resolve(process.cwd(), ".fake-cloude-state");
export const STATE_FILE = path.join(STATE_ROOT, "app-state.json");
export const BACKUP_ROOT = path.join(STATE_ROOT, "backups");
export const PUBLIC_ROOT = path.resolve(process.cwd(), "public");
export const DEFAULT_PORT = Number(process.env.PORT ?? 4317);
export const MAX_FILE_SIZE_BYTES = 1024 * 1024;
