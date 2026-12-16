import React, { useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import type { AuthUser, UserSettings } from '../types/sen';
import { loginAccount, registerAccount } from '../services/apiClient';

interface AuthViewsProps {
  mode: 'login' | 'register';
  onSwitchMode: (mode: 'login' | 'register') => void;
  sessionNotice?: string | null;
  onAuthSuccess: (data: {
    user: AuthUser;
    settings: UserSettings;
    notice?: string;
  }) => void;
}

export const AuthViews: React.FC<AuthViewsProps> = ({
  mode,
  onSwitchMode,
  sessionNotice,
  onAuthSuccess,
}) => {
  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Register state
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleSwitch = (nextMode: 'login' | 'register') => {
    setErrorMessage(null);
    setSuccessMessage(null);
    onSwitchMode(nextMode);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const emailTrimmed = loginEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailTrimmed)) {
      setErrorMessage('Vui lòng nhập địa chỉ email hợp lệ.');
      return;
    }
    if (!loginPassword) {
      setErrorMessage('Vui lòng nhập mật khẩu.');
      return;
    }

    setLoading(true);
    try {
      const res = await loginAccount({
        email: emailTrimmed,
        password: loginPassword,
        rememberMe,
      });
      onAuthSuccess({
        user: res.user,
        settings: res.settings,
      });
    } catch (err) {
      setErrorMessage((err as Error).message || 'Đăng nhập thất bại.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = regEmail.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setErrorMessage('Họ và tên phải có ít nhất 2 ký tự.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setErrorMessage('Địa chỉ email không đúng định dạng.');
      return;
    }
    if (regPassword.length < 6) {
      setErrorMessage('Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }
    if (regPassword !== confirmPassword) {
      setErrorMessage('Mật khẩu xác nhận chưa trùng khớp.');
      return;
    }

    setLoading(true);
    try {
      const res = await registerAccount({
        fullName: trimmedName,
        email: trimmedEmail,
        password: regPassword,
        confirmPassword,
        rememberMe: true,
      });
      setSuccessMessage('Đăng ký thành công! Đang mở sổ tay cá nhân của bạn...');
      onAuthSuccess({
        user: res.user,
        settings: res.settings,
        notice: `Chào mừng ${res.user.fullName}! Tài khoản và sổ tay riêng của bạn đã được tạo.`,
      });
    } catch (err) {
      setErrorMessage((err as Error).message || 'Không thể đăng ký tài khoản.');
    } finally {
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
          <div>· Mỗi tài khoản sở hữu không gian sổ tay & thư viện phương pháp riêng tư.</div>
          <div>· Toàn bộ phân tích từ Gemini AI và lịch sử ôn tập được lưu an toàn theo tài khoản.</div>
          <div>· Học tập vẫn vận hành trơn tru ngay cả khi tạm ngừng kết nối AI.</div>
        </div>
      </aside>

      {/* Right Auth Form Panel */}
      <main className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-[#FAFAEF] border border-[#E7E5D8] rounded-2xl p-6 sm:p-8 space-y-6">
          {/* Switch Tabs */}
          <div className="flex items-center gap-1 p-1 bg-[#E9EDDF] rounded-lg">
            <button
              type="button"
              onClick={() => handleSwitch('login')}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#FAFAEF] text-[#173D24] font-semibold shadow-xs'
                  : 'text-[#718071] hover:text-[#23352A]'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => handleSwitch('register')}
              className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-[#FAFAEF] text-[#173D24] font-semibold shadow-xs'
                  : 'text-[#718071] hover:text-[#23352A]'
              }`}
            >
              Đăng ký
            </button>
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

          {successMessage && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-[#47764B]/10 border border-[#47764B]/30 text-xs sm:text-sm text-[#173D24] flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 text-[#47764B] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{successMessage}</span>
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#173D24]">
                  Đăng nhập sổ tay
                </h2>
                <p className="text-xs sm:text-sm text-[#718071] mt-1">
                  Truy cập các bản ghi lỗi sai, phân tích Gemini AI và lịch ôn tập của riêng bạn.
                </p>
              </div>

              <div>
                <label htmlFor="login-email" className="block text-xs font-semibold text-[#23352A] mb-1.5">
                  Email
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 text-[#718071] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="hocsinh@example.com"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-semibold text-[#23352A] mb-1.5">
                  Mật khẩu
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-[#718071] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="login-password"
                    type={showLoginPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Nhập mật khẩu"
                    className="w-full pl-9 pr-10 py-2.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((v) => !v)}
                    aria-label={showLoginPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#718071] hover:text-[#23352A] cursor-pointer"
                  >
                    {showLoginPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs sm:text-sm text-[#23352A] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-[#E7E5D8] accent-[#245A2E]"
                />
                <span>Ghi nhớ phiên đăng nhập trên trình duyệt này</span>
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-sm font-semibold hover:bg-[#173D24] disabled:opacity-60 transition-colors min-h-[44px] cursor-pointer"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>{loading ? 'Đang đăng nhập...' : 'Đăng nhập'}</span>
              </button>

              <p className="text-center text-xs sm:text-sm text-[#718071] pt-1">
                Chưa có tài khoản?{' '}
                <button
                  type="button"
                  onClick={() => handleSwitch('register')}
                  className="font-semibold text-[#245A2E] hover:underline cursor-pointer"
                >
                  Đăng ký tài khoản mới
                </button>
              </p>
            </form>
          ) : (
            <form onSubmit={handleRegisterSubmit} className="space-y-4" noValidate>
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#173D24]">
                  Tạo tài khoản mới
                </h2>
                <p className="text-xs sm:text-sm text-[#718071] mt-1">
                  Thiết lập sổ tay lỗi sai riêng và bắt đầu phân tích bài tập cùng Gemini AI.
                </p>
              </div>

              <div>
                <label htmlFor="reg-fullname" className="block text-xs font-semibold text-[#23352A] mb-1.5">
                  Họ và tên
                </label>
                <div className="relative">
                  <User
                    className="w-4 h-4 text-[#718071] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="reg-fullname"
                    type="text"
                    autoComplete="name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nguyễn Minh Anh"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reg-email" className="block text-xs font-semibold text-[#23352A] mb-1.5">
                  Email
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 text-[#718071] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="hocsinh@example.com"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reg-password" className="block text-xs font-semibold text-[#23352A] mb-1.5">
                  Mật khẩu (tối thiểu 6 ký tự)
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-[#718071] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="reg-password"
                    type={showRegPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Ít nhất 6 ký tự"
                    className="w-full pl-9 pr-10 py-2.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((v) => !v)}
                    aria-label={showRegPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#718071] hover:text-[#23352A] cursor-pointer"
                  >
                    {showRegPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="reg-confirm" className="block text-xs font-semibold text-[#23352A] mb-1.5">
                  Xác nhận mật khẩu
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-[#718071] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="reg-confirm"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu"
                    className="w-full pl-9 pr-10 py-2.5 text-sm bg-[#F7F6ED] border border-[#E7E5D8] rounded-lg focus:outline-none focus:border-[#245A2E]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    aria-label={showConfirmPassword ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#718071] hover:text-[#23352A] cursor-pointer"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-sm font-semibold hover:bg-[#173D24] disabled:opacity-60 transition-colors min-h-[44px] cursor-pointer"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>{loading ? 'Đang tạo tài khoản...' : 'Đăng ký & Mở sổ tay'}</span>
              </button>

              <p className="text-center text-xs sm:text-sm text-[#718071] pt-1">
                Đã có tài khoản?{' '}
                <button
                  type="button"
                  onClick={() => handleSwitch('login')}
                  className="font-semibold text-[#245A2E] hover:underline cursor-pointer"
                >
                  Đăng nhập ngay
                </button>
              </p>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
