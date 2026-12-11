import type {
  AcademyLeadTaxonomyActionResponse,
  AcademyLeadTaxonomyOption,
  AcademyStudentActionResponse,
  AcademyStudentDetail,
  ConfirmAcademyStudentHandoverRequest,
  CreateAcademyStudentCourseRequest,
  CreateAcademyStudentLogRequest,
  DeleteAcademyStudentCourseRequest,
  HandoverAcademyLeadRequest,
  ListAcademyStudentsParams,
  ListAcademyStudentsResponse,
  SendAcademyStudentFeedbackRequest,
  UpdateAcademyStudentCourseRequest,
  UpdateAcademyStudentRequest,
  UpsertAcademyLeadTaxonomyRequest,
} from '@mos-lab/shared';
import { api, dedupeApiGet, invalidateAcademySalesReadCache } from '../base';

export const academyStudentsAndTaxonomyApi = {
  listLeadSources: async (): Promise<AcademyLeadTaxonomyOption[]> => {
    const res = await dedupeApiGet<{ data: AcademyLeadTaxonomyOption[] }>(
      '/academy-sales/lead-sources',
      undefined,
      5_000
    );
    return res.data;
  },
  createLeadSource: async (dto: UpsertAcademyLeadTaxonomyRequest): Promise<AcademyLeadTaxonomyActionResponse> => {
    const res = await api.post<AcademyLeadTaxonomyActionResponse>('/academy-sales/lead-sources', dto);
    invalidateAcademySalesReadCache();
    return res.data;
  },
  updateLeadSource: async (
    id: number,
    dto: UpsertAcademyLeadTaxonomyRequest
  ): Promise<AcademyLeadTaxonomyActionResponse> => {
    const res = await api.put<AcademyLeadTaxonomyActionResponse>(`/academy-sales/lead-sources/${id}`, dto);
    invalidateAcademySalesReadCache();
    return res.data;
  },
  listLeadCategories: async (): Promise<AcademyLeadTaxonomyOption[]> => {
    const res = await dedupeApiGet<{ data: AcademyLeadTaxonomyOption[] }>(
      '/academy-sales/lead-categories',
      undefined,
      5_000
    );
    return res.data;
  },
  createLeadCategory: async (dto: UpsertAcademyLeadTaxonomyRequest): Promise<AcademyLeadTaxonomyActionResponse> => {
    const res = await api.post<AcademyLeadTaxonomyActionResponse>('/academy-sales/lead-categories', dto);
    invalidateAcademySalesReadCache();
    return res.data;
  },
  updateLeadCategory: async (
    id: number,
    dto: UpsertAcademyLeadTaxonomyRequest
  ): Promise<AcademyLeadTaxonomyActionResponse> => {
    const res = await api.put<AcademyLeadTaxonomyActionResponse>(`/academy-sales/lead-categories/${id}`, dto);
    invalidateAcademySalesReadCache();
    return res.data;
  },
  handoverLead: async (leadId: number, dto: HandoverAcademyLeadRequest): Promise<AcademyStudentActionResponse> => {
    const res = await api.post<AcademyStudentActionResponse>(`/academy-sales/leads/${leadId}/handover`, dto);
    invalidateAcademySalesReadCache();
    return res.data;
  },
  listStudents: async (params: ListAcademyStudentsParams): Promise<ListAcademyStudentsResponse> => {
    return dedupeApiGet<ListAcademyStudentsResponse>('/academy-sales/students', params as Record<string, unknown>, 500);
  },
  getStudent: async (id: number): Promise<AcademyStudentDetail> => {
    const res = await api.get<{ data: AcademyStudentDetail }>(`/academy-sales/students/${id}`);
    return res.data.data;
  },
  confirmStudentHandover: async (
    id: number,
    dto: ConfirmAcademyStudentHandoverRequest = {}
  ): Promise<AcademyStudentActionResponse> => {
    const res = await api.post<AcademyStudentActionResponse>(`/academy-sales/students/${id}/confirm-handover`, dto);
    invalidateAcademySalesReadCache();
    return res.data;
  },
  sendStudentFeedback: async (
    id: number,
    dto: SendAcademyStudentFeedbackRequest
  ): Promise<AcademyStudentActionResponse> => {
    const res = await api.post<AcademyStudentActionResponse>(`/academy-sales/students/${id}/feedback`, dto);
    invalidateAcademySalesReadCache();
    return res.data;
  },
  updateStudent: async (id: number, dto: UpdateAcademyStudentRequest): Promise<AcademyStudentActionResponse> => {
    const res = await api.put<AcademyStudentActionResponse>(`/academy-sales/students/${id}`, dto);
    invalidateAcademySalesReadCache();
    return res.data;
  },
  addStudentCourse: async (
    studentId: number,
    dto: CreateAcademyStudentCourseRequest
  ): Promise<AcademyStudentActionResponse> => {
    const res = await api.post<AcademyStudentActionResponse>(`/academy-sales/students/${studentId}/courses`, dto);
    invalidateAcademySalesReadCache();
    return res.data;
  },
  updateStudentCourse: async (
    studentId: number,
    courseRowId: number,
    dto: UpdateAcademyStudentCourseRequest
  ): Promise<AcademyStudentActionResponse> => {
    const res = await api.put<AcademyStudentActionResponse>(
      `/academy-sales/students/${studentId}/courses/${courseRowId}`,
      dto
    );
    invalidateAcademySalesReadCache();
    return res.data;
  },
  deleteStudentCourse: async (
    studentId: number,
    courseRowId: number,
    dto?: DeleteAcademyStudentCourseRequest
  ): Promise<AcademyStudentActionResponse> => {
    const res = await api.delete<AcademyStudentActionResponse>(
      `/academy-sales/students/${studentId}/courses/${courseRowId}`,
      dto ? { data: dto } : undefined
    );
    invalidateAcademySalesReadCache();
    return res.data;
  },
  addStudentLog: async (
    studentId: number,
    dto: CreateAcademyStudentLogRequest
  ): Promise<AcademyStudentActionResponse> => {
    const res = await api.post<AcademyStudentActionResponse>(`/academy-sales/students/${studentId}/logs`, dto);
    invalidateAcademySalesReadCache();
    return res.data;
  },
};
