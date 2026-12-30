'use client';
import { useState } from 'react';
import { Image, Modal } from 'antd';
import type { MissionReview } from '@mos-lab/shared';
import { apiClient } from '../../../../lib/api-client';

export function MissionReviewEvidence({ reportId }: { reportId: number }) {
  const [review, setReview] = useState<MissionReview | null>();
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  async function show() {
    setLoading(true);
    setOpen(true);
    try {
      setReview(await apiClient.chat.getMissionReview(reportId));
    } catch {
      setReview(undefined);
    } finally {
      setLoading(false);
    }
  }
  return (
    <>
      <button type="button" className="text-xs font-semibold underline" onClick={show}>
        Xem kết quả QA
      </button>
      <Modal
        title="Kiểm tra trước khi phát hành"
        open={open}
        onCancel={() => setOpen(false)}
        footer={null}
        zIndex={3400}
        loading={loading}
      >
        {review ? (
          <div className="space-y-3">
            <a className="underline" target="_blank" rel="noreferrer" href={review.url}>
              Mở bản local · {review.url.slice(21)}
            </a>
            {review.checks.map((c) => (
              <div key={c.criterion}>
                <b>✓ {c.criterion}</b>
                <p>{c.observed}</p>
              </div>
            ))}
            <div className="flex items-start gap-2">
              <Image.PreviewGroup preview={{ zIndex: 3500 }}>
                {review.screenshots.map((src, index) => (
                  <Image
                    key={index}
                    width={index ? '23%' : '73%'}
                    alt={index ? 'Điện thoại' : 'Máy tính'}
                    src={'data:image/png;base64,' + src}
                  />
                ))}
              </Image.PreviewGroup>
            </div>
          </div>
        ) : review === null ? (
          'Bản này chưa có bằng chứng nghiệm thu theo tiêu chí.'
        ) : (
          'Không tải được bằng chứng. Hãy thử lại.'
        )}
      </Modal>
    </>
  );
}
