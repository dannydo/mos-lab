'use client';

import React from 'react';
import { Button, Space } from 'antd';
import { CheckCircle2, CreditCard, PlusCircle, QrCode } from 'lucide-react';
import type { AcademyCourse, AcademyLead, AcademyTalentInstructor } from '@mos-lab/shared';
import { AdaptiveDrawer, AdaptiveOverlayFooter, AppIcon, StatePanel, StatusTag } from '~/components/ui';
import { InvoicePreviewModal } from '../academy-talent-workshop-drawer/InvoicePreviewModal';
import { DirectEnrollmentBillingPanel } from './DirectEnrollmentBillingPanel';
import { DirectEnrollmentCoursePicker } from './DirectEnrollmentCoursePicker';
import { useDirectEnrollmentController } from './useDirectEnrollmentController';

export interface AcademyDirectEnrollmentDrawerProps {
  open: boolean;
  lead: AcademyLead | null;
  courses: AcademyCourse[];
  instructors: AcademyTalentInstructor[];
  canConfirmPayment: boolean;
  canApplySpecialDiscount: boolean;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

export function AcademyDirectEnrollmentDrawer({
  open,
  lead,
  courses,
  instructors,
  canConfirmPayment,
  canApplySpecialDiscount,
  onClose,
  onSaved,
}: AcademyDirectEnrollmentDrawerProps) {
  const ctrl = useDirectEnrollmentController({
    open,
    lead,
    courses,
    canConfirmPayment,
    canApplySpecialDiscount,
    onSaved,
  });

  const isPaid = ctrl.activeAssessment?.payment.status === 'PAID';
  const busy = ctrl.submittingAction !== null;

  return (
    <>
      <AdaptiveDrawer
        open={open && Boolean(lead)}
        onClose={onClose}
        width={1060}
        destroyOnHidden
        title={
          <div className="flex items-center gap-2 flex-wrap">
            <AppIcon icon={CreditCard} className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Đăng ký khóa học &amp; Thu học phí trực tiếp</span>
            {lead && <StatusTag status="processing" label={lead.name} />}
            {ctrl.activeAssessment?.invoice && (
              <StatusTag status={isPaid ? 'success' : 'warning'} label={ctrl.activeAssessment.invoice.documentNumber} />
            )}
          </div>
        }
        extra={
          ctrl.activeAssessment ? (
            <Button size="small" icon={<AppIcon icon={PlusCircle} />} onClick={ctrl.startFreshDirectSession}>
              Lập phiếu mới
            </Button>
          ) : null
        }
        footer={
          <AdaptiveOverlayFooter>
            <div className="flex items-center justify-between gap-2 w-full flex-wrap">
              <Button onClick={onClose} disabled={busy}>
                Đóng
              </Button>
              <Space wrap>
                <Button
                  icon={<AppIcon icon={QrCode} />}
                  loading={ctrl.submittingAction === 'qr'}
                  disabled={busy || ctrl.loading || ctrl.selectedCourseIds.length === 0}
                  onClick={() => void ctrl.handleIssueAndShowQr()}
                >
                  Lập phiếu &amp; Hiện QR / In phiếu
                </Button>
                {canConfirmPayment && !isPaid && (
                  <Button
                    type="primary"
                    icon={<AppIcon icon={CheckCircle2} />}
                    loading={ctrl.submittingAction === 'confirm'}
                    disabled={busy || ctrl.loading || ctrl.selectedCourseIds.length === 0}
                    onClick={() => void ctrl.handleIssueAndConfirmPayment()}
                  >
                    Lập phiếu &amp; Xác nhận Đã thu tiền
                  </Button>
                )}
              </Space>
            </div>
          </AdaptiveOverlayFooter>
        }
      >
        {!lead ? (
          <StatePanel kind="empty" title="Chọn khách hàng để đăng ký khóa học" />
        ) : ctrl.loading ? (
          <StatePanel kind="loading" surface={false} minHeight={360} title="Đang tải khóa học và sổ phiếu…" />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pb-4">
            <div className="lg:col-span-7">
              <DirectEnrollmentCoursePicker
                courses={courses}
                instructors={instructors}
                selectedCourseIds={ctrl.selectedCourseIds}
                selectedSampleCourseIds={ctrl.selectedSampleCourseIds}
                selectedKitCourseIds={ctrl.selectedKitCourseIds}
                selectedInstructorIdsByCourse={ctrl.selectedInstructorIdsByCourse}
                buomUnlocked={ctrl.buomUnlocked}
                disabled={isPaid || busy}
                onToggleCourse={ctrl.toggleCourse}
                onToggleAddOn={ctrl.toggleAddOn}
                onSelectCourseInstructor={ctrl.setCourseInstructor}
              />
            </div>
            <div className="lg:col-span-5">
              <DirectEnrollmentBillingPanel
                activeAssessment={ctrl.activeAssessment}
                inheritableTalent={ctrl.inheritableTalent}
                inheritTalentScholarship={ctrl.inheritTalentScholarship}
                onToggleInheritTalent={ctrl.setInheritTalentScholarship}
                canApplySpecialDiscount={canApplySpecialDiscount}
                specialDiscountEnabled={ctrl.specialDiscountEnabled}
                specialDiscountMode={ctrl.specialDiscountMode}
                specialDiscountValue={ctrl.specialDiscountValue}
                specialDiscountReason={ctrl.specialDiscountReason}
                onToggleSpecialDiscount={ctrl.setSpecialDiscountEnabled}
                onChangeDiscountMode={ctrl.setSpecialDiscountMode}
                onChangeDiscountValue={ctrl.setSpecialDiscountValue}
                onChangeDiscountReason={ctrl.setSpecialDiscountReason}
                quote={ctrl.quote}
                previewLoading={ctrl.previewLoading}
                paymentMode={ctrl.paymentMode}
                depositVnd={ctrl.depositVnd}
                onChangePaymentMode={ctrl.setPaymentMode}
                onChangeDepositVnd={ctrl.setDepositVnd}
                canConfirmPayment={canConfirmPayment}
                paymentMethod={ctrl.paymentMethod}
                paymentAmountVnd={ctrl.paymentAmountVnd}
                paymentReference={ctrl.paymentReference}
                paymentNote={ctrl.paymentNote}
                remainingVnd={ctrl.remainingVnd}
                onChangePaymentMethod={ctrl.setPaymentMethod}
                onChangePaymentAmountVnd={ctrl.setPaymentAmountVnd}
                onChangePaymentReference={ctrl.setPaymentReference}
                onChangePaymentNote={ctrl.setPaymentNote}
              />
            </div>
          </div>
        )}
      </AdaptiveDrawer>

      <InvoicePreviewModal
        open={ctrl.invoicePreviewOpen}
        lead={lead}
        printView={ctrl.printView}
        isBusy={busy}
        onClose={() => ctrl.setInvoicePreviewOpen(false)}
        onOpenPaymentFollowUp={() => ctrl.setInvoicePreviewOpen(false)}
        onIssueAndPrint={() => {
          if (typeof window !== 'undefined' && typeof window.print === 'function') {
            window.print();
          }
        }}
      />
    </>
  );
}

export default AcademyDirectEnrollmentDrawer;
