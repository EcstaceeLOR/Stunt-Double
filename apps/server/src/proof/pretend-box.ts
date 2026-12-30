interface Folder {
  name: string;
  parent: string;
  binned: boolean;
  url: string | null;
  files: Map<string, { type: string; content: Uint8Array }>;
}

const json = (body: unknown, status = 200) => Response.json(body, { status });

/** Box as its documentation describes it, for tests. */
export class PretendBox {
  readonly folders = new Map<string, Folder>();
  /** Answers everything with this, as if Box had a bad day. */
  broken: number | null = null;
  #next = 100;

  readonly send: typeof fetch = async (input, init) => {
    if (this.broken) return json({ type: "error" }, this.broken);
    const url = new URL(input instanceof Request ? input.url : input);
    const method = init?.method ?? "GET";
    const [, what = "", id = "", more] = /\/2\.0\/(\w+)\/?(\w*)\/?(\w*)$/.exec(url.pathname) ?? [];
    if (what === "files" && id === "content" && init?.body instanceof FormData)
      return this.#upload(init.body);
    if (what !== "folders") return json({ code: "not_found" }, 404);
    if (method === "POST") return this.#make(JSON.parse(init?.body as string) as never);
    const folder = this.folders.get(id);
    if (!folder) return json({ code: "not_found" }, 404);
    if (method === "PUT") {
      folder.url = `https://app.box.example/s/${id}`;
      return json({ id, shared_link: { url: folder.url } });
    }
    if (more === "trash" && folder.binned) this.folders.delete(id);
    else if (url.searchParams.get("recursive") === "true") folder.binned = true;
    else return json({ code: "folder_not_empty" }, 400);
    return Promise.resolve(new Response(null, { status: 204 }));
  };

  #make({ name, parent }: { name: string; parent: { id: string } }): Response {
    const there = [...this.folders].find(([, f]) => f.name === name && f.parent === parent.id);
    if (there)
      return json({ context_info: { conflicts: [{ type: "folder", id: there[0] }] } }, 409);
    const id = String(this.#next++);
    this.folders.set(id, { name, parent: parent.id, binned: false, url: null, files: new Map() });
    return json({ type: "folder", id }, 201);
  }

  async #upload(form: FormData): Promise<Response> {
    const [first] = form.keys();
    const about = JSON.parse(form.get("attributes") as string) as {
      name: string;
      parent: { id: string };
    };
    const [file, folder] = [form.get("file"), this.folders.get(about.parent.id)];
    if (first !== "attributes" || !(file instanceof Blob) || !folder)
      return json({ code: "bad_request" }, 400);
    const content = new Uint8Array(await file.arrayBuffer());
    folder.files.set(about.name, { type: file.type, content });
    return json({ entries: [{ type: "file", id: String(this.#next++) }] }, 201);
  }
}
