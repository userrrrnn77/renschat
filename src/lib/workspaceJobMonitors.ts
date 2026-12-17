// src/lib/workspaceJobMonitors.ts
//
// Registry tunggal yang dibagi panel workspace dan rekonsiliasi activity:
// satu job = satu poller /output, berapa pun konsumennya.
import { api } from "./api";
import { createJobMonitorRegistry } from "./workspaceJobPolling";

export const workspaceJobMonitors = createJobMonitorRegistry({
  api: {
    output: (jobId, cursor, signal) =>
      api.jobs.workspace.output(jobId, cursor, signal),
    get: (jobId, signal) => api.jobs.workspace.get(jobId, signal),
  },
});
