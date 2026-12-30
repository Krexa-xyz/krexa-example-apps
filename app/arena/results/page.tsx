import { ResultsView } from '../../../strategyArena/app/components/ResultsView';

export const dynamic = 'force-dynamic';

export default async function ArenaResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ issueId?: string }>;
}) {
  const { issueId } = await searchParams;
  return <ResultsView issueId={issueId} />;
}
