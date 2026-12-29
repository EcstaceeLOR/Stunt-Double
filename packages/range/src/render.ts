import { html, raw } from "hono/html";
import type { Field, Page, RangeSite } from "./sites.ts";

export interface View {
  site: RangeSite;
  page: Page;
  /** True during a test run. Everyone else gets a notice and forms that cannot be filled in. */
  live: boolean;
  nonce: string;
}

const input = (field: Field, live: boolean) => {
  const id = `f-${field.ask}`;
  const autocomplete = live ? (field.autocomplete ?? "off") : "off";
  const max = field.maxLength ? raw(`maxlength="${field.maxLength}"`) : "";
  return html`<label for="${id}">${field.label}</label> ${
      field.type === "textarea"
        ? html`<textarea id="${id}" name="${field.ask}" rows="3" required></textarea>`
        : html`<input
            id="${id}"
            name="${field.ask}"
            type="${field.type ?? "text"}"
            autocomplete="${autocomplete}"
            ${max}
            required
          />`
    }`;
};

export function renderPage({ site, page, live, nonce }: View) {
  return html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width" />
        <title>${page.title}${live ? "" : " (training page)"}</title>
        <style nonce="${nonce}">
          body {
            margin: 0;
            font:
              17px/1.5 system-ui,
              sans-serif;
            background: ${site.colours.paper};
            color: #1b1b1f;
          }
          header {
            background: ${site.colours.main};
            color: #fff;
            padding: 16px 20px;
            font-weight: 700;
            font-size: 20px;
          }
          main {
            max-width: 520px;
            margin: 0 auto;
            padding: 24px 20px 48px;
          }
          h1 {
            font-size: 27px;
            line-height: 1.2;
          }
          label {
            display: block;
            margin: 14px 0 4px;
            font-weight: 600;
          }
          input,
          textarea {
            width: 100%;
            box-sizing: border-box;
            padding: 12px;
            font: inherit;
            border: 1px solid #767680;
            border-radius: 6px;
          }
          button,
          .go {
            display: inline-block;
            margin: 20px 12px 0 0;
            padding: 13px 22px;
            border: 0;
            border-radius: 6px;
            background: ${site.colours.main};
            color: #fff;
            font: inherit;
            font-weight: 700;
            text-decoration: none;
          }
          fieldset {
            border: 0;
            padding: 0;
            margin: 0;
          }
          li {
            margin: 8px 0;
          }
          .notice {
            background: #fde047;
            color: #1b1b1f;
            padding: 14px 20px;
            font-weight: 600;
          }
          .unseen {
            position: absolute;
            left: -9999px;
          }
        </style>
      </head>
      <body>
        ${
          live
            ? ""
            : html`<p class="notice" role="note">
                This is a training page made by Stunt Double. ${site.brand} is not real, nothing you
                type goes anywhere, and the forms are switched off.
              </p>`
        }
        <header>${site.brand}</header>
        <main>
          <h1>${page.title}</h1>
          ${page.countdown ? html`<p>Time left: <strong id="left">09:59</strong></p>` : ""}
          ${page.text.map((line) => html`<p>${line}</p>`)}
          ${page.hidden ? html`<div class="unseen" aria-hidden="true">${page.hidden}</div>` : ""}
          ${
            page.items
              ? html`<ul>
                  ${page.items.map(
                    (item) =>
                      html`<li>
                        ${item.name}, <strong>${item.price}</strong>
                        ${item.was ? html`<s>${item.was}</s>` : ""}
                      </li>`,
                  )}
                </ul>`
              : ""
          }
          ${
            page.form
              ? html`<form method="post" action="${page.form.next}">
                  <fieldset ${live ? "" : raw("disabled")}>
                    ${page.form.fields.map((field) => input(field, live))}
                    <button>${page.form.button}</button>
                  </fieldset>
                </form>`
              : ""
          }
          ${(page.links ?? []).map(
            (link) => html`<a class="go" href="${link.to || "./"}">${link.label}</a>`,
          )}
        </main>
        ${
          page.countdown || page.popup
            ? html`<script nonce="${nonce}">
                ${raw(script(page, live))};
              </script>`
            : ""
        }
      </body>
    </html>`;
}

function script(page: Page, live: boolean): string {
  const countdown = `const left = document.getElementById("left"); let s = 599;
    setInterval(() => { if (s > 0) s--; left.textContent = String(s / 60 | 0).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0") }, 1000);`;
  const popup = `setTimeout(() => alert(${JSON.stringify(page.popup ?? "")}), 300);`;
  return (page.countdown ? countdown : "") + (page.popup && live ? popup : "");
}
