// Starts the API server and the web app together for local development.
import { spawn } from "node:child_process";

const children = ["@stunt-double/server", "@stunt-double/web"].map((name) =>
  spawn(`npm run dev -w ${name}`, { shell: true, stdio: "inherit" }),
);

function stop(): void {
  for (const child of children) child.kill();
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const child of children) child.on("exit", stop);
