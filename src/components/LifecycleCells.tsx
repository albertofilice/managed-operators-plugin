import { Label } from '@patternfly/react-core';
import { Timestamp } from '@openshift-console/dynamic-plugin-sdk';
import { useTranslation } from 'react-i18next';
import {
  clusterCompatibility,
  formatPhaseDate,
  supportPhase,
  type PackageLifecycle,
} from '../utils/lifecycle';
import type { OperatorRow } from '../hooks/useManagedClusterSubscriptions';

type CellProps = { row: OperatorRow; lifecycle: PackageLifecycle | null | undefined };

export function CompatibilityCell({
  row,
  lifecycle,
  clusterVersion,
}: CellProps & { clusterVersion: string | undefined }) {
  const { t } = useTranslation('plugin__managed-operators-plugin');
  const result = clusterCompatibility(lifecycle, row.csvVersion, clusterVersion);
  if (result === 'no-data') return <>-</>;
  return result === 'compatible' ? (
    <Label color="green" isCompact>
      {t('lifecycle_compatible')}
    </Label>
  ) : (
    <Label color="red" isCompact>
      {t('lifecycle_incompatible')}
    </Label>
  );
}

export function SupportPhaseCell({ row, lifecycle }: CellProps) {
  const { t } = useTranslation('plugin__managed-operators-plugin');
  const result = supportPhase(lifecycle, row.csvVersion);
  if (result.status === 'no-data') return <>-</>;
  if (result.status === 'self-support') {
    return (
      <Label color="orange" isCompact>
        {t('lifecycle_self_support')}
      </Label>
    );
  }
  return (
    <>
      <Label color="blue" isCompact>
        {result.phase.name}
      </Label>
      <div className="pf-v6-u-font-size-sm">{formatPhaseDate(result.phase.endDate)}</div>
    </>
  );
}

export function LastUpdatedCell({ row }: { row: OperatorRow }) {
  return row.csvLastUpdated ? <Timestamp timestamp={row.csvLastUpdated} /> : <>-</>;
}
