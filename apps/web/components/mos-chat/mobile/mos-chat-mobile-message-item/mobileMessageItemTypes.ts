import type { MosCalendarRsvpStatus, MosChatImageAttachment, MosChatMessage } from '@mos-lab/shared';

export interface MosChatMobileMessageItemProps {
  message: MosChatMessage;
  prevMessage?: MosChatMessage;
  onOpenThread?: (msg: MosChatMessage) => void;
  onOpenGallery?: (message: MosChatMessage, attachmentIndex: number) => void;
  onOpenCustomer?: (customerId: number) => void;
  onOpenCalendarDetail?: (eventId: string) => void;
  onRsvpCalendarEvent?: (
    eventId: string,
    status: MosCalendarRsvpStatus,
    note?: string | null,
    onBehalfOfStaffId?: number | null
  ) => Promise<void> | void;
  onApproveCalendarProposal?: (
    eventId: string,
    decision: 'APPROVE' | 'REJECT',
    note?: string | null
  ) => Promise<boolean> | void;
}

export interface PartitionedMobileAttachments {
  videoAttachments: MosChatImageAttachment[];
  imageAttachments: MosChatImageAttachment[];
  fileAttachments: MosChatImageAttachment[];
}

export interface FileAttachmentDisplayMeta {
  fullUrl: string;
  ext: string;
  isPdf: boolean;
  isExcel: boolean;
  isWord: boolean;
  isZip: boolean;
}
