import { lookup } from "node:dns/promises";
import { createServer, type IncomingMessage, request, type Server } from "node:http";
import { type AddressInfo, connect, isIP, type Socket } from "node:net";
import type { Duplex } from "node:stream";
import { isLocalName, isPublicAddress } from "@stunt-double/shared/addresses";

export interface GuardOptions {
  /** Tests visit pages on this computer. Never set on a real Double. */
  allowPrivate?: boolean;
  /** The one address that may be reached, such as `127.0.0.1:8080`. Everything else is refused. */
  only?: string;
  onRefused: (host: string, why: string) => void;
}

const WEB_PORTS = new Set([80, 443]);

class Refused extends Error {}

/**
 * Every connection the browser makes goes through this proxy, including redirects, pop-ups and
 * WebSockets. It looks the name up once, checks the address, and connects to that same address, so
 * a site cannot pass the check and then point its name at something private.
 */
export class GuardProxy {
  readonly #options: GuardOptions;
  readonly #server: Server;
  readonly #sockets = new Set<Duplex>();

  constructor(options: GuardOptions) {
    this.#options = options;
    this.#server = createServer((req, res) => {
      void this.#forward(req).then(
        (upstream) => {
          res.writeHead(upstream.statusCode ?? 502, upstream.headers);
          upstream.pipe(res);
          upstream.on("error", () => res.destroy());
        },
        (error: unknown) => {
          res.writeHead(error instanceof Refused ? 403 : 502).end();
        },
      );
    });
    this.#server.on("connect", (req: IncomingMessage, client: Duplex, head: Buffer) => {
      void this.#tunnel(req.url ?? "", client, head);
    });
    this.#server.on("upgrade", (req: IncomingMessage, client: Duplex, head: Buffer) => {
      void this.#upgrade(req, client, head);
    });
  }

  async listen(): Promise<string> {
    await new Promise<void>((resolve) => this.#server.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
  }

  async close(): Promise<void> {
    for (const socket of this.#sockets) socket.destroy();
    this.#server.closeAllConnections();
    await new Promise((resolve) => this.#server.close(resolve));
  }

  async #resolve(host: string, port: number): Promise<string> {
    const name = host.replace(/^\[|\]$/g, "");
    if (this.#options.only) {
      if (`${name}:${port}` !== this.#options.only) this.#refuse(host, "this is only practice");
      return name;
    }
    if (this.#options.allowPrivate) {
      return isIP(name) ? name : (await lookup(name, { family: 4 })).address;
    }
    if (!WEB_PORTS.has(port)) this.#refuse(host, `port ${port} is not a web port`);
    if (isLocalName(name)) this.#refuse(host, "the name belongs to a private network");
    const addresses = isIP(name)
      ? [name]
      : (await lookup(name, { all: true })).map((a) => a.address);
    if (!addresses.every(isPublicAddress)) this.#refuse(host, "the address is private");
    const chosen = addresses.find((a) => isIP(a) === 4) ?? addresses[0];
    if (!chosen) throw new Error("No address found");
    return chosen;
  }

  #refuse(host: string, why: string): never {
    this.#options.onRefused(host, why);
    throw new Refused(why);
  }

  async #forward(req: IncomingMessage): Promise<IncomingMessage> {
    const url = new URL(req.url ?? "");
    if (url.protocol !== "http:") throw new Refused("not a web address");
    const port = Number(url.port || 80);
    const address = await this.#resolve(url.hostname, port);
    const headers = { ...req.headers };
    delete headers["proxy-connection"];
    return new Promise((resolve, reject) => {
      const upstream = request(
        { host: address, port, method: req.method, path: url.pathname + url.search, headers },
        resolve,
      );
      upstream.on("error", reject);
      req.pipe(upstream);
    });
  }

  async #tunnel(target: string, client: Duplex, head: Buffer): Promise<void> {
    this.#track(client);
    try {
      const url = new URL(`https://${target}`);
      const port = Number(target.slice(target.lastIndexOf(":") + 1));
      const upstream = await this.#connect(await this.#resolve(url.hostname, port), port);
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      this.#join(client, upstream, head);
    } catch (error) {
      client.end(
        `HTTP/1.1 ${error instanceof Refused ? "403 Forbidden" : "502 Bad Gateway"}\r\n\r\n`,
      );
    }
  }

  async #upgrade(req: IncomingMessage, client: Duplex, head: Buffer): Promise<void> {
    this.#track(client);
    try {
      const url = new URL(req.url ?? "");
      const port = Number(url.port || 80);
      const upstream = await this.#connect(await this.#resolve(url.hostname, port), port);
      const headers = Object.entries(req.headers).map(([k, v]) => `${k}: ${String(v)}\r\n`);
      upstream.write(`GET ${url.pathname}${url.search} HTTP/1.1\r\n${headers.join("")}\r\n`);
      this.#join(client, upstream, head);
    } catch {
      client.destroy();
    }
  }

  #connect(host: string, port: number): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const socket = connect({ host, port, timeout: 15_000 });
      socket.once("connect", () => {
        socket.setTimeout(0);
        socket.off("error", reject);
        resolve(socket);
      });
      socket.once("timeout", () => socket.destroy(new Error("Timed out")));
      socket.once("error", reject);
    });
  }

  #join(client: Duplex, upstream: Socket, head: Buffer): void {
    this.#track(upstream);
    upstream.on("error", () => client.destroy());
    client.on("error", () => upstream.destroy());
    if (head.length > 0) upstream.write(head);
    client.pipe(upstream).pipe(client);
  }

  #track(socket: Duplex): void {
    this.#sockets.add(socket);
    socket.on("error", () => socket.destroy());
    socket.on("close", () => this.#sockets.delete(socket));
  }
}
