import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Đã xảy ra sự cố hiển thị dữ liệu.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('SEN UI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F6ED] text-[#23352A] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#FAFAEF] border border-[#E7E5D8] rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-[#B84B43]">
              <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
              <h1 className="font-display text-lg font-semibold">
                Không thể hiển thị trang này
              </h1>
            </div>
            <p className="text-sm text-[#718071] leading-relaxed">
              Một phần dữ liệu vừa tải bị sai định dạng hoặc gặp lỗi trình duyệt. Tài khoản và các bản ghi hợp lệ của bạn vẫn an toàn trên máy chủ.
            </p>
            {this.state.message && (
              <div className="p-3 rounded-lg bg-[#F7F6ED] border border-[#E7E5D8] text-xs font-mono text-[#B84B43] break-words">
                {this.state.message}
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#245A2E] text-[#FAFAEF] text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tải lại ứng dụng</span>
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2 rounded-lg border border-[#E7E5D8] bg-[#F1F4EA] text-xs font-semibold text-[#173D24] cursor-pointer"
              >
                Thử hiển thị lại
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
