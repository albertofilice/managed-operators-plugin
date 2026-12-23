import { isOpenShift5OrLater } from './lifecycle';

/** ACM writes the OpenShift version of every managed cluster in this label. */
const VERSION_LABEL = 'openshiftVersion';

type ClusterLike = { metadata?: { name?: string; labels?: Record<string, string> } };

export function clusterVersions(clusters: ClusterLike[] | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of Array.isArray(clusters) ? clusters : []) {
    const name = c.metadata?.name;
    const version = c.metadata?.labels?.[VERSION_LABEL];
    if (name && version) out[name] = version;
  }
  return out;
}

export function openShift5Clusters(versions: Record<string, string>): Set<string> {
  return new Set(Object.keys(versions).filter((n) => isOpenShift5OrLater(versions[n])));
}
