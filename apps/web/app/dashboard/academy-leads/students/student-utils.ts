import dayjs from 'dayjs';
import type { AcademyCourse, AcademyStudentStatus } from '@mos-lab/shared';
import type { StatusType } from '~/components/ui';

export const STUDENT_STATUS_LABELS: Record<AcademyStudentStatus, string> = {
  PENDING_TEACHER: 'Chờ GV nhận',
  ENROLLED_WAITING: 'Chờ nhập học',
  ACTIVE: 'Đang học',
  GRADUATED: 'Tốt nghiệp',
  PAUSED: 'Bảo lưu',
};

export const STUDENT_STATUS_TONES: Record<AcademyStudentStatus, StatusType> = {
  PENDING_TEACHER: 'warning',
  ENROLLED_WAITING: 'processing',
  ACTIVE: 'purple',
  GRADUATED: 'success',
  PAUSED: 'error',
};

export const STUDENT_STATUS_OPTIONS: Array<{ value: AcademyStudentStatus; label: string }> = [
  { value: 'PENDING_TEACHER', label: 'Chờ GV nhận' },
  { value: 'ENROLLED_WAITING', label: 'Chờ nhập học' },
  { value: 'ACTIVE', label: 'Đang học' },
  { value: 'GRADUATED', label: 'Tốt nghiệp' },
  { value: 'PAUSED', label: 'Bảo lưu' },
];

export const STUDENT_LOG_TYPE_LABELS: Record<string, string> = {
  HANDOVER: 'Bàn giao',
  CONFIRMED: 'Nhận lớp',
  FEEDBACK: 'Phản hồi',
  INSTRUCTOR_CHANGED: 'Đổi GV',
  COURSE_UPDATED: 'Khóa học',
  TUITION_UPDATED: 'Học phí',
  LESSON_NOTE: 'Buổi học',
  STATUS_CHANGE: 'Trạng thái',
};

export function getCatalogCoursePrice(course?: AcademyCourse | null): number {
  if (!course) return 0;
  const promo = Math.max(0, Math.round(Number(course.promoPriceVnd) || 0));
  const list = Math.max(0, Math.round(Number(course.listPriceVnd) || 0));
  return promo > 0 ? promo : list;
}

export function formatShortDate(value: string | null) {
  return value ? dayjs(value).format('DD/MM/YYYY') : '—';
}

export function formatDateTime(value: string | null) {
  return value ? dayjs(value).format('DD/MM/YYYY HH:mm') : '—';
}
