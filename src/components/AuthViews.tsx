import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { AlertCircle, BookMarked, Loader2, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../services/firebase';

interface AuthViewsProps {
  sessionNotice?: string | null;
}

export const AuthViews: React.FC<AuthViewsProps> = ({ sessionNotice }) => {
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    if (loading) return;
    setLoading(true);
    setErrorMessage(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMessage('Bạn đã đóng cửa sổ đăng nhập Google trước khi hoàn tất.');
      } else if (code === 'auth/popup-blocked') {
        setErrorMessage(
          'Trình duyệt đang chặn cửa sổ bật lên (pop-up). Vui lòng cho phép pop-up và thử lại.'
        );
      } else if (code === 'auth/network-request-failed') {
        setErrorMessage(
          'Không thể kết nối tới dịch vụ xác thực Google. Vui lòng kiểm tra mạng và thử lại.'
        );
      } else {
        setErrorMessage(
          (err as Error).message || 'Không thể đăng nhập bằng Google lúc này. Vui lòng thử lại.'
        );
      }
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6ED] text-[#23352A] flex flex-col lg:flex-row">
      {/* Left Calm Editorial Panel */}
      <aside className="lg:w-[44%] bg-[#173D24] text-[#FAFAEF] p-8 sm:p-12 flex flex-col justify-between">
        <div>
          <div className="inline-flex items-center gap-2.5 text-[#F1DEAE] text-xs font-semibold uppercase tracking-wider">
            <BookMarked className="w-4 h-4" aria-hidden="true" />
            <span>Smart Error Notebook · SEN</span>
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-semibold leading-tight mt-6 text-[#FAFAEF]">
            Hiểu tận gốc lỗi sai, giữ trọn kiến thức bền vững.
          </h1>

          <p className="text-sm sm:text-base text-[#E9EDDF]/85 mt-4 leading-relaxed max-w-md">
            Sổ tay lỗi sai cá nhân kết hợp Gia sư Gemini AI và lịch ôn tập FSRS giúp bạn tìm đúng bước sai đầu tiên, học lại từ nền tảng và không lặp lại lỗi cũ.
          </p>
        </div>

        <div className="mt-10 pt-8 border-t border-[#245A2E] space-y-3 text-xs sm:text-sm text-[#E9EDDF]/80">
          <div>· Mỗi tài khoản Google sở hữu không gian sổ tay & thư viện phương pháp riêng tư trên Cloud Firestore.</div>
          <div>· Toàn bộ phân tích từ Gemini AI, hình ảnh đã nén và lịch ôn tập FSRS đồng bộ bền vững giữa các phiên làm việc.</div>
          <div>· Quyền truy cập được bảo vệ nghiêm ngặt theo định danh người dùng đã xác thực.</div>
        </div>
      </aside>

      {/* Right Google Sign-In Panel */}
      <main className="flex-1 flex items-center justify-center p-5 sm:p-12">
        <div className="w-full max-w-md bg-[#FAFAEF] border border-[#E7E5D8] rounded-2xl p-6 sm:p-8 space-y-6">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#173D24]">
              Đăng nhập vào Sổ tay Lỗi sai
            </h2>
            <p className="text-xs sm:text-sm text-[#718071] mt-1.5 leading-relaxed">
              Đăng nhập bằng tài khoản Google của bạn để đồng bộ an toàn các bản ghi lỗi sai, thư viện phương pháp và lượt sử dụng Gemini AI.
            </p>
          </div>

          {sessionNotice && !errorMessage && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-[#B98532]/10 border border-[#B98532]/30 text-xs sm:text-sm text-[#23352A] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-[#B98532] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{sessionNotice}</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-[#B84B43]/10 border border-[#B84B43]/30 text-xs sm:text-sm text-[#B84B43] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleGoogleSignIn()}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-sm font-semibold hover:bg-[#173D24] disabled:opacity-60 transition-colors min-h-[48px] cursor-pointer"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#FAFAEF"
                  d="M21.805 10.023H12.18v3.955h5.523c-.238 1.266-.956 2.34-2.036 3.062l3.29 2.553c1.918-1.768 3.023-4.371 3.023-7.46 0-.707-.064-1.39-.175-2.11z"
                />
                <path
                  fill="#E9EDDF"
                  d="M12.18 22c2.742 0 5.04-.908 6.72-2.46l-3.29-2.553c-.91.61-2.073.972-3.43.972-2.64 0-4.877-1.782-5.676-4.178H3.108v2.633C4.78 19.735 8.214 22 12.18 22z"
                />
                <path
                  fill="#F1DEAE"
                  d="M6.504 13.781a5.884 5.884 0 0 1 0-3.562V7.586H3.108a9.822 9.822 0 0 0 0 8.828l3.396-2.633z"
                />
                <path
                  fill="#FAFAEF"
                  d="M12.18 6.041c1.491 0 2.83.513 3.884 1.52l2.912-2.912C17.216 3.009 14.918 2 12.18 2 8.214 2 4.78 4.265 3.108 7.586l3.396 2.633c.8-2.396 3.037-4.178 5.676-4.178z"
                />
              </svg>
            )}
            <span>{loading ? 'Đang mở đăng nhập Google...' : 'Tiếp tục với Google'}</span>
          </button>

          <div className="p-3.5 rounded-xl bg-[#F1F4EA] border border-[#E7E5D8] text-xs text-[#23352A]/85 flex items-start gap-2.5 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-[#245A2E] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Tài khoản mới sẽ được tự động khởi tạo sổ tay riêng tư ngay sau khi xác thực Google thành công.
            </span>
          </div>
        </div>
      </main>
    </div>
  );
};
