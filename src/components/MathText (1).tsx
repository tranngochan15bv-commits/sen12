import React from 'react';
import katex from 'katex';

interface MathTextProps {
  text: string;
  className?: string;
}

type Segment =
  | { type: 'text'; content: string }
  | { type: 'inline-math'; content: string }
  | { type: 'block-math'; content: string };

// Khi AI trả JSON mà chỉ viết một dấu "\", các lệnh như \frac, \times, \neq
// bị biến thành ký tự điều khiển. Hàm này khôi phục lại lệnh LaTeX ban đầu.
function repairLatex(input: string): string {
  return input
    .replace(/\f(?=rac|orall)/g, '\\f')
    .replace(/\x08(?=eta|ar|inom|oxed|egin|ullet)/g, '\\b')
    .replace(/\t(?=imes|heta|ext|riangle|herefore|au\b|an\b|o\b)/g, '\\t')
    .replace(/\r(?=ightarrow|ight|angle|ho\b)/g, '\\r')
    .replace(/\x0b(?=ec|arphi|arepsilon)/g, '\\v')
    .replace(/\n(?=eq\b|otin\b|abla\b)/g, '\\n');
}

function splitMathSegments(rawInput: string): Segment[] {
  if (!rawInput) return [];
  const input = repairLatex(rawInput);
  const segments: Segment[] = [];
  // Nhận cả $$...$$, \[...\], \(...\) và $...$
  const regex = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        type: 'text',
        content: input.slice(lastIndex, match.index),
      });
    }
    const block = match[1] ?? match[2];
    if (block !== undefined) {
      segments.push({ type: 'block-math', content: block.trim() });
    } else {
      segments.push({ type: 'inline-math', content: (match[3] ?? match[4]).trim() });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({
      type: 'text',
      content: input.slice(lastIndex),
    });
  }

  return segments;
}

// Tìm công thức AI viết thiếu dấu $ (ví dụ: x^2, \frac{1}{2}, x_A) trong đoạn chữ thường.
const MATH_FUNCTIONS = /^(sin|cos|tan|cot|log|ln|lim|max|min)$/;

function isMathToken(token: string): boolean {
  if (/[À-ỹ]/.test(token)) return false;
  const bare = token.replace(/\\[a-zA-Z]+/g, '').replace(/[.,;:?!]+$/, '');
  const words = bare.match(/[a-zA-Z]{2,}/g) ?? [];
  if (/[\\^_]/.test(token)) return words.every((w) => w.length <= 3);
  // "4ac", "2xy" là tích số; "ta", "cho" đứng một mình là chữ thường
  const isProduct = /^[-(]*\d+[a-z]{1,3}[).,;]*$/.test(token);
  return words.every((w) => isProduct || /^[A-Z]{2,3}$/.test(w) || MATH_FUNCTIONS.test(w));
}

function braceDepth(s: string): number {
  return (s.match(/(?<!\\)\{/g)?.length ?? 0) - (s.match(/(?<!\\)\}/g)?.length ?? 0);
}

function parenDepth(s: string): number {
  return (s.match(/\(/g)?.length ?? 0) - (s.match(/\)/g)?.length ?? 0);
}

function splitBareMath(text: string): Segment[] {
  if (!/[\\^_]/.test(text)) return [{ type: 'text', content: text }];
  const out: Segment[] = [];
  let plain = '';
  let run = '';

  const flush = () => {
    const [, lead, core, tail] = /^(\s*)([\s\S]*?)([\s.,;:?!]*)$/.exec(run)!;
    let ok = /\\[a-zA-Z]+|\^|_(\{|[A-Za-z0-9])/.test(core);
    if (ok) {
      try {
        katex.renderToString(core, { throwOnError: true, strict: false });
      } catch {
        ok = false;
      }
    }
    if (ok) {
      out.push({ type: 'text', content: plain + lead }, { type: 'inline-math', content: core });
      plain = tail;
    } else {
      plain += run;
    }
    run = '';
  };

  for (const token of text.split(/(\s+)/)) {
    const insideBraces = braceDepth(run) > 0;
    if (/^\s*$/.test(token)) {
      if (run) run += token;
      else plain += token;
    } else if (insideBraces || (isMathToken(token) && !(!run && /^[a-z0-9][).]$/.test(token)))) {
      run += token;
      // Dấu câu kết thúc công thức
      if (/[.;:?!]$/.test(token) && braceDepth(run) <= 0 && parenDepth(run) <= 0) flush();
    } else {
      flush();
      plain += token;
    }
  }
  flush();
  if (plain) out.push({ type: 'text', content: plain });
  return out;
}

function renderLatex(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return expr;
  }
}

export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  const segments = splitMathSegments(text).flatMap((seg) =>
    seg.type === 'text' ? splitBareMath(seg.content) : [seg]
  );

  if (segments.length === 0) {
    return null;
  }

  return (
    <span className={`break-words ${className}`.trim()}>
      {segments.map((seg, idx) => {
        if (seg.type === 'text') {
          return <React.Fragment key={idx}>{seg.content}</React.Fragment>;
        }
        const html = renderLatex(seg.content, seg.type === 'block-math');
        if (seg.type === 'block-math') {
          return (
            <span
              key={idx}
              className="block my-2 max-w-full overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }
        return (
          <span
            key={idx}
            className="inline mx-0.5 max-w-full"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
};
