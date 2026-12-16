import React, { useEffect, useState } from 'react';
import { auth } from '../services/firebase';
import { getAttachmentDataUrl } from '../services/firestoreNotebook';

interface AttachmentImageProps {
  src: string;
  alt: string;
  className?: string;
}

export const AttachmentImage: React.FC<AttachmentImageProps> = ({ src, alt, className }) => {
  const isDirect = src.startsWith('data:image/') || src.startsWith('/');
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(isDirect ? src : null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);

    if (isDirect) {
      setResolvedSrc(src);
      return;
    }

    const uid = auth.currentUser?.uid;
    if (!uid) {
      setResolvedSrc(null);
      return;
    }

    setResolvedSrc(null);
    void getAttachmentDataUrl(uid, src)
      .then((dataUrl) => {
        if (cancelled) return;
        if (dataUrl) {
          setResolvedSrc(dataUrl);
        } else {
          setFailed(true);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [src, isDirect]);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-[#F1F4EA] text-xs text-[#718071] p-3 ${className || ''}`}
      >
        Không tải được ảnh
      </div>
    );
  }

  if (!resolvedSrc) {
    return (
      <div
        className={`flex items-center justify-center bg-[#F1F4EA] text-xs text-[#718071] p-3 ${className || ''}`}
      >
        Đang tải ảnh...
      </div>
    );
  }

  return <img src={resolvedSrc} alt={alt} referrerPolicy="no-referrer" className={className} />;
};
