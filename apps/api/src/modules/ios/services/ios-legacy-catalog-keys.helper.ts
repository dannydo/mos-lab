import { matchComboCategoryAndVolumeFromBooking, SafeAny } from '@mos-lab/shared';

export function inferComboTotalSessions(comboSelection: SafeAny): number {
  const direct = Number(comboSelection?.sessions || 0);
  if (Number.isFinite(direct) && direct > 0) {
    return Math.round(direct);
  }
  const label = `${comboSelection?.id || ''} ${comboSelection?.name || ''}`;
  const match = label.match(/(\d+)\s*(?:\+|tặng|tang)\s*(\d+)/i);
  if (match) {
    return Number(match[1]) + Number(match[2]);
  }
  const vipMatch = label.match(/vip\s*(\d+)/i);
  if (vipMatch) {
    return Number(vipMatch[1]);
  }
  return 0;
}

/**
 * Suy luận danh sách service_key chuẩn của Legacy DB từ tên hiển thị tư vấn trên /ios-app.
 * Xử lý trường hợp đơn đặt lịch Zalo/Online khởi tạo với service_id = 1 ('Any Service')
 * và sau khi tư vấn trên /ios-app đổi thành 'New HyperLight 770K (70 fan) + Mi Dưới (Mới 390K)',
 * đồng thời tránh nhầm lẫn giá Dặm (VD: Classic 110 sợi Dặm 390K) thành SKU Nối Mới 390 (60 sợi).
 */
export function inferLegacyUpperServiceKeyCandidates(params: {
  serviceName?: string;
  servicePrice?: number;
  serviceType?: string;
  attributes?: SafeAny;
  hasUnderMink?: boolean;
  underMinkServiceType?: 'Normal' | 'Retain';
  selectedCombo?: SafeAny;
}): {
  upperDisplayName: string;
  prefix: 'new' | 'retain';
  isRetain: boolean;
  lineSlug: string | null;
  ivyLevel: '3L' | '4L' | '5L' | null;
  candidateKeys: string[];
} {
  const rawName = String(params.serviceName || '').trim();
  const upperDisplayName = rawName
    .split(/\+\s*(?:mi\s*dưới|(?:new\s+|retain\s+|dặm\s+)?(?:flawless\s+)?under\b)/i)[0]
    .trim();
  const comboHint = `${params.selectedCombo?.id || ''} ${params.selectedCombo?.name || ''}`;
  const materialHint = `${params.attributes?.material || ''} ${upperDisplayName} ${comboHint}`.toLowerCase();

  const isRetain =
    String(params.serviceType || '').toLowerCase() === 'retain' ||
    /\b(dặm|dam|refill|retain)\b/i.test(upperDisplayName) ||
    /giá\s*dặm/i.test(upperDisplayName);
  const prefix: 'new' | 'retain' = isRetain ? 'retain' : 'new';

  let lineSlug: string | null = null;
  if (materialHint.includes('hyper')) lineSlug = 'hyperlight';
  else if (materialHint.includes('ultra')) lineSlug = 'ultralight';
  else if (materialHint.includes('ivy')) lineSlug = 'ivylight';
  else if (materialHint.includes('flawless') || materialHint.includes('mink')) lineSlug = 'flawless-mink';
  else if (materialHint.includes('volume') || materialHint.includes('2d')) lineSlug = 'volume';
  else if (materialHint.includes('classic') || materialHint.includes('1d')) lineSlug = 'classic';

  const volHint = `${params.attributes?.volume || ''} ${upperDisplayName} ${comboHint}`;
  let ivyLevel: '3L' | '4L' | '5L' | null = null;
  if (/5\s*[lℓ𝓵𝓛]/iu.test(volHint)) ivyLevel = '5L';
  else if (/3\s*[lℓ𝓵𝓛]/iu.test(volHint)) ivyLevel = '3L';
  else if (/4\s*[lℓ𝓵𝓛]/iu.test(volHint)) ivyLevel = '4L';

  const tiers = new Set<number>();
  const comboColonTier = String(params.selectedCombo?.id || '').match(/:(\d{3,4})$/);
  if (comboColonTier) {
    tiers.add(Number(comboColonTier[1]));
  }

  const rawPrice = Math.round(Number(params.servicePrice || 0));
  const approxUpperPrice =
    rawPrice >= 100_000 && params.hasUnderMink
      ? (() => {
          const underAddon = params.underMinkServiceType === 'Retain' ? 250_000 : 390_000;
          return rawPrice > underAddon ? rawPrice - underAddon : rawPrice;
        })()
      : rawPrice;

  const isLegacySkuRefillKey = /\b\d{3,4}(?:-refill|\s+refill)\b/i.test(upperDisplayName);
  const explicitCountMatch =
    String(params.attributes?.count || '').match(/(\d{2,3})/) ||
    upperDisplayName.match(/\b(\d{2,3})\s*(?:sợi|fan|nhịp|trụ)\b/i);

  if (lineSlug && (explicitCountMatch || (isRetain && !isLegacySkuRefillKey))) {
    const matchedSku = matchComboCategoryAndVolumeFromBooking({
      material: params.attributes?.material || lineSlug,
      volume: params.attributes?.volume || ivyLevel || undefined,
      count: explicitCountMatch ? `${explicitCountMatch[1]} sợi` : undefined,
      serviceName: upperDisplayName,
      servicePrice: approxUpperPrice >= 100_000 ? approxUpperPrice : undefined,
      serviceType: isRetain ? 'Retain' : 'Normal',
      comboName: params.selectedCombo?.name,
    });
    if (typeof matchedSku.volume === 'number' && matchedSku.volume > 0) {
      tiers.add(matchedSku.volume);
    }
  }

  for (const source of [upperDisplayName, comboHint]) {
    const kMatch = source.match(/\b(\d{3,4})\s*k\b/i);
    if (kMatch && !(isRetain && !isLegacySkuRefillKey && tiers.size > 0)) {
      tiers.add(Number(kMatch[1]));
    }
    const bareTierMatch = source.match(
      /\b(250|280|340|390|440|470|490|530|550|590|660|680|740|770|860|880|960|990|1090|1100|1110|1220|1330|1440|1550|1660|1770|1880|1990|2110)\b/
    );
    if (bareTierMatch && !(isRetain && !isLegacySkuRefillKey && tiers.size > 0)) {
      tiers.add(Number(bareTierMatch[1]));
    }
  }

  if (rawPrice >= 100_000) {
    if (params.hasUnderMink) {
      const underAddon = params.underMinkServiceType === 'Retain' ? 250_000 : 390_000;
      if (rawPrice > underAddon && !(isRetain && !isLegacySkuRefillKey && tiers.size > 0)) {
        tiers.add(Math.round((rawPrice - underAddon) / 1000));
      }
    }
    if (!(isRetain && !isLegacySkuRefillKey && tiers.size > 0)) {
      tiers.add(Math.round(rawPrice / 1000));
    }
  }

  const candidateKeys: string[] = [];
  const pushUnique = (key: string) => {
    if (!candidateKeys.includes(key)) candidateKeys.push(key);
  };

  if (lineSlug) {
    const suffix = isRetain ? '-refill' : '';
    for (const tier of tiers) {
      if (tier <= 0) continue;
      if (lineSlug === 'flawless-mink') {
        pushUnique(`new-flawless.mink-${tier}${suffix}`);
        pushUnique(`mink-${tier}${suffix}`);
      } else if (lineSlug === 'ivylight') {
        // Trong management.service, Ivylight (id=201..212) luôn là Normal (không có hậu tố -refill)
        const levels: Array<'3L' | '4L' | '5L'> = ivyLevel ? [ivyLevel] : ['4L', '3L', '5L'];
        for (const lvl of levels) {
          pushUnique(`ivylight-${lvl}-${tier}`);
        }
      } else {
        pushUnique(`new-${lineSlug}-${tier}${suffix}`);
        pushUnique(`${lineSlug}-${tier}${suffix}`);
        if (isRetain) {
          pushUnique(`retain-${lineSlug}-${tier}`);
        }
      }
    }
  }

  return { upperDisplayName, prefix, isRetain, lineSlug, ivyLevel, candidateKeys };
}
