# managed-operators-plugin

Dynamic console plugin for **Red Hat Advanced Cluster Management (RHACM)** / **multicluster engine (MCE)**. It extends the OpenShift console in the **All clusters (ACM)** perspective with views for OLM operators on managed clusters.

## Features

- **Overview** (`/multicloud/ecosystem/managed-operators-overview`): dashboard-style summary with **ChartDonut** cards (CSV health, pending upgrades, governance vs standalone OLM, policy reference) plus per-cluster counts and links to the other plugin pages. Each segment count and summary line is a **drill-down** link to **Installed Operators** pre-filtered via `?filter=` (`csv_succeeded`, `csv_other`, `upgrade_pending`, `upgrade_none`, `governed`, `standalone`, `policy_ref`, `no_policy_ref`, `external`, `plugin`), combinable with `?cluster=`; a banner offers **Clear filter**. A **Version alignment across clusters** card compares the installed version of each operator across the hub and managed clusters: it lists the operators that run different versions (grouped by version, with the clusters on each) and can also show the aligned ones; operators present on a single cluster are only counted.
- **Installed Operators** (`/multicloud/ecosystem/installed-operators`): OLM **Subscriptions** for each cluster (hub and/or managed), CSV status, InstallPlan approval, **OperatorPolicy** references where present; **Edit policy** only when the `OperatorPolicy` was created from this plugin (annotation `console.openshift.io/managed-operators-plugin-created=true`). Policies reconciled from a hub **Policy**, GitOps, or YAML (no plugin annotation) are labeled **External** — change them via RHACM / GitOps, not **Uninstall** here (the subscription would be recreated). **Uninstall** is offered for governance-backed installs that are **not** external (e.g. created from this plugin’s flow), understanding the OperatorPolicy may still recreate the Subscription until the policy is removed or changed; **Migrate to OperatorPolicy** for manual OLM installs (opt-in label `managed-operators-plugin.openshift.io/enroll-operator-policy=true`, then create a matching policy from **Install operators** or automation). When a Subscription has a pending **Manual** InstallPlan approval (`spec.approved: false`), the page offers an **Approve InstallPlan** action (merge-patch) so OLM can proceed.
- **Install operators** (`/multicloud/ecosystem/install-operators`): guided install flow aligned with OperatorPolicy and catalogs, with both a guided form and a **read/write YAML tab** when creating/editing OperatorPolicy. For GitOps-first teams, you can also **Generate YAML** (no apply) for ready-to-commit manifests.
- **Bulk install**: on **Install operators**, tick additional Ready clusters to create the same OperatorPolicy on each; failures are reported per cluster.
- **Minor-line auto-approve**: optional regex field on a policy created from this plugin (annotation `managed-operators-plugin.openshift.io/auto-approve-regex`). Saving it installs, on that cluster and through the MCE proxy, a small CronJob (namespace `managed-operators-auto-approve`) that adds the CSV of a matching pending InstallPlan (same installed major.minor only) to `spec.versions` and writes a `last-auto-approved` audit annotation. Only policies carrying the plugin-created annotation are handled, so Policies delivered by RHACM/GitOps are never modified. The field is enabled only with `upgradeApproval: Automatic` **and** a non-empty allowed-versions list (the controller approves upgrades only with `Automatic`, restricted to `spec.versions`; `Automatic` without versions approves everything, and `None` uses the manual **Approve InstallPlan** button). The user saving the policy needs rights to create a ClusterRole/ClusterRoleBinding on the target cluster.
- **Read-only mode** (`plugin.readOnly=true` in the Helm chart): full visibility of every installed operator, but no write action in the UI — Installed Operators hides approve / edit / uninstall / migrate, and **Install operators** offers only **Generate YAML** (nothing is applied, bulk install is hidden). The chart publishes the flag as `config.json` and rolls the pods when it changes. It is a UI-level mode: pair it with read-only RBAC for real enforcement. If the config cannot be read the plugin fails closed (read-only); a chart without `config.json` stays writable.
- **Fleet-scale loading (ACM Search)**: the **Overview** reads Subscriptions and their CSVs for all Ready clusters with two RHACM Search queries instead of one proxy round-trip per cluster. If Search is disabled, unreachable or still empty, the page falls back to the per-cluster MCE proxy and shows a notice recommending to enable the `search` component of the MultiClusterHub. Search does not index InstallPlan approval or annotations, so in this mode "upgrade pending" is the Subscription state `UpgradePending` and the plugin-created / External split is replaced by a **View** link (the full breakdown stays on **Installed Operators**). Search results follow the user's RBAC.
- **Large fleets in Installed Operators**: with more than 10 Ready clusters (or `?lazy=1`; `?lazy=0` disables it) the table is listed from ACM Search and clusters start collapsed; expanding one loads its InstallPlan, CSV and policy details (and actions) through the MCE proxy, so only the clusters you open are queried. With fewer clusters, or if Search is unavailable, every cluster is loaded as before (a few clusters at a time). The *plugin-created* and *External* filters need policy annotations Search does not index and always use the full load.
- **OpenShift 5 lifecycle columns**: for clusters whose `openshiftVersion` label is 5 or later, Installed Operators adds **Cluster compatibility**, **Support phase** and **Last updated**, and the Overview shows the same in an *Operator lifecycle* table. Compatibility and support phase come from the lifecycle metadata in the operator catalog, read through the **hub** console (`/api/olm/lifecycle/{catalogNamespace}/{catalog}/{package}`) with the console's matching rules (operator `major.minor`); *Last updated* is the CSV's `status.lastUpdateTime`. The console backend can only reach catalogs on its own cluster, so for managed clusters the data is that of the hub's catalog with the same name; a catalog that exists only on a managed cluster shows `-`, as do packages without lifecycle data. With more than 10 clusters listed from Search, the Overview table leaves *Last updated* empty.
- **Search and CSV export**: Installed Operators has a text box that filters by operator, package, CSV, namespace, cluster or policy name (several words must all match, case-insensitive); it is kept in `?q=` and combines with `?filter=` and `?cluster=`. **Export CSV** saves the rows currently shown (`installed-operators-YYYY-MM-DD.csv`), and the version alignment card exports one line per operator, version and cluster with its status (`aligned`, `not aligned`, `single cluster`) as `operator-alignment-YYYY-MM-DD.csv`, for audits and spreadsheets. Files are UTF-8 with BOM; cells that start with `=`, `+`, `-` or `@` get a leading quote so spreadsheets do not run them as formulas. In large-fleet (Search) mode, the CSV of Installed Operators has blank or `—` approval, upgrade and policy columns for clusters you have not expanded yet.
- **RBAC-aware actions**: before offering a write action the UI asks each cluster (SelfSubjectAccessReview through the same proxy, one cluster-wide review first and per-namespace reviews only when that is denied) whether the logged-in user may do it; Approve InstallPlan, Edit policy, Uninstall, Migrate, Install and bulk-install targets are disabled with an explanation when denied, and the auto-approve field is disabled without permission to create a ClusterRole. If the review itself fails the action stays enabled (the API server still enforces RBAC).

All three pages are registered in `console-extensions.json` (routes + **Ecosystem** nav). **Overview** is the first menu item and the natural entry point for the plugin; it ships with the same build as **Installed Operators** and **Install operators** once you deploy the plugin.

Under **Fleet Management → Ecosystem** (after **Infrastructure**), the console lists **Overview**, then **Installed Operators**, then **Install operators**.

## Screenshots

From the **Fleet Management → Ecosystem** menu in the ACM console.

### Overview

Dashboard with **ChartDonut** cards (CSV phase, upgrades, governance, policy reference), center totals, legends, and summary counts per cluster.

![Managed operators overview: donut charts and summary cards](docs/images/overview.png)

### Managed cluster operators (Installed Operators)

OLM subscriptions per cluster, CSV phase, OperatorPolicy reference (with **External** when not created from this plugin).

![Managed cluster operators: table with namespaces, subscriptions, OperatorPolicy, CSV](docs/images/installed-operators.png)


### Install operators

Choose a Ready cluster, filter **PackageManifests**, then **Install via OperatorPolicy** or edit an existing policy.

![Install operators: cluster selector and catalog filters](docs/images/install-operators.png)

### Generate YAML (GitOps-first)

Generate an OperatorPolicy manifest without applying it to the cluster.

![Generate YAML: OperatorPolicy modal YAML tab](docs/images/generate-yaml.png)

### Create OperatorPolicy

Modal to name the policy, namespaces, channel, and related OLM fields before create.

![Create OperatorPolicy modal for a package](docs/images/create-operatorpolicy.png)

## Kubernetes APIs and MCE proxy

Calls use `consoleFetchJSON` from the dynamic plugin SDK (and `fleetK8sCreate` from `@stolostron/multicluster-sdk` for access reviews). Cluster API paths are built with `clusterApiPath()` in `src/utils/clusterApi.ts`:

- **Hub (current session)** — special key `__hub_direct__`: the API path is used as-is (e.g. `/apis/...` against the console session you are logged into).
- **Managed cluster** — same Kubernetes API path, prefixed with the **MCE console proxy** to the spoke:

  ```text
  /api/proxy/plugin/mce/console/multicloud/managedclusterproxy/{managedClusterName}{path}
  ```

  Example to list OLM catalog data on cluster `prod-west-1`:

  ```text
  /api/proxy/plugin/mce/console/multicloud/managedclusterproxy/prod-west-1/apis/packages.operators.coreos.com/v1/packagemanifests
  ```

  The cluster name is passed through `encodeURIComponent` when needed for URL safety.

### Resources and verbs (summary)

| API group | Resource | Role in the plugin |
|-----------|----------|-------------------|
| `packages.operators.coreos.com/v1` | `PackageManifest` (list) | **Install operators**: available operators from the OLM catalog on the selected cluster (same idea as `oc get packagemanifest`). |
| `operators.coreos.com/v1alpha1` | `CatalogSource` (`openshift-marketplace`) | Catalog filters / context on **Install operators** and where needed on **Installed Operators**. |
| `operators.coreos.com/v1alpha1` | `Subscription` (cluster-wide list) | **Installed Operators**: what is installed; **DELETE** Subscription to uninstall. |
| `operators.coreos.com/v1alpha1` | `InstallPlan` (list) | **Installed Operators**: pending upgrades, manual approval, plan phase. |
| `operators.coreos.com/v1alpha1` | `ClusterServiceVersion` (by namespace/name) | **Installed Operators**: CSV phase and version for the subscription. |
| `policy.open-cluster-management.io/v1beta1` | `OperatorPolicy` (list, GET, POST, PUT) | **Install operators** and edits from **Installed Operators**: governance policy on the cluster (namespaced paths). |

`ManagedCluster` (`cluster.open-cluster-management.io/v1`) is watched on the **hub** via the console client (`useK8sWatchResource`) to determine which clusters are selectable and **Available**.

## Requirements

- **OpenShift** with the console and dynamic plugins enabled (developed and tested on console 4.22 / RHACM 2.17; the plugin declares no minimum version, so older releases are untested).
- **RHACM / MCE** with the ACM perspective in the console (the plugin registers with `perspective: "acm"`). Managed-cluster data goes through the MCE `managedclusterproxy`.
- On each **managed cluster**: OLM (`operators.coreos.com`, `packages.operators.coreos.com`) and the `OperatorPolicy` API (`policy.open-cluster-management.io/v1beta1`, served by the RHACM config-policy-controller).
- **To install the chart**: cluster-admin (the chart creates a ClusterRole/ClusterRoleBinding and a Job that patches `consoles.operator.openshift.io/cluster`), plus `helm` 3 and `oc`.
- **For users of the plugin**: permissions to read Subscription, CSV, InstallPlan, CatalogSource, PackageManifest and OperatorPolicy, and to use the proxy APIs toward managed clusters. See the table in [Kubernetes APIs and MCE proxy](#kubernetes-apis-and-mce-proxy).

## Troubleshooting

### Slow loading or missing managed-cluster data (MCE proxy)

If **Installed Operators** / **Overview** is **slow to load** (long "stalled" requests) or does not load managed-cluster data at all, the **MCE console proxy** can be the bottleneck.

In that case, restarting the `console-mce-console` pod in the `multicluster-engine` namespace often helps.

- Console link (example pod):
  - [`console-mce-console` pod](https://console-openshift-console.apps.homelab.filice.eu/k8s/ns/multicluster-engine/pods/console-mce-console-64c5bcd85b-dnr98)
- CLI:

  ```bash
  oc delete pod -n multicluster-engine -l app=console-mce-console
  # or delete a specific pod:
  oc delete pod -n multicluster-engine console-mce-console-64c5bcd85b-dnr98
  ```

## UI / PatternFly

The console and this plugin use **PatternFly 6**. Use **`pf-v6-u-*` utility classes** (not `pf-v5-u-*`) so spacing and colors match the host console. For wide data tables, prefer **`OuterScrollContainer`** / **`InnerScrollContainer`** from `@patternfly/react-table` and set **`gridBreakPoint=""`** on **`Table`** to avoid responsive “stacked card” layout breaking the ACM page shell.

## Local development

Prerequisites: **Node.js** (see Dockerfile, e.g. 22), **Yarn** (this repo uses Yarn 4 via `packageManager`; enable **Corepack**: `corepack enable`).

```bash
yarn install --immutable
```

- **Watch build** for the plugin (webpack dev server on port **9001**):

  ```bash
  yarn start
  ```

- **Local OpenShift Console** connected to a cluster (`oc` configured with a token):

  ```bash
  yarn start-console
  ```

  The script runs the console in a container and expects the plugin from `yarn start` (see `start-console.sh` for `CONSOLE_PORT` and console image variables).

- **Local console with the plugin pages** (stock OKD/OpenShift console in a container, no ACM perspective): run `yarn start-local` (dev server on 9001 serving the manifest without `perspective: "acm"`), then `yarn start-console`. The MCE proxy (`/api/proxy/plugin/mce/...`) does not exist in a plain console; to see real data, run a small forwarder to your cluster API and pass it to the console container via `BRIDGE_PLUGIN_PROXY` (`{"services":[{"consoleAPIPath":"/api/proxy/plugin/mce/console/","endpoint":"http://host.containers.internal:9100","authorize":false}]}`).

- **Production build** (output in `dist/`):

  ```bash
  yarn build
  ```

- **Lint**:

  ```bash
  yarn lint
  ```

- **Unit tests** (no cluster needed; Node's built-in runner): they cover the drill-down filters, the read-only config (including the Helm output) and run the real auto-approve shell script against a fake `oc` (match, mismatch, major jump, non-plugin policies, `None`, `Automatic` without versions):

  ```bash
  yarn test-unit
  ```

- **End-to-end (Cypress)** — needs a reachable console and `BRIDGE_BASE_ADDRESS` plus either `BRIDGE_KUBEADMIN_PASSWORD` or, for another user (e.g. htpasswd), `BRIDGE_USERNAME` / `BRIDGE_PASSWORD` and optionally `BRIDGE_IDP` (the identity provider name on the login page). The spec installs and later uninstalls the Helm chart **only** when `CYPRESS_PLUGIN_TEMPLATE_PULL_SPEC` is set (CI); otherwise it assumes the plugin is already deployed and never touches it. `yarn test-cypress-deployed` forces that mode.

  ```bash
  yarn test-cypress
  # or
  yarn test-cypress-headless
  ```

## Install

The chart is `charts/openshift-console-plugin/`. There are two ways to get the image: let **OpenShift build it** from this repository (no external registry needed), or **build and push it yourself**.

### Option A — build on the cluster (BuildConfig)

Set `build.enabled=true`. The chart creates an `ImageStream` and a `BuildConfig` (Docker strategy, source: this repository) and the Deployment uses the image built in the cluster's internal registry. `plugin.image` is ignored in this mode.

```bash
git clone https://github.com/albertofilice/managed-operators-plugin.git
cd managed-operators-plugin

helm upgrade -i managed-operators-plugin charts/openshift-console-plugin \
  -n managed-operators-plugin --create-namespace \
  --set build.enabled=true
```

The first build starts automatically; the pods become ready once it has pushed the image (a few minutes):

```bash
oc logs -f bc/managed-operators-plugin -n managed-operators-plugin
```

Useful values (all under `build.`, see `values.yaml`):

| Value | Default | Meaning |
|---|---|---|
| `source.uri` | this repository | Git URL to build from (point it at your fork if you need to) |
| `source.ref` | `main` | Branch, tag or commit to build |
| `source.secretName` | `""` | Secret for a private repository |
| `outputTag` | `latest` | ImageStream tag the image is pushed to |
| `resources` | 100m CPU / 1Gi request, 4Gi memory limit | Build pod resources (raise the request on larger clusters, the `yarn build` step needs memory) |

Rebuild after a change (or after changing `source.ref`): `oc start-build managed-operators-plugin -n managed-operators-plugin`. The Deployment has an image trigger, so pods roll when a new image lands in the tag. Notes: the build needs to reach the Git host and `registry.access.redhat.com` (and the npm registry for `yarn install`); the Dockerfile builds `linux/amd64`.

### Option B — build and push the image yourself

The `Dockerfile` runs `yarn install` and `yarn build` in a Node stage and copies `dist/` into an **nginx** image (static files on port 9443 with TLS via the chart). Use **`linux/amd64`** when building on Apple Silicon so the image runs on typical OpenShift nodes. Replace the image name with your registry and tag (example: `quay.io/YOUR_ORG/managed-operators-plugin:v1.1.0`).

```bash
export IMAGE=quay.io/YOUR_ORG/managed-operators-plugin:v1.1.0
podman build --platform linux/amd64 -t "$IMAGE" .
podman push "$IMAGE"   # podman login <registry> first; docker works the same way
```

Install or upgrade with `--set`:

```bash
helm upgrade -i managed-operators-plugin charts/openshift-console-plugin \
  -n managed-operators-plugin --create-namespace \
  --set plugin.image="$IMAGE"
```

or with a values file — copy `helm-values.example.yaml`, set `plugin.image`, then:

```bash
helm upgrade -i managed-operators-plugin charts/openshift-console-plugin \
  -n managed-operators-plugin --create-namespace \
  -f helm-values.example.yaml
```

### Optional: read-only install

Add `--set plugin.readOnly=true` to either option (see **Read-only mode** under Features). Pair it with read-only RBAC for real enforcement.

### Verify

```bash
oc get pods -n managed-operators-plugin                                   # Running 1/1
oc get consoleplugin managed-operators-plugin                             # exists
oc get consoles.operator.openshift.io cluster -o jsonpath='{.spec.plugins}'   # contains managed-operators-plugin
```

The post-install Job adds the plugin to the `Console` spec (disable it with `plugin.jobs.patchConsoles.enabled=false` if you manage the Console with GitOps and add the plugin name yourself). The console then shows a "refresh the web console" message; after a reload the pages are under **Fleet Management → Ecosystem** in the ACM perspective: **Overview**, **Installed Operators**, **Install operators**.

### Uninstall

```bash
helm uninstall managed-operators-plugin -n managed-operators-plugin

# the chart's Job only adds the plugin to the Console; remove it explicitly
PLUGINS=$(oc get consoles.operator.openshift.io cluster -o json | jq -c '.spec.plugins - ["managed-operators-plugin"]')
oc patch consoles.operator.openshift.io cluster --type=merge -p "{\"spec\":{\"plugins\":$PLUGINS}}"
```

If you used the **auto-approve regex**, the plugin also created resources on each managed cluster that `helm uninstall` does not touch. Remove them there (or through the proxy):

```bash
oc delete namespace managed-operators-auto-approve
oc delete clusterrole managed-operators-auto-approve
oc delete clusterrolebinding managed-operators-auto-approve
```

OperatorPolicies created from the plugin are not removed either; delete them if you no longer want them enforced.

## Roadmap / next features

Planned and under consideration. Contributions and design discussion are welcome via issues.

### OLM v1 (`ClusterExtension`) support

The plugin only handles **OLM Classic** (`Subscription`, `CSV`, `InstallPlan`) and **OperatorPolicy**. Operators installed with OLM v1 are **not listed**, and the OpenShift 5.0 console does not show them in its Software Catalog or Installed Operators pages either.

**What differs** (OCP 5.0 [OLM v1 docs](https://docs.redhat.com/en/documentation/openshift_container_platform/5.0/extend-explore_cluster_extension_capabilities_con), plus a test install of `file-integrity-operator` on a 5.0.6 lab):

- One cluster-scoped `ClusterExtension` per operator. No Subscription, InstallPlan, OperatorGroup or CSV. Installed bundle and version are in `status.install.bundle`; health in the `Installed` / `Progressing` / `*Deprecated` conditions.
- Installed with the Operator Controller's own cluster-admin service account (`spec.serviceAccount` is deprecated and ignored), so write access to `ClusterExtension` is effectively cluster-admin ([permissions](https://docs.redhat.com/en/documentation/openshift_container_platform/5.0/extend-olmv1_cluster_extension_permissions)).
- No approval step: it updates within the requested channels and version range; major upgrades and rollbacks must be forced ([updates](https://docs.redhat.com/en/documentation/openshift_container_platform/5.0/extend-update_and_rollback_cluster_extensions_with_olmv1_con)).
- ACM Search indexes `ClusterExtension`s with name, cluster and creation time only: no package, version or status.
- `OperatorPolicy` cannot manage them (its spec only has `subscription`).

**Not every operator can be installed this way** ([supported extensions](https://docs.redhat.com/en/documentation/openshift_container_platform/5.0/extend-check_cluster_extension_support_con)): `registry+v1` bundles with the `AllNamespaces` install mode (watching a single namespace is Technology Preview), no dependencies declared in the file-based catalog; webhooks are supported. OLM Classic therefore stays, and the plugin has to handle both.

**To do, in order:**

1. **Show them (read-only).** Rows marked *OLM v1* in Installed Operators and in the Overview (version alignment, lifecycle): package, version, status, deprecation, compatibility and support phase. Find the clusters with Search, then read each extension through the MCE proxy; needs `list clusterextensions` (cluster scope). Lifecycle data works through the same endpoint, but the `ClusterCatalog` name (`openshift-redhat-operators`) must be mapped to the `CatalogSource` name (`redhat-operators`).
2. **Install and delete.** A second path on the Install page that creates the Namespace and `ClusterExtension` (channels, version range, `upgradeConstraintPolicy`, optional `deploymentConfig`), with Generate YAML. Only offer packages that qualify. **Package list:** no `opm` and no backend needed (the [docs](https://docs.redhat.com/en/documentation/openshift_container_platform/5.0/extend-olmv1_finding_operators_to_install) use `opm render`): catalogd serves the whole catalog over HTTP at `/catalogs/{clusterCatalog}/api/v1/all`, reachable through the API service proxy (`/api/v1/namespaces/openshift-catalogd/services/https:catalogd-service:443/proxy/…`) and therefore through the MCE proxy. Measured on 5.0.6 from the browser: 72 MB (about 8 MB compressed), 2–3 s for `openshift-redhat-operators`; 101 of 139 packages have a bundle with `AllNamespaces` and no dependencies. Needs `get services/proxy` in `openshift-catalogd`; parse it incrementally and cache it, loading only when the v1 install view opens. Not tried on a managed cluster other than the hub. The console's own `/api/olm/catalog-items/` and `/api/olm/catalogd/metas/` only work with Tech Preview enabled.
3. **Fleet governance.** Replace the OperatorPolicy workflow for v1: check whether an ACM `Policy` with a `ConfigurationPolicy` enforcing the Namespace and `ClusterExtension` is enough (compliance from its conditions, inform/enforce, placement).
4. **Updates.** Editing version or channels, forced upgrades and rollbacks; what "upgrade pending" means without InstallPlans (the auto-approve CronJob does not apply).
5. **Classic to v1.** How, and whether, to move a package from a Subscription to a `ClusterExtension`, and how to avoid the same package managed by both.

### Other ideas

- **Stronger testing and docs** — Expand **Cypress** coverage for Overview and policy flows; document **RBAC** matrices and proxy requirements for managed clusters.
- **`@stolostron/multicluster-sdk`** — Adopted (0.10.5, works with ACM >= 2.15 / OCP >= 4.19). Access reviews (`SelfSubjectAccessReview`) are sent with `fleetK8sCreate`, which uses the same MCE `managedclusterproxy` as the rest of the plugin. Trade-off: the SDK is non-tree-shakeable CommonJS and grows the plugin bundle from ~1.1 MB to ~6 MB, and it needs `classnames` declared by hand. Other calls still use `consoleFetchJSON` and the Search endpoint directly; they can move to the SDK gradually. SDK 1.x needs RHACM >= 5.0, dynamic-plugin-sdk >= 4.22 and react-router 7.
- **More locales** — Additional language packs beyond `en` once strings stabilize.

## Repository layout (summary)

| Path | Contents |
|------|----------|
| `src/components/` | React pages exposed by the plugin (`MyCustomPage`, `InstallOperatorsPage`, …) |
| `src/hooks/` | Subscription/CSV/catalog/policy fetching |
| `console-extensions.json` | ACM routes and navigation |
| `locales/en/` | i18n strings (`plugin__managed-operators-plugin`) |
| `charts/openshift-console-plugin/` | Helm chart |
| `integration-tests/` | Cypress |

## License

Apache-2.0 (see `package.json`).
