import { execFileSync } from "node:child_process";

let key = process.env.B4U_WORKSPACE_API_KEY?.trim();
if (!key && process.platform === "darwin") {
  try {
    key = execFileSync("/usr/bin/security", [
      "find-generic-password", "-s", "b4u.chat Codex MCP", "-w",
    ], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 }).trim();
  } catch {
    // Fall through to the setup message without printing Keychain diagnostics.
  }
}
if (!key) {
  console.error("Add a b4u.chat workspace API key to Keychain as b4u.chat Codex MCP, or set B4U_WORKSPACE_API_KEY.");
  process.exit(1);
}

process.env.WACRM_BASE_URL = "https://b4u.chat";
process.env.WACRM_API_KEY = key;
process.env.WACRM_ENABLE_WRITES = "true";
process.env.WACRM_ENABLE_BROADCASTS = "true";
await import("./server/dist/index.js");
