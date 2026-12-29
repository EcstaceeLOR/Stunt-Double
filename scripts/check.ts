// Runs every CI check and prints output only for the ones that fail.
import { spawn } from "node:child_process";
import { availableParallelism, freemem } from "node:os";

const tasks = ["lint", "typecheck", "test", "build", "format:check"];

// Each check needs about 1 GB. Starting more than fit in memory makes all of them slower.
const slots = Math.max(1, Math.min(availableParallelism(), Math.floor(freemem() / 2 ** 30)));

function run(task: string): Promise<boolean> {
  const started = performance.now();
  return new Promise((resolve) => {
    const child = spawn(`npm run --silent ${task}`, { shell: true });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.on("close", (code) => {
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      console.log(`${code === 0 ? "pass" : "FAIL"}  ${task}  ${seconds}s`);
      if (code !== 0) console.log(output);
      resolve(code === 0);
    });
  });
}

const waiting = [...tasks];
const failed: string[] = [];
async function worker(): Promise<void> {
  for (let task = waiting.shift(); task; task = waiting.shift()) {
    if (!(await run(task))) failed.push(task);
  }
}
await Promise.all(Array.from({ length: slots }, worker));
process.exitCode = failed.length === 0 ? 0 : 1;
