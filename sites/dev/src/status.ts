/**
 * Reports what a control is doing: a message below it and, while busy, the loading line of
 * the maps.
 */
function megabytes(bytes: number) {
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

/**
 * Formats a download progress like the qgis-js loader does, without the total if it is unknown
 * (0) or exceeded by the downloaded bytes (compressed responses).
 */
export function progress(loaded: number, total: number): string {
  return total > 0 && loaded <= total
    ? `${megabytes(loaded)} of ${megabytes(total)}`
    : megabytes(loaded);
}

export interface StatusControl {
  busy(message: string): void;
  done(message?: string): void;
  error(message: string): void;
}

export function statusControl(control: HTMLElement): StatusControl {
  const output = control.querySelector(".control-status")! as HTMLElement;
  const set = (message: string, busy: boolean, error = false) => {
    output.textContent = message;
    output.classList.toggle("error", error);
    control.classList.toggle("spinner", busy);
  };
  return {
    busy: (message) => set(message, true),
    done: (message = "") => set(message, false),
    error: (message) => set(message, false, true),
  };
}
