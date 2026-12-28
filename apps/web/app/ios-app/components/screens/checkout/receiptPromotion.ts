import { sumFixedAmountPromotionFaceValues, type IosBookingItem } from '@mos-lab/shared';

export function getReceiptPromotion(booking: IosBookingItem) {
  const cartProducts = booking.cartProducts ?? [];
  const activePromoNames = Array.from(
    new Set(
      [booking?.servicePromotion?.name, ...cartProducts.map((p) => p.appliedPromotion?.name)].filter((v): v is string =>
        Boolean(v)
      )
    )
  );
  const promotionName =
    activePromoNames.length > 1
      ? `${activePromoNames.length} ưu đãi`
      : (activePromoNames[0] ?? booking?.appliedPromotion?.name ?? booking?.billing?.promotionName ?? null);
  const promotionDiscountAmount = booking?.billing?.promotionDiscountAmount ?? 0;
  const fixedVoucherFaceTotal = sumFixedAmountPromotionFaceValues([
    {
      promotion:
        booking?.servicePromotion ?? (!cartProducts.some((p) => p.appliedPromotion) ? booking?.appliedPromotion : null),
      appliedDiscount: promotionDiscountAmount,
    },
    ...cartProducts.map((p) => ({
      promotion: p.appliedPromotion,
      appliedDiscount: promotionDiscountAmount,
    })),
  ]);

  return { promotionName, promotionDiscountAmount, fixedVoucherFaceTotal };
}
