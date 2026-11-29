/**
 * Normalizes legacy customer avatar paths/URLs for Web UI rendering.
 * Converts historical wingslashes subdomains and relative paths to https://cdn.wingslashes.com/.
 */
export function resolveCustomerAvatarUrl(
  rawAvatar?: string | null,
  customerId?: number | null
): string | undefined {
  if (!rawAvatar || typeof rawAvatar !== 'string') return undefined;
  const trimmed = rawAvatar.trim();
  if (!trimmed) return undefined;

  const lower = trimmed.toLowerCase();
  if (lower.includes('default-user') || lower.includes('default-avatar') || lower.includes('placeholder')) {
    return undefined;
  }

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed
      .replace(/^https?:\/\/(s|api|www)?\.?wingslashes\.com\//i, 'https://cdn.wingslashes.com/')
      .replace(/^http:\/\/cdn\.wingslashes\.com\//i, 'https://cdn.wingslashes.com/');
  }

  if (trimmed.startsWith('data:') || trimmed.startsWith('/api/')) {
    return trimmed;
  }

  if (trimmed.startsWith('/uploads/')) {
    return `https://cdn.wingslashes.com${trimmed}`;
  }

  if (trimmed.startsWith('uploads/')) {
    return `https://cdn.wingslashes.com/${trimmed}`;
  }

  if (customerId && Number.isFinite(Number(customerId)) && Number(customerId) > 0) {
    return `https://cdn.wingslashes.com/uploads/user/avatar/${Number(customerId)}/thumbnail/${trimmed.replace(/^\/+/, '')}`;
  }

  return undefined;
}
