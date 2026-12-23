import { createRequire } from "node:module";
import { PassThrough } from "node:stream";
import { text } from "node:stream/consumers";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Guards `patches/next@*.patch` (React fix facebook/react#35518).
 *
 * Next bundles its own React. Without the fix, a lazy component that arrives
 * just after hydration reaches it gets a different `useId` from the server's,
 * so labels and descriptions can point to ids that do not exist.
 * If this fails after upgrading Next, the new version lacks the fix: carry the
 * patch over. If it passes without the patch, delete the patch.
 */
type ReactModule = typeof import("react");
type ServerModule = typeof import("react-dom/server");
type ClientModule = typeof import("react-dom/client");

const require = createRequire(import.meta.url);

function loadBundledReact(mode: "development" | "production") {
  vi.stubEnv("NODE_ENV", mode);
  for (const key of Object.keys(require.cache)) {
    if (/next[\\/]dist[\\/]compiled[\\/](react|react-dom|scheduler)[\\/]/.test(key)) delete require.cache[key];
  }
  return {
    React: require("next/dist/compiled/react") as ReactModule,
    server: require("next/dist/compiled/react-dom/server.node") as ServerModule,
    client: require("next/dist/compiled/react-dom/client") as ClientModule,
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  document.body.replaceChildren();
});

describe("React bundled with Next", () => {
  it.each(["development", "production"] as const)("keeps useId stable when a lazy component suspends during hydration (%s)", async (mode) => {
    const { React, server, client } = loadBundledReact(mode);
    const h = React.createElement;
    let ids: Record<string, string> = {};

    function Field({ name }: { name: string }) {
      const id = React.useId();
      ids[name] = id;
      return h("span", { id }, name);
    }
    // Same shape as a chunk streamed by the App Router: a promise that carries
    // its own status. React retries in place only when it settles before the
    // next task, hence the microtask; with a longer wait it starts over and
    // the ids come out right even without the fix.
    const lazyNode = (node: React.ReactNode) =>
      React.lazy(() => {
        const chunk = { default: node as never };
        const promise = new Promise<typeof chunk>((resolve) => {
          queueMicrotask(() => {
            Object.assign(promise, { status: "fulfilled", value: chunk });
            resolve(chunk);
          });
        });
        return promise;
      }) as unknown as React.ReactNode;
    const tree = () =>
      h(
        React.Fragment,
        null,
        h(React.Fragment, null, lazyNode(h(Field, { name: "lazy" }))),
        h(React.Fragment, null, h(Field, { name: "sibling" })),
      );

    const stream = new PassThrough();
    const { pipe } = server.renderToPipeableStream(tree(), { onAllReady: () => pipe(stream) });
    const container = document.createElement("div");
    container.innerHTML = await text(stream);
    document.body.append(container);
    const serverIds = ids;
    expect(Object.keys(serverIds).sort()).toEqual(["lazy", "sibling"]);

    ids = {};
    let root: ReturnType<ClientModule["hydrateRoot"]> | undefined;
    React.startTransition(() => {
      root = client.hydrateRoot(container, tree());
    });
    await vi.waitFor(() => expect(Object.keys(ids)).toHaveLength(2));

    expect(ids).toEqual(serverIds);
    root?.unmount();
  });
});
