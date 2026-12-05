import AdminClaimDetails from '@/components/AdminClaimDetails';

export default async function AdminClaimPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AdminClaimDetails claimId={id} />;
}
