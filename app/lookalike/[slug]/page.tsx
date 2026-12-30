import { DetailView } from '../../../lookalikeFinder/app/components/DetailView';

export const dynamic = 'force-dynamic';

export default async function LookalikeDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <DetailView slug={slug} />;
}
