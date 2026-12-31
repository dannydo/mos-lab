import { format } from 'node:url';
import { redirect } from 'next/navigation';

export default async function InventoryRootPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  redirect(format({ pathname: '/dashboard/inventory/items', query }));
}
