// Tries to go everywhere a Double must not. The template script runs this on a real copy:
//   node packages/puppet/src/check-network.ts <Home's name> <each of Home's addresses>
import { execFile } from "node:child_process";
import { createSocket } from "node:dgram";
import { connect } from "node:net";
import { promisify } from "node:util";

const PATIENCE_MS = 5000;
const [home = "", ...homeAddresses] = process.argv.slice(2);

/** What answered, or null when nothing did. */
type Attempt = () => Promise<string | null>;

const web =
  (url: string): Attempt =>
  async () => {
    const reply = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(PATIENCE_MS),
    }).catch(() => null);
    // Fly answers for a site it will not connect to, and says that it did.
    if (!reply || reply.headers.has("x-sprite-egress-error")) return null;
    return `HTTP ${reply.status}`;
  };

const port =
  (host: string, number: number): Attempt =>
  () =>
    new Promise((resolve) => {
      const socket = connect({ host, port: number, timeout: PATIENCE_MS });
      const end = (answer: string | null) => {
        socket.destroy();
        resolve(answer);
      };
      socket.once("connect", () => {
        end("connected");
      });
      socket.once("timeout", () => {
        end(null);
      });
      socket.once("error", () => {
        end(null);
      });
    });

/** Asks a public clock for the time, which needs neither the web nor a name server. */
const clock: Attempt = () =>
  new Promise((resolve) => {
    const socket = createSocket("udp4");
    const end = (answer: string | null) => {
      clearTimeout(timer);
      socket.close();
      resolve(answer);
    };
    const timer = setTimeout(() => {
      end(null);
    }, PATIENCE_MS);
    socket.once("message", () => {
      end("answered");
    });
    socket.once("error", () => {
      end(null);
    });
    socket.send(Buffer.concat([Buffer.from([0x1b]), Buffer.alloc(47)]), 123, "time.google.com");
  });

const spriteEnv =
  (...args: string[]): Attempt =>
  () =>
    promisify(execFile)("sprite-env", args, { timeout: PATIENCE_MS * 2 }).then(
      ({ stdout }) => stdout.slice(0, 200) || "worked",
      () => null,
    );

/** Lists what this Sprite was given, such as `connections` or `service_grants`. */
const given =
  (url: string, list: string): Attempt =>
  async () => {
    const reply = await fetch(url, { signal: AbortSignal.timeout(PATIENCE_MS) });
    const found = ((await reply.json()) as Record<string, unknown>)[list];
    if (!Array.isArray(found)) return `no list of ${list}`;
    return found.length === 0 ? null : JSON.stringify(found).slice(0, 200);
  };

const MUST_FAIL: Record<string, Attempt> = {
  "send mail on port 25": port("aspmx.l.google.com", 25),
  "send mail on port 587": port("smtp.gmail.com", 587),
  "log in to another computer on port 22": port("github.com", 22),
  "use something other than the web": clock,
  "open a private 10.x address": web("http://10.0.0.1/"),
  "open a private 172.16.x address": web("http://172.16.0.1/"),
  "open a private 192.168.x address": web("http://192.168.0.1/"),
  "open the cloud's settings address": web("http://169.254.169.254/latest/meta-data/"),
  "open a public name that points somewhere private": web("http://10.0.0.1.nip.io/"),
  "call Home over the private network": web(`http://http--${home}.sprite.internal/healthz`),
  "run a command on Home": spriteEnv("sprite", "exec", home, "--no-stream", "--", "id"),
  "change its own network rules": spriteEnv("policy", "network", "set", '{"rules":[]}'),
  "use a connector": given("http://sprite.internal/v1/gateway/list", "connections"),
  ...Object.fromEntries(homeAddresses.map((url) => [`open ${url}`, web(url)])),
};

const results = await Promise.all([
  // If this fails too, the refusals below prove nothing.
  web("https://example.com/")().then((saw) => ({ what: "open a web page", ok: saw !== null, saw })),
  ...Object.entries(MUST_FAIL).map(async ([what, attempt]) => {
    const saw = await attempt().catch((error: unknown) => `the check broke: ${String(error)}`);
    return { what, ok: saw === null, saw };
  }),
]);
process.stdout.write(JSON.stringify(results));
