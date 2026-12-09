import type { EmscriptenFS } from "qgis-js";

import { Project } from "./Project";
import type { ProgressCallback } from "./download";

import { Folder, flatFolders, flatFiles } from "./FileSystem";

export class RemoteProject extends Project {
  protected folder: Folder;
  protected path: string;

  private baseUrl: URL;

  constructor(FS: EmscriptenFS, basePath: string, projectFolder: Folder) {
    super(FS, "Remote");

    this.baseUrl = new URL(basePath);
    this.folder = projectFolder;

    const bsaeFolder = this.baseUrl.pathname.split("/").pop();

    this.name = projectFolder.name;
    this.path = projectFolder.path.replace(new RegExp(`^${bsaeFolder}\/`), "");
  }

  getDirectories(): string[] {
    return [this.path, ...flatFolders(this.folder.entries, this.path)];
  }

  getFiles(): string[] {
    return flatFiles(this.folder.entries, this.path);
  }

  async uploadProject(onProgress?: ProgressCallback) {
    await this.downloadProject(
      (file) => `${this.baseUrl.href}/${file}`,
      onProgress,
    );
  }
}
