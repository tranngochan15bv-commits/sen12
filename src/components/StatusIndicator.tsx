import React from 'react';
import { BookOpen, CheckCircle2, Clock, FilePlus2 } from 'lucide-react';
import type { ErrorStatus } from '../types/sen';
import { ERROR_STATUS_LABELS } from '../utils/notebookLogic';

interface StatusIndicatorProps {
  status: ErrorStatus;
}

export const StatusIndicator: React.FC<StatusIndicatorProps> = ({ status }) => {
  switch (status) {
    case 'mastered':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#47764B] whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{ERROR_STATUS_LABELS[status]}</span>
        </span>
      );
    case 'due':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B98532] whitespace-nowrap shrink-0">
          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{ERROR_STATUS_LABELS[status]}</span>
        </span>
      );
    case 'learning':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3F7334] whitespace-nowrap shrink-0">
          <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{ERROR_STATUS_LABELS[status]}</span>
        </span>
      );
    case 'new':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#718071] whitespace-nowrap shrink-0">
          <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{ERROR_STATUS_LABELS[status]}</span>
        </span>
      );
  }
};
