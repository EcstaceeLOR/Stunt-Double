// Puts the last commit live: the computer that Doubles are copied from, and Home, side by side.
//   npm run fly:deploy
import { spawn } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";

const run = (name: string): Promise<boolean> =>
  new Promise((resolve) => {
    const script = join(import.meta.dirname, `${name}.ts`);
    const child = spawn(process.execPath, [script, ...process.argv.slice(2)], {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    for (const stream of [child.stdout, child.stderr])
      createInterface(stream).on("line", (line) => {
        console.log(`${name.padEnd(9)}${line}`);
      });
    child.on("close", (code) => {
      resolve(code === 0);
    });
  });

const done = await Promise.all(["template", "home"].map(run));
if (done.includes(false)) process.exitCode = 1;
