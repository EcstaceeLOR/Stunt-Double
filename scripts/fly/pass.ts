import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const MINUTES = 15;

/**
 * Turns the person's own Fly login into a pass that ends by itself. It is only ever held in memory,
 * and starting the Fly tool once is much quicker than starting it for every request.
 */
export const borrowPass = (): Promise<string> =>
  mintToken({
    ttl: MINUTES * 60,
    mint_ttl: MINUTES * 60,
    description: "Stunt Double setup",
  });

/** Makes a token straight from the person's login. One made from the pass would end with the pass. */
export async function mintToken(limits: object): Promise<string> {
  const reply = await flyctl(
    ["sprites", "api", "/v1/tokens", "-X", "POST", "-H", "content-type: application/json"].concat([
      "-d",
      "@-",
    ]),
    JSON.stringify(limits),
  );
  const token = /"token"\s*:\s*"([^"]+)"/.exec(reply)?.[1];
  if (!token) throw new Error("Fly did not give out a token. Run `fly auth login` and try again.");
  return token;
}

function flyctl(args: string[], input: string): Promise<string> {
  const installed = join(
    homedir(),
    ".fly/bin",
    process.platform === "win32" ? "flyctl.exe" : "fly",
  );
  const command = process.env["FLYCTL"] ?? (existsSync(installed) ? installed : "fly");
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let problem = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (problem += chunk.toString()));
    child.on("error", () => {
      reject(new Error("The Fly tool is not installed. See https://fly.io/docs/flyctl/install/"));
    });
    child.on("close", (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(`The Fly tool stopped with an error:\n${problem.trim().slice(-600)}`));
    });
    child.stdin.end(input);
  });
}
