import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const git = async (...args: string[]): Promise<Buffer> =>
  (await promisify(execFile)("git", args, { encoding: "buffer", maxBuffer: 64 * 2 ** 20 })).stdout;

/** What goes to Fly is always a commit, so that every version can be found again. */
export async function noteUnsaved(): Promise<void> {
  if ((await git("status", "--porcelain")).length > 0)
    console.log("note     changes that are not committed are left out");
}
