import * as React from 'react';
import { Card, CardBody, CardTitle } from '@patternfly/react-core';
import { Table, Tbody, Td, Th, Thead, Tr } from '@patternfly/react-table';
import { useTranslation } from 'react-i18next';
import { useClusterDetail } from '../hooks/useClusterDetail';
import { useLifecycle } from '../hooks/useLifecycle';
import type { OperatorRow } from '../hooks/useManagedClusterSubscriptions';
import { LAZY_CLUSTER_THRESHOLD, mergeClusterRows } from '../utils/searchRows';
import { CompatibilityCell, LastUpdatedCell, SupportPhaseCell } from './LifecycleCells';

/**
 * Overview table of the operators on OpenShift 5 clusters. Renders nothing when there is none.
 * Search rows carry no "last updated": it is loaded per cluster, only while there are few of them.
 */
export function LifecycleCard({
  rows,
  versions,
  viaSearch,
}: {
  rows: OperatorRow[];
  versions: Record<string, string>;
  viaSearch: boolean;
}) {
  const { t } = useTranslation('plugin__managed-operators-plugin');
  const clusterKeys = React.useMemo(
    () => [...new Set(rows.map((r) => r.clusterKey))].sort(),
    [rows],
  );
  const loadDetail = viaSearch && clusterKeys.length <= LAZY_CLUSTER_THRESHOLD;
  const { detail, load } = useClusterDetail(loadDetail, 0);
  React.useEffect(() => {
    if (loadDetail) clusterKeys.forEach(load);
  }, [loadDetail, clusterKeys, load]);

  const shown = React.useMemo(
    () =>
      [...mergeClusterRows(rows, detail)].sort(
        (a, b) =>
          a.clusterDisplayName.localeCompare(b.clusterDisplayName) || a.name.localeCompare(b.name),
      ),
    [rows, detail],
  );
  const { lifecycleOf } = useLifecycle(shown);

  if (shown.length === 0) return null;

  return (
    <Card className="managed-operators-plugin__overview-card pf-v6-u-mb-lg" isCompact>
      <CardTitle>{t('overview_lifecycle_title')}</CardTitle>
      <CardBody>
        <Table
          aria-label={t('overview_lifecycle_title')}
          variant="compact"
          data-test="lifecycle-table"
        >
          <Thead>
            <Tr>
              <Th>{t('overview_alignment_col_operator')}</Th>
              <Th>{t('overview_lifecycle_col_cluster')}</Th>
              <Th>{t('installed_col_version')}</Th>
              <Th>{t('lifecycle_col_compatibility')}</Th>
              <Th>{t('lifecycle_col_support_phase')}</Th>
              <Th>{t('lifecycle_col_last_updated')}</Th>
            </Tr>
          </Thead>
          <Tbody>
            {shown.map((r) => (
              <Tr key={`${r.clusterKey}/${r.namespace}/${r.name}`}>
                <Td dataLabel={t('overview_alignment_col_operator')}>{r.name}</Td>
                <Td dataLabel={t('overview_lifecycle_col_cluster')}>{r.clusterDisplayName}</Td>
                <Td dataLabel={t('installed_col_version')}>{r.csvVersion}</Td>
                <Td dataLabel={t('lifecycle_col_compatibility')}>
                  <CompatibilityCell
                    row={r}
                    lifecycle={lifecycleOf(r)}
                    clusterVersion={versions[r.clusterKey]}
                  />
                </Td>
                <Td dataLabel={t('lifecycle_col_support_phase')}>
                  <SupportPhaseCell row={r} lifecycle={lifecycleOf(r)} />
                </Td>
                <Td dataLabel={t('lifecycle_col_last_updated')}>
                  <LastUpdatedCell row={r} />
                </Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
      </CardBody>
    </Card>
  );
}
