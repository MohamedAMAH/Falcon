import { QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { mergeLiveUpdate } from "../../shared/live-update";
import type { Command, Snapshot } from "../../shared/types";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      networkMode: "always",
      structuralSharing: false,
    },
    mutations: { retry: false, networkMode: "always" },
  },
});

const workspaceKey = ["workspace"] as const;
queryClient.setQueryDefaults(workspaceKey, { gcTime: Infinity });

export function executeCommand(command: Command) {
  const cache = queryClient.getMutationCache();
  const mutation = cache.build(queryClient, {
    mutationFn: (command: Command) => window.falcon.run(command),
    gcTime: Infinity,
  });
  return mutation.execute(command).finally(() => cache.remove(mutation));
}

export const cachedWorkspace = () =>
  queryClient.getQueryData<Snapshot>(workspaceKey);

export async function readWorkspace(): Promise<Snapshot> {
  const previous = cachedWorkspace();
  if (!previous) return window.falcon.snapshot();
  const update = await window.falcon.snapshotUpdate(
    previous.jobsVersion,
    previous.revision,
  );
  return mergeLiveUpdate(previous, update);
}

export function publishWorkspace(snapshot: Snapshot) {
  const previous = cachedWorkspace();
  if (!previous || previous.revision <= snapshot.revision)
    queryClient.setQueryData(workspaceKey, snapshot);
}

export function useWorkspace() {
  return useSyncExternalStore(subscribeToWorkspace, cachedWorkspace);
}

function subscribeToWorkspace(listener: () => void) {
  // Synchronous delivery lets wizard navigation commit the new content
  // and focus in the same frame.
  return queryClient.getQueryCache().subscribe((event) => {
    if (event.type === "updated" && event.query.queryKey[0] === workspaceKey[0])
      listener();
  });
}
