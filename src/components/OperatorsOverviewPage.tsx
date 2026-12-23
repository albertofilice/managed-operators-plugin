import '../i18n/registerPluginLocales';
import * as React from 'react';
import {
  DocumentTitle,
  useK8sWatchResource,
  K8sResourceCommon,
} from '@openshift-console/dynamic-plugin-sdk';
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardTitle,
  Checkbox,
  Grid,
  GridItem,
  Label,
  Spinner,
  Title,
} from '@patternfly/react-core';
import { ChartDonut, ChartThemeColor } from '@patternfly/react-charts';
import { Table, Tbody, Td, Th, Thead, Tr } from '@patternfly/react-table';
import { useTranslation } from 'react-i18next';
import {
  useManagedClusterSubscriptions,
  type OperatorRow,
} from '../hooks/useManagedClusterSubscriptions';
import { usePluginPolicyEditableMap } from '../hooks/usePluginPolicyEditableMap';
import { useSearchOperatorRows } from '../hooks/useSearchOperatorRows';
import { installedOperatorsHref, type OverviewFilter } from '../utils/overviewFilters';
import { computeVersionAlignment } from '../utils/versionAlignment';
import { LifecycleCard } from './LifecycleCard';
import { clusterVersions, openShift5Clusters } from '../utils/clusterVersions';
import { csvFilename, downloadCsv } from '../utils/csv';
import { alignmentCsv } from '../utils/exportCsv';

type ManagedClusterKind = K8sResourceCommon & {
  apiVersion: 'cluster.open-cluster-management.io/v1';
  kind: 'ManagedCluster';
  metadata?: { name?: string; labels?: Record<string, string> };
  status?: { conditions?: Array<{ type: string; status: string }> };
};

const managedClusterWatch = {
  groupVersionKind: {
    group: 'cluster.open-cluster-management.io',
    version: 'v1',
    kind: 'ManagedCluster',
  },
  isList: true,
  namespaced: false,
} as const;

function clusterReady(mc: ManagedClusterKind): boolean {
  const conditions = mc.status?.conditions ?? [];
  const avail = conditions.find((c) => c.type === 'ManagedClusterConditionAvailable');
  return avail?.status === 'True';
}

function groupRowsByCluster(rows: OperatorRow[]): Map<string, OperatorRow[]> {
  const m = new Map<string, OperatorRow[]>();
  for (const r of rows) {
    const list = m.get(r.clusterDisplayName) ?? [];
    list.push(r);
    m.set(r.clusterDisplayName, list);
  }
  return m;
}

const CHART_WIDTH = 280;
const CHART_HEIGHT = 260;
const CHART_PAD = { bottom: 78, left: 16, right: 16, top: 16 };

function OverviewDonut({
  title,
  ariaTitle,
  ariaDesc,
  data,
  noDataLabel,
  centerSubtitle,
}: {
  title: string;
  ariaTitle: string;
  ariaDesc: string;
  data: { x: string; y: number; filter?: OverviewFilter }[];
  noDataLabel: string;
  centerSubtitle: string;
}) {
  const hasData = data.some((d) => d.y > 0);
  const chartData = hasData ? data : [{ x: noDataLabel, y: 1 }];
  const total = hasData ? data.reduce((sum, d) => sum + d.y, 0) : 0;
  const legendData = hasData
    ? data.map((d) => ({ name: `${d.x}: ${d.y}` }))
    : [{ name: `${noDataLabel}: 0` }];

  return (
    <Card className="managed-operators-plugin__overview-card" isCompact>
      <CardTitle>{title}</CardTitle>
      <CardBody className="pf-v6-u-display-flex pf-v6-u-justify-content-center">
        <ChartDonut
          allowTooltip
          ariaDesc={ariaDesc}
          ariaTitle={ariaTitle}
          constrainToVisibleArea
          data={chartData}
          height={CHART_HEIGHT}
          labels={({ datum }) => `${datum.x}: ${datum.y}`}
          legendData={legendData}
          legendOrientation="horizontal"
          legendPosition="bottom"
          name={title}
          padding={CHART_PAD}
          subTitle={centerSubtitle}
          themeColor={ChartThemeColor.multiOrdered}
          title={String(total)}
          width={CHART_WIDTH}
        />
      </CardBody>
      {hasData && data.some((d) => d.filter) && (
        <CardBody className="pf-v6-u-pt-0">
          {data
            .filter((d) => d.filter)
            .map((d) => (
              <div key={d.x} className="pf-v6-u-display-flex pf-v6-u-justify-content-space-between">
                <span>{d.x}</span>
                <Button
                  variant="link"
                  isInline
                  component="a"
                  href={installedOperatorsHref(d.filter)}
                  isDisabled={d.y === 0}
                >
                  {d.y}
                </Button>
              </div>
            ))}
        </CardBody>
      )}
    </Card>
  );
}

export function OperatorsOverviewPage(): React.ReactElement {
  const { t } = useTranslation('plugin__managed-operators-plugin');
  const [clusters, clustersLoaded, clustersError] =
    useK8sWatchResource<ManagedClusterKind[]>(managedClusterWatch);

  const clusterNames = React.useMemo(() => {
    const list = Array.isArray(clusters) ? clusters : [];
    return list
      .filter(clusterReady)
      .map((c) => c.metadata?.name)
      .filter(Boolean) as string[];
  }, [clusters]);

  // ACM Search answers for all clusters at once. Without it (component disabled, unreachable, or
  // still empty) we fall back to listing each cluster through the MCE proxy.
  const searchEnabled = clustersLoaded && clusterNames.length > 0;
  const searchState = useSearchOperatorRows(clusterNames, searchEnabled);
  const viaProxy = clustersLoaded && (!searchEnabled || searchState.unavailable);
  const proxyState = useManagedClusterSubscriptions(clusterNames, 0, viaProxy);
  const rows = viaProxy ? proxyState.rows : searchState.rows;
  const subsLoaded = viaProxy ? proxyState.loaded : searchState.loaded;
  const subsError = viaProxy ? proxyState.error : undefined;
  const viaSearch = searchEnabled && !viaProxy;
  const {
    loading: pluginMetaLoading,
    canEditPlugin,
    isExternalGovernancePolicy,
  } = usePluginPolicyEditableMap(viaSearch ? [] : rows);

  const loaded = clustersLoaded && subsLoaded;
  const loadError = clustersError ?? subsError;

  const stats = React.useMemo(() => {
    const total = rows.length;
    const csvOk = rows.filter((r) => r.csvSucceeded).length;
    const csvOther = total - csvOk;
    const upgradePending = rows.filter((r) => Boolean(r.upgradePending)).length;
    const upgradeIdle = total - upgradePending;
    const gov = rows.filter((r) => r.policyGovernanceManaged).length;
    const standalone = total - gov;
    const withRef = rows.filter((r) => r.operatorPolicyRef).length;
    const withoutRef = total - withRef;
    const external = rows.filter(
      (r) => r.operatorPolicyRef && isExternalGovernancePolicy(r),
    ).length;
    const pluginManaged = rows.filter((r) => canEditPlugin(r)).length;
    return {
      total,
      csvOk,
      csvOther,
      upgradePending,
      upgradeIdle,
      gov,
      standalone,
      withRef,
      withoutRef,
      external,
      pluginManaged,
    };
  }, [rows, canEditPlugin, isExternalGovernancePolicy]);

  const versions = React.useMemo(() => clusterVersions(clusters), [clusters]);
  const lifecycleRows = React.useMemo(() => {
    const ocp5 = openShift5Clusters(versions);
    return rows.filter((r) => ocp5.has(r.clusterKey));
  }, [rows, versions]);

  const alignment = React.useMemo(() => computeVersionAlignment(rows), [rows]);
  const [showAligned, setShowAligned] = React.useState(false);
  const alignmentRows = showAligned
    ? alignment.comparable
    : alignment.comparable.filter((o) => !o.aligned);

  const byCluster = React.useMemo(() => groupRowsByCluster(rows), [rows]);
  const clusterKeys = React.useMemo(() => [...byCluster.keys()].sort(), [byCluster]);

  const overviewRowClass =
    'pf-v6-u-display-flex pf-v6-u-justify-content-space-between pf-v6-u-align-items-center pf-v6-u-py-sm';

  return (
    <div data-test="managed-operators-overview">
      <DocumentTitle>{t('overview_document_title')}</DocumentTitle>
      <div className="pf-v6-u-px-lg pf-v6-u-pt-lg pf-v6-u-pb-sm">
        <Title headingLevel="h1">{t('overview_heading')}</Title>
        <p className="pf-v6-u-mt-sm pf-v6-u-text-color-subtle">{t('overview_intro')}</p>
        <div className="pf-v6-u-mt-md">
          <Button
            variant="link"
            isInline
            component="a"
            href="/multicloud/ecosystem/installed-operators"
          >
            {t('Installed Operators')}
          </Button>
          <span className="pf-v6-u-mx-sm pf-v6-u-text-color-subtle">·</span>
          <Button
            variant="link"
            isInline
            component="a"
            href="/multicloud/ecosystem/install-operators"
          >
            {t('Install operators')}
          </Button>
        </div>
      </div>

      <div className="pf-v6-u-px-lg pf-v6-u-pb-lg">
        {!loaded && (
          <div className="pf-v6-u-text-align-center pf-v6-u-p-xl">
            <Spinner aria-label={t('overview_spinner_aria')} />
          </div>
        )}

        {loaded && searchState.unavailable && (
          <Alert
            className="pf-v6-u-mb-md"
            variant="info"
            isInline
            title={t('overview_search_fallback_title')}
          >
            {t('overview_search_fallback_body')}
          </Alert>
        )}

        {loadError && (
          <Card className="managed-operators-plugin__overview-card">
            <CardBody>{t('overview_load_error', { error: String(loadError) })}</CardBody>
          </Card>
        )}

        {loaded && (
          <>
            <Grid hasGutter className="pf-v6-u-mb-lg">
              <GridItem md={12} lg={6} xl={3}>
                <OverviewDonut
                  title={t('overview_chart_csv_title')}
                  ariaTitle={t('overview_chart_csv_aria_title')}
                  ariaDesc={t('overview_chart_csv_aria_desc')}
                  centerSubtitle={t('overview_chart_center_subtitle')}
                  noDataLabel={t('overview_chart_no_data')}
                  data={[
                    {
                      x: t('overview_chart_csv_succeeded'),
                      y: stats.csvOk,
                      filter: 'csv_succeeded',
                    },
                    { x: t('overview_chart_csv_other'), y: stats.csvOther, filter: 'csv_other' },
                  ]}
                />
              </GridItem>
              <GridItem md={12} lg={6} xl={3}>
                <OverviewDonut
                  title={t('overview_chart_upgrade_title')}
                  ariaTitle={t('overview_chart_upgrade_aria_title')}
                  ariaDesc={t('overview_chart_upgrade_aria_desc')}
                  centerSubtitle={t('overview_chart_center_subtitle')}
                  noDataLabel={t('overview_chart_no_data')}
                  data={[
                    {
                      x: t('overview_chart_upgrade_pending'),
                      y: stats.upgradePending,
                      filter: 'upgrade_pending',
                    },
                    {
                      x: t('overview_chart_upgrade_none'),
                      y: stats.upgradeIdle,
                      filter: 'upgrade_none',
                    },
                  ]}
                />
              </GridItem>
              <GridItem md={12} lg={6} xl={3}>
                <OverviewDonut
                  title={t('overview_chart_gov_title')}
                  ariaTitle={t('overview_chart_gov_aria_title')}
                  ariaDesc={t('overview_chart_gov_aria_desc')}
                  centerSubtitle={t('overview_chart_center_subtitle')}
                  noDataLabel={t('overview_chart_no_data')}
                  data={[
                    { x: t('overview_chart_gov_policy'), y: stats.gov, filter: 'governed' },
                    {
                      x: t('overview_chart_gov_standalone'),
                      y: stats.standalone,
                      filter: 'standalone',
                    },
                  ]}
                />
              </GridItem>
              <GridItem md={12} lg={6} xl={3}>
                <OverviewDonut
                  title={t('overview_chart_ref_title')}
                  ariaTitle={t('overview_chart_ref_aria_title')}
                  ariaDesc={t('overview_chart_ref_aria_desc')}
                  centerSubtitle={t('overview_chart_center_subtitle')}
                  noDataLabel={t('overview_chart_no_data')}
                  data={[
                    { x: t('overview_chart_ref_with'), y: stats.withRef, filter: 'policy_ref' },
                    {
                      x: t('overview_chart_ref_without'),
                      y: stats.withoutRef,
                      filter: 'no_policy_ref',
                    },
                  ]}
                />
              </GridItem>
            </Grid>

            <Card className="managed-operators-plugin__overview-card pf-v6-u-mb-lg" isCompact>
              <CardTitle>{t('overview_alignment_title')}</CardTitle>
              <CardBody>
                <div className="pf-v6-u-display-flex pf-v6-u-justify-content-space-between pf-v6-u-align-items-center pf-v6-u-flex-wrap">
                  <span data-test="alignment-summary">
                    {t('overview_alignment_summary', {
                      aligned: alignment.aligned,
                      misaligned: alignment.misaligned,
                      single: alignment.singleCluster,
                    })}
                  </span>
                  <span className="pf-v6-u-display-flex pf-v6-u-align-items-center pf-v6-u-column-gap-md">
                    <Button
                      variant="secondary"
                      size="sm"
                      data-test="alignment-export-csv"
                      isDisabled={alignment.comparable.length + alignment.singleCluster === 0}
                      onClick={() =>
                        downloadCsv(csvFilename('operator-alignment'), alignmentCsv(alignment))
                      }
                    >
                      {t('export_csv')}
                    </Button>
                    <Checkbox
                      id="alignment-show-aligned"
                      label={t('overview_alignment_show_aligned')}
                      isChecked={showAligned}
                      onChange={(_e, checked) => setShowAligned(checked)}
                    />
                  </span>
                </div>
              </CardBody>
              <CardBody>
                {alignment.comparable.length === 0 ? (
                  <span className="pf-v6-u-text-color-subtle">{t('overview_alignment_none')}</span>
                ) : alignmentRows.length === 0 ? (
                  <span className="pf-v6-u-text-color-subtle">
                    {t('overview_alignment_all_aligned')}
                  </span>
                ) : (
                  <Table
                    aria-label={t('overview_alignment_table_aria')}
                    variant="compact"
                    data-test="alignment-table"
                  >
                    <Thead>
                      <Tr>
                        <Th>{t('overview_alignment_col_operator')}</Th>
                        <Th>{t('overview_alignment_col_versions')}</Th>
                      </Tr>
                    </Thead>
                    <Tbody>
                      {alignmentRows.map((o) => (
                        <Tr key={o.operator}>
                          <Td dataLabel={t('overview_alignment_col_operator')}>
                            {o.operator}{' '}
                            <Label color={o.aligned ? 'green' : 'orange'} isCompact>
                              {o.aligned
                                ? t('overview_alignment_status_aligned')
                                : t('overview_alignment_status_misaligned')}
                            </Label>
                          </Td>
                          <Td dataLabel={t('overview_alignment_col_versions')}>
                            {o.versions.map((v) => (
                              <div key={v.version}>
                                <strong>{v.version}</strong> ({v.clusters.join(', ')})
                              </div>
                            ))}
                          </Td>
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>
                )}
              </CardBody>
            </Card>

            <LifecycleCard rows={lifecycleRows} versions={versions} viaSearch={viaSearch} />

            <Grid hasGutter>
              <GridItem md={12} lg={6}>
                <Card className="managed-operators-plugin__overview-card" isCompact>
                  <CardTitle>{t('overview_summary_title')}</CardTitle>
                  <CardBody>
                    <div className={overviewRowClass}>
                      <span>{t('overview_ready_clusters')}</span>
                      <Button
                        variant="link"
                        isInline
                        component="a"
                        href="/multicloud/ecosystem/installed-operators"
                        className="pf-v6-u-font-size-md pf-v6-u-font-weight-bold"
                      >
                        {clusterNames.length}
                      </Button>
                    </div>
                    <div className={overviewRowClass}>
                      <span>{t('overview_subscriptions_rows')}</span>
                      <Button
                        variant="link"
                        isInline
                        component="a"
                        href={installedOperatorsHref()}
                        className="pf-v6-u-font-size-md pf-v6-u-font-weight-bold"
                      >
                        {stats.total}
                      </Button>
                    </div>
                    <div className={overviewRowClass}>
                      <span>{t('overview_policy_external')}</span>
                      {pluginMetaLoading ? (
                        <span className="pf-v6-u-text-color-subtle">
                          {t('overview_loading_ellipsis')}
                        </span>
                      ) : (
                        <Button
                          variant="link"
                          isInline
                          component="a"
                          href={installedOperatorsHref('external')}
                          className="pf-v6-u-font-size-md pf-v6-u-font-weight-bold"
                        >
                          {viaSearch ? t('overview_view_details') : stats.external}
                        </Button>
                      )}
                    </div>
                    <div className={overviewRowClass}>
                      <span>{t('overview_policy_plugin')}</span>
                      {pluginMetaLoading ? (
                        <span className="pf-v6-u-text-color-subtle">
                          {t('overview_loading_ellipsis')}
                        </span>
                      ) : (
                        <Button
                          variant="link"
                          isInline
                          component="a"
                          href={installedOperatorsHref('plugin')}
                          className="pf-v6-u-font-size-md pf-v6-u-font-weight-bold"
                        >
                          {viaSearch ? t('overview_view_details') : stats.pluginManaged}
                        </Button>
                      )}
                    </div>
                  </CardBody>
                </Card>
              </GridItem>
              <GridItem md={12} lg={6}>
                <Card className="managed-operators-plugin__overview-card" isCompact>
                  <CardTitle>{t('overview_per_cluster_title')}</CardTitle>
                  <CardBody>
                    {clusterKeys.length === 0 ? (
                      <span className="pf-v6-u-text-color-subtle">
                        {t('overview_no_subscription_rows')}
                      </span>
                    ) : (
                      <div>
                        {clusterKeys.map((name) => {
                          const clusterKey =
                            name === 'Hub (current session)' ? '__hub_direct__' : name;
                          const count = (byCluster.get(name) ?? []).length;
                          return (
                            <div key={name} className={overviewRowClass}>
                              <span className="pf-v6-u-truncate">{name}</span>
                              <Button
                                variant="link"
                                isInline
                                component="a"
                                href={`/multicloud/ecosystem/installed-operators?cluster=${encodeURIComponent(
                                  clusterKey,
                                )}`}
                                className="pf-v6-u-font-size-md pf-v6-u-font-weight-bold"
                              >
                                {count}
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardBody>
                </Card>
              </GridItem>
            </Grid>
          </>
        )}
      </div>
    </div>
  );
}

export default OperatorsOverviewPage;
