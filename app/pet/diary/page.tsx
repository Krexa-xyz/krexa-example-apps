import { DiaryView } from '../../../strategyPet/app/components/DiaryView';

export const dynamic = 'force-dynamic';

export default async function PetDiaryPage({
  searchParams,
}: {
  searchParams: Promise<{ petId?: string }>;
}) {
  const { petId } = await searchParams;
  return <DiaryView petId={petId} />;
}
