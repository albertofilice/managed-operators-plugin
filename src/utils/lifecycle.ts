/**
 * Operator lifecycle metadata, as shown by the OpenShift 5 console (Installed Operators):
 * cluster compatibility and support phase. Same matching rules as the console:
 * the lifecycle entry is the one with the operator's `major.minor`.
 */

export type LifecyclePhase = { name: string; startDate: string; endDate: string };

export type LifecycleVersion = {
  name: string;
  phases?: LifecyclePhase[];
  platformCompatibility?: Array<{ name: string; versions?: string[] }>;
};

export type PackageLifecycle = { package?: string; versions?: LifecycleVersion[] };

export type Compatibility = 'compatible' | 'incompatible' | 'no-data';

export type SupportStatus =
  | { status: 'active'; phase: LifecyclePhase }
  | { status: 'self-support' }
  | { status: 'no-data' };

/** `v5.0.0-2026…` → `5.0`; undefined when there is no version number. */
export function majorMinor(version: string | undefined): string | undefined {
  const m = /^\D*(\d+)\.(\d+)/.exec(version ?? '');
  return m ? `${m[1]}.${m[2]}` : undefined;
}

/** The columns exist from OpenShift 5 on. */
export function isOpenShift5OrLater(clusterVersion: string | undefined): boolean {
  const major = Number(majorMinor(clusterVersion)?.split('.')[0]);
  return Number.isFinite(major) && major >= 5;
}

export function lifecyclePath(catalogNamespace: string, catalog: string, pkg: string): string {
  return `/api/olm/lifecycle/${encodeURIComponent(catalogNamespace)}/${encodeURIComponent(
    catalog,
  )}/${encodeURIComponent(pkg)}`;
}

function entryFor(
  lifecycle: PackageLifecycle | null | undefined,
  operatorVersion: string,
): LifecycleVersion | undefined {
  const wanted = majorMinor(operatorVersion);
  if (!wanted) return undefined;
  return lifecycle?.versions?.find((v) => majorMinor(v.name) === wanted);
}

export function clusterCompatibility(
  lifecycle: PackageLifecycle | null | undefined,
  operatorVersion: string,
  clusterVersion: string | undefined,
): Compatibility {
  const cluster = majorMinor(clusterVersion);
  const platforms = entryFor(lifecycle, operatorVersion)?.platformCompatibility?.find(
    (p) => p.name === 'openshift',
  )?.versions;
  if (!cluster || !platforms) return 'no-data';
  return platforms.some((v) => majorMinor(v) === cluster) ? 'compatible' : 'incompatible';
}

/** Local-time bounds: a phase covers its whole start and end days. */
function day(date: string, endOfDay: boolean): number {
  const [y, m, d] = date.split('-').map(Number);
  return endOfDay
    ? new Date(y, m - 1, d, 23, 59, 59, 999).getTime()
    : new Date(y, m - 1, d).getTime();
}

export function supportPhase(
  lifecycle: PackageLifecycle | null | undefined,
  operatorVersion: string,
  now: Date = new Date(),
): SupportStatus {
  const phases = entryFor(lifecycle, operatorVersion)?.phases;
  if (!phases?.length) return { status: 'no-data' };
  const t = now.getTime();
  const phase = [...phases]
    .sort((a, b) => day(a.endDate, true) - day(b.endDate, true))
    .find((p) => t >= day(p.startDate, false) && t <= day(p.endDate, true));
  return phase ? { status: 'active', phase } : { status: 'self-support' };
}

/** `2027-11-30` → `Nov 30, 2027`, as the console writes it (date only, no timezone shift). */
export function formatPhaseDate(date: string, locale?: string): string {
  return new Date(day(date, false)).toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
