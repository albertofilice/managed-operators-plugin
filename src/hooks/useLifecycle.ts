import * as React from 'react';
import { consoleFetchJSON } from '@openshift-console/dynamic-plugin-sdk';
import { lifecyclePath, type PackageLifecycle } from '../utils/lifecycle';
import type { OperatorRow } from './useManagedClusterSubscriptions';

const TTL_MS = 5 * 60_000;
const CONCURRENCY = 6;
const DEFAULT_CATALOG_NAMESPACE = 'openshift-marketplace';

type Entry = { data: PackageLifecycle | null; expires: number };
const cache = new Map<string, Entry>();

function pathFor(r: OperatorRow): string | null {
  const q = r.installPrefillQuery;
  if (!q?.packageName || !q.source) return null;
  return lifecyclePath(q.sourceNamespace || DEFAULT_CATALOG_NAMESPACE, q.source, q.packageName);
}

/**
 * Lifecycle metadata for the packages in `rows`. It is served by the hub console from the hub's
 * catalogs (the backend cannot reach a managed cluster's catalog), so a catalog that exists only
 * on a managed cluster has no data. Missing data is cached too, to avoid repeating failed calls.
 */
export function useLifecycle(rows: OperatorRow[]): {
  // eslint-disable-next-line no-unused-vars
  lifecycleOf: (_: OperatorRow) => PackageLifecycle | null | undefined;
} {
  const wanted = React.useMemo(
    () => [...new Set(rows.map(pathFor).filter(Boolean) as string[])].sort().join('\n'),
    [rows],
  );
  const [, setVersion] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    const queue = wanted
      .split('\n')
      .filter((p) => p && !((cache.get(p)?.expires ?? 0) > Date.now()));
    const worker = async () => {
      for (let path = queue.shift(); path && !cancelled; path = queue.shift()) {
        let data: PackageLifecycle | null = null;
        try {
          data = (await consoleFetchJSON(path)) as PackageLifecycle;
        } catch {
          /* no lifecycle data for this package or catalog */
        }
        cache.set(path, { data, expires: Date.now() + TTL_MS });
        if (!cancelled) setVersion((v) => v + 1);
      }
    };
    for (let i = 0; i < CONCURRENCY; i += 1) void worker();
    return () => {
      cancelled = true;
    };
  }, [wanted]);

  const lifecycleOf = React.useCallback((r: OperatorRow) => {
    const path = pathFor(r);
    return path ? cache.get(path)?.data : null;
  }, []);

  return { lifecycleOf };
}
