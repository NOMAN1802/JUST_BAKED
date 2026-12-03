import { Navigate } from 'react-router-dom';
import { usePermissions } from '@/hooks/usePermissions';
import { CostBreakdownPage } from './CostBreakdownPage';

/**
 * `/costing`: the cost breakdown for those who see costing reports; the Manager, who sees only
 * production reports (SRS 4.12), lands on Variance instead.
 */
export const CostingHome = () => {
  const { seesReports } = usePermissions();
  if (seesReports('costing')) return <CostBreakdownPage />;
  return <Navigate to="/costing/variance" replace />;
};
