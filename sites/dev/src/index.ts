import { QGIS_JS_VERSION, qgis } from "qgis-js";

import { QgisApi } from "qgis-js";

import { useProjects } from "@qgis-js/utils";
import type { Project } from "@qgis-js/utils";

import { jsDemo } from "./js";

import { olPreview, olDemoXYZ, olDemoCanvas } from "./ol";
import { layersControl } from "./layers";
import { selectRuntime } from "./runtime";
import { progress, statusControl } from "./status";
import type { StatusControl } from "./status";

const printVersion = true;
const apiTest = false;
const timer = false;

function isDev() {
  // @ts-ignore
  return import.meta.env.MODE === "development";
}

const qgisJsDemoProjects = (path: string) => ({
  owner: "boardend",
  repo: "qgis-js-projects",
  path: "/" + path,
  branch: "main",
  prefix: `${path[0].toUpperCase()}${path.slice(1)}: `,
});

const GITHUB_REPOS: Array<{
  owner: string;
  repo: string;
  path?: string;
  branch?: string;
  prefix?: string;
}> = [
  qgisJsDemoProjects("demo"),
  qgisJsDemoProjects("test"),
  ...(isDev() ? [qgisJsDemoProjects("performance")] : []),
];

function testApi(api: QgisApi) {
  const p1 = new api.QgsPointXY();
  console.dir(p1);

  const r1 = new api.QgsRectangle();
  console.log(r1);

  const r2 = new api.QgsRectangle(1, 2, 3, 4);
  console.log(r2.xMinimum, r2.yMinimum, r2.xMaximum, r2.yMaximum);
  r2.scale(5);
  console.log(r2.xMinimum, r2.yMinimum, r2.xMaximum, r2.yMaximum);
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : String(error);
}

async function bootRuntime(status: StatusControl) {
  try {
    status.busy("Loading runtimes...");
    // boot the selected runtime (served by the QgisRuntimePlugin)
    const prefix = await selectRuntime(
      document.getElementById("runtimes")! as HTMLSelectElement,
    );
    status.busy("Loading runtime...");
    if (timer) console.time("boot");
    const booted = await qgis({
      prefix,
      // Emscripten emits an empty status once the runtime runs, which would blank the message
      onStatus: (message: string) => {
        if (message) status.busy(message);
      },
    });
    if (timer) console.timeEnd("boot");
    status.done();
    return booted;
  } catch (error) {
    console.error(error);
    status.error(errorMessage(error));
    return undefined;
  }
}

async function initDemo() {
  if (printVersion) {
    console.log(`qgis-js (${QGIS_JS_VERSION})`);
  }

  const runtimeStatus = statusControl(document.getElementById("runtime")!);
  const projectControl = document.getElementById("project")! as HTMLDivElement;
  const projectStatus = statusControl(projectControl);

  const booted = await bootRuntime(runtimeStatus);
  if (!booted) return;
  const { api, fs } = booted;
  // the JavaScript tab invites to try the API in the browser console
  (window as any).qgis = { api, fs };
  projectControl.style.visibility = "visible";

  // prepare project management
  const updateCallbacks: Array<Function> = [];
  const renderCallbacks: Array<Function> = [];

  const {
    openProject,
    loadLocalProject,
    loadRemoteProjects,
    loadGithubProjects,
  } = useProjects(fs, async (project: string) => {
    projectStatus.busy("Loading project...");
    if (timer) console.time("project");
    const loaded = await api.loadProject(project);
    if (timer) console.timeEnd("project");
    if (!loaded) throw new Error("QGIS could not read the project");

    // update all demos
    setTimeout(() => {
      updateCallbacks.forEach((update) => update());
    }, 0);
  });

  const projects = new Map<string, () => Project | Promise<Project>>();
  const projectSelect = document.getElementById(
    "projects",
  )! as HTMLSelectElement;

  // downloads and loads a project, reporting below the project select what is going on
  const open = async (project: Project | Promise<Project>) => {
    projectSelect.disabled = true;
    try {
      projectStatus.busy("Downloading project...");
      project = await project;
      const downloading = `${project.type === "Local" ? "Reading" : "Downloading"} ${project.name}...`;
      projectStatus.busy(downloading);
      await openProject(project, (loaded, total) =>
        projectStatus.busy(`${downloading} (${progress(loaded, total)})`),
      );
      projectStatus.done(api.srid());
      return true;
    } catch (error) {
      console.error(error);
      projectStatus.error(errorMessage(error));
      return false;
    } finally {
      projectSelect.disabled = false;
    }
  };

  projectSelect.addEventListener("change", () => {
    const project = projects.get(projectSelect.value);
    if (project) {
      open(project());
    }
  });
  const listProject = (
    name: string,
    projectLoadFunciton: () => Project | Promise<Project>,
  ) => {
    projects.set(name, projectLoadFunciton);
    const option = document.createElement("option");
    option.value = name;
    option.text = name;
    projectSelect.add(option, null);
  };
  document.getElementById("local-project")!.onclick = async function () {
    const localProject = await loadLocalProject();
    listProject(localProject.name, () => localProject);
    projectSelect.value = localProject.name;
    await open(localProject);
  };

  // load remote projects
  projectStatus.busy("Loading project list...");
  if (timer) console.time("remote projects");
  // - remote projects
  const remoteProjects = await loadRemoteProjects();
  remoteProjects.forEach((project) => listProject(project.name, () => project));
  if (timer) console.timeEnd("remote projects");

  // - github projects
  if (timer) console.time("github projects");
  for (const repo of GITHUB_REPOS) {
    try {
      const githubProjects = await loadGithubProjects(
        repo.owner,
        repo.repo,
        repo.path,
        repo.branch,
      );
      Object.entries(githubProjects).forEach(([name, projectLoadPromise]) => {
        listProject((repo.prefix || "") + name, projectLoadPromise);
      });
    } catch (error) {
      console.warn(
        `Unable to load GitHub project "${repo.owner}/${repo.repo}"`,
        error,
      );
    }
  }
  if (timer) console.timeEnd("github projects");

  // open first project
  if (!(await open(remoteProjects[0]))) return;

  // API tests
  if (apiTest) testApi(api);

  // paint a first dummy frame
  projectStatus.busy("Rendering first frame...");
  if (timer) console.time("first frame");
  await api.renderImage(api.srid(), api.fullExtent(), 42, 42, 1);
  if (timer) console.timeEnd("first frame");
  projectStatus.done(api.srid());

  const layersControlDiv = document.getElementById(
    "layers-control",
  ) as HTMLDivElement | null;
  if (layersControlDiv) {
    updateCallbacks.push(
      layersControl(layersControlDiv, api, () => {
        // update all demos
        setTimeout(() => {
          renderCallbacks.forEach((render) => render());
        }, 0);
      }),
    );
  }

  // js demo
  const jsDemoCanvas = document.getElementById(
    "js-demo-canvas",
  ) as HTMLCanvasElement | null;
  if (jsDemoCanvas) {
    const { update, render } = jsDemo(jsDemoCanvas, api);
    updateCallbacks.push(update);
    renderCallbacks.push(render);
    // ensure js demo gets refreshed when the section gets visible
    const jsButton = document.getElementById("tab3") as HTMLInputElement;
    jsButton.addEventListener("change", () => {
      if (jsButton.checked) update();
    });
  }

  // ol demo
  const olDemoPreviewDiv = document.getElementById(
    "ol-demo-preview",
  ) as HTMLDivElement | null;
  if (olDemoPreviewDiv) {
    const { update, render } = olPreview(olDemoPreviewDiv, api);
    updateCallbacks.push(update);
    renderCallbacks.push(render);
  }

  const olDemoCanvasDiv = document.getElementById(
    "ol-demo-canvas",
  ) as HTMLDivElement | null;
  if (olDemoCanvasDiv) {
    const { update, render } = olDemoCanvas(olDemoCanvasDiv, api);
    updateCallbacks.push(update);
    renderCallbacks.push(render);
  }

  const olDemoXYZDiv = document.getElementById(
    "ol-demo-xyz",
  ) as HTMLDivElement | null;
  if (olDemoXYZDiv) {
    const { update, render } = olDemoXYZ(olDemoXYZDiv, api);
    updateCallbacks.push(update);
    renderCallbacks.push(render);
  }
}

document.addEventListener("DOMContentLoaded", function () {
  initDemo();
});
