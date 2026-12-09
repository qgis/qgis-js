import type { RuntimesManifest } from "../../../build/vite/QgisRuntimePlugin.ts";

const RUNTIME_PARAM = "runtime";

function formatSize(bytes: number) {
  return `${Math.round(bytes / 1024 / 1024)} MB`;
}

function formatName(name: string) {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Lists the compiled runtimes in the select and returns the prefix of the selected one.
 *
 * The runtime is selected with the "runtime" URL parameter, falling back to the default of the
 * manifest. Changing the selection reloads the page, since a running runtime can't be replaced.
 */
export async function selectRuntime(
  select: HTMLSelectElement,
): Promise<string> {
  const base = new URL("assets/wasm/", window.location.href);
  const response = await fetch(new URL("runtimes.json", base));
  if (!response.ok) {
    throw new Error(`Unable to load the runtime manifest (${response.status})`);
  }
  const manifest: RuntimesManifest = await response.json();
  if (manifest.runtimes.length === 0) {
    throw new Error(`No runtime compiled, run "pnpm run compile:dev" first`);
  }

  const requested = new URLSearchParams(window.location.search).get(
    RUNTIME_PARAM,
  );
  const selected =
    manifest.runtimes.find((runtime) => runtime.name === requested) ??
    manifest.runtimes.find((runtime) => runtime.name === manifest.default) ??
    manifest.runtimes[0];
  if (requested && requested !== selected.name) {
    console.warn(
      `The "${requested}" runtime is not compiled, using "${selected.name}"`,
    );
  }

  for (const runtime of manifest.runtimes) {
    const option = document.createElement("option");
    option.value = runtime.name;
    option.text = `${formatName(runtime.name)} (${formatSize(runtime.size)})`;
    select.add(option);
  }
  select.value = selected.name;
  select.title = `compiled ${new Date(selected.built).toLocaleString()}`;
  select.addEventListener("change", () => {
    const url = new URL(window.location.href);
    url.searchParams.set(RUNTIME_PARAM, select.value);
    window.location.assign(url);
  });

  return new URL(selected.name, base).pathname;
}
