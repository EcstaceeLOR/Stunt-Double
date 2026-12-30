const json = (body: unknown, status = 200) => Response.json(body, { status });

/** Box as far as Fly lets us use it, for tests. It answered like this on 30 December 2026. */
export class PretendBox {
  readonly folders: string[] = [];
  readonly files = new Map<string, { name: string; content: Uint8Array }>();
  /** Answers everything with this, as if Box had a bad day. */
  broken: number | null = null;

  readonly send: typeof fetch = async (input, init) => {
    if (this.broken) return json({ type: "error" }, this.broken);
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    const method = init?.method ?? "GET";
    const [, id = ""] = /\/2\.0\/files\/(\d+)\/content$/.exec(pathname) ?? [];
    const file = this.files.get(id);
    if (method === "GET" && file) return new Response(new Uint8Array(file.content));
    if (method === "POST" && pathname.endsWith("/2.0/folders")) {
      const { name } = JSON.parse(init?.body as string) as { name: string };
      const there = this.folders.indexOf(name);
      const conflicts = [{ type: "folder", id: `1${there}` }];
      if (there >= 0) return json({ code: "item_name_in_use", context_info: { conflicts } }, 409);
      return json({ type: "folder", id: `1${this.folders.push(name) - 1}` }, 201);
    }
    if (method === "POST" && pathname.endsWith("/upload/files/content"))
      return this.#upload(init?.body as FormData);
    return json({ error: "endpoint is not supported by the Box connector" }, 403);
  };

  async #upload(form: FormData): Promise<Response> {
    const [first] = form.keys();
    const about = JSON.parse(form.get("attributes") as string) as {
      name: string;
      parent: { id: string };
    };
    const file = form.get("file");
    const known = this.folders.some((_, n) => about.parent.id === `1${n}`);
    if (first !== "attributes" || !(file instanceof Blob) || !known)
      return json({ code: "bad_request" }, 400);
    const content = new Uint8Array(await file.arrayBuffer());
    const id = String(200 + this.files.size);
    this.files.set(id, { name: about.name, content });
    return json({ total_count: 1, entries: [{ type: "file", id }] }, 201);
  }
}
