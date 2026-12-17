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

---

# Bổ sung v1.3

```ts
export type QuestionType =
  | 'true_false' | 'multiple_choice' | 'short_answer' | 'essay' | 'multi_part'
  | 'proof' | 'fill_blank' | 'calculation' | 'reading_comprehension' | 'mixed';

export interface QuestionStructureItem {
  part: string; partType: string; content: string;
  sharedData: string; dependsOnParts: string; // '' nếu độc lập
}

export interface TrueFalseStatement {
  part: string;
  statement: string;
  studentReasoning: string;
  studentChoice: 'true' | 'false' | 'none' | 'unclear';        // dữ liệu gốc, không bao giờ bị ghi đè
  verifiedTruthValue: 'true' | 'false' | 'undetermined';       // AI tự xác minh
  choiceCorrectness: 'correct' | 'incorrect' | 'not_answered' | 'unclear'; // server tính lại
  calculationCorrectness: 'correct' | 'incorrect' | 'no_calculation' | 'unclear';
  explanation: string;
  correction: string;
}

// AnalysisErrorItem: thêm
//   cause: 'calculation_error' | 'conceptual_error' | 'logical_error' | 'conclusion_error';
//   (not_enough_evidence không xuất hiện ở đây vì đã chuyển sang uncertainties)

// analysis: thêm (optional vì bản ghi cũ chưa có)
//   questionType?: QuestionType;
//   questionStructure?: QuestionStructureItem[];
//   statements?: TrueFalseStatement[];

// AnalysisKnowledge.overview[] và formulas[]: thêm forPart: string  // '' = dùng chung cả bài
// GeminiExecutionMeta: thêm cached?: boolean
```

---

# Bổ sung v1.4

```ts
export type CrossOutcome =
  | 'both_correct' | 'answer_correct_solution_wrong' | 'answer_wrong_solution_correct'
  | 'both_wrong' | 'answer_correct_solution_not_shown' | 'answer_wrong_solution_not_shown'
  | 'insufficient' | 'no_answer';

export interface CrossCheck {
  part: string;
  studentAnswer: string;                // chép từ bài làm, không bị ghi đè
  verifiedAnswer: string;               // AI tự xác minh
  answerVerdict: 'correct' | 'incorrect' | 'no_answer' | 'insufficient';
  solutionVerdict: 'correct' | 'incorrect' | 'not_shown' | 'insufficient';
  correctSteps: string[];
  incorrectSteps: string[];
  recheckNote: string;
  outcome: CrossOutcome;                // server tính
  needsRecheck: boolean;                // true khi đáp án sai nhưng lời giải đúng
}
// analysis: thêm  crossChecks?: CrossCheck[];

// Kiểm tra hiểu bài: kiểu UnderstandingCheckResult export từ UnderstandingCheckCard.tsx
// (server trả thêm isClear, feedback để tương thích giao diện cũ)
```
