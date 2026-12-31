import { format } from 'node:url';
import { redirect } from 'next/navigation';

export default async function BranchesRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  redirect(format({ pathname: '/dashboard/branches', query }));
}
