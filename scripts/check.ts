// Runs every CI check at once and prints output only for the ones that fail.
import { spawn } from "node:child_process";

const tasks = ["typecheck", "lint", "format:check", "test", "build"];

function run(task: string): Promise<{ task: string; code: number; output: string; ms: number }> {
  const started = performance.now();
  return new Promise((resolve) => {
    const child = spawn(`npm run --silent ${task}`, { shell: true });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.on("close", (code) =>
      resolve({ task, code: code ?? 1, output, ms: performance.now() - started }),
    );
  });
}

const results = await Promise.all(tasks.map(run));
for (const { task, code, output, ms } of results) {
  console.log(`${code === 0 ? "pass" : "FAIL"}  ${task}  ${(ms / 1000).toFixed(1)}s`);
  if (code !== 0) console.log(output);
}
process.exitCode = results.some((r) => r.code !== 0) ? 1 : 0;
