import { Badge } from '@/components/ui/badge';

export function LiveBadge({ status }) {
  return status === 'published'
    ? <Badge variant="success">Live</Badge>
    : <Badge variant="warning">Draft</Badge>;
}

const APPROVAL = {
  pending_review: { label: 'Waiting for review', variant: 'default' },
  pending: { label: 'Waiting for review', variant: 'default' },
  approved: { label: 'Approved', variant: 'success' },
  rejected: { label: 'Changes requested', variant: 'destructive' }
};

export function ApprovalBadge({ status }) {
  const hit = APPROVAL[status];
  if (!hit) return null;
  return <Badge variant={hit.variant}>{hit.label}</Badge>;
}
