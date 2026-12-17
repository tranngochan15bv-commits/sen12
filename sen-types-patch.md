# Bổ sung vào `src/types/sen.ts` (kiểu của phân tích AI)

```ts
export type ErrorKind = 'root_error' | 'propagated_error' | 'independent_error';

export interface AnalysisErrorItem {
  errorType: ErrorKind;
  part: string;              // nhãn ý, '' nếu đề không chia ý
  stepIndex: string;         // vị trí bước trong bài làm
  studentStepOrder: number;  // thứ tự bước trong bài làm (đã được server sắp xếp)
  originalContent: string;
  expectedContent: string;
  explanation: string;
  dependsOn: string;         // '' với lỗi gốc / lỗi độc lập
  correction: string;
}

export interface SolutionStep {
  stepNumber: number;        // bắt đầu lại từ 1 ở mỗi ý (và mỗi trường hợp)
  caseLabel?: string;
  part?: string;             // chỉ có trong mảng phẳng "steps"
  expression: string;
  purpose: string;
  justification: string;
  isKeyDecision?: boolean;
}

export interface SolutionPart {
  part: string;
  title: string;
  steps: SolutionStep[];
  conclusion: string;
}

// trong kiểu correctSolution hiện có:
//   steps: SolutionStep[];        // giữ lại, tương thích giao diện cũ
//   parts?: SolutionPart[];       // mới
//   verification: string;

export interface AnalysisKnowledge {
  overview: { title: string; content: string }[];
  formulas: { name: string; expression: string; symbols: string; conditions: string; example: string }[];
  extended: { title: string; content: string }[];
  remediation: { topic: string; gap: string; reviewAdvice: string; relatedError: string }[];
}

// trong kiểu analysis hiện có, thêm (để optional vì bản ghi cũ chưa có):
//   errorAnalysis?: AnalysisErrorItem[];
//   knowledge?: AnalysisKnowledge;
```
