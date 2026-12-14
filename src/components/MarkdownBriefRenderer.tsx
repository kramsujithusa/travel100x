import React from 'react';

interface MarkdownBriefRendererProps {
  content: string;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={idx}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-[#1D4ED8] underline decoration-[#1D4ED8]/40 underline-offset-2 hover:decoration-[#1D4ED8]"
        >
          {linkMatch[1]}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const MarkdownBriefRenderer: React.FC<MarkdownBriefRendererProps> = ({ content }) => {
  const lines = content.split('\n');
  const elements: React.ReactNode[] = [];
  let listBuffer: { ordered: boolean; items: string[] } | null = null;

  const flushList = (keyPrefix: string) => {
    if (!listBuffer) return;
    const ListTag = listBuffer.ordered ? 'ol' : 'ul';
    elements.push(
      <ListTag
        key={keyPrefix}
        className={`my-3 space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700 ${
          listBuffer.ordered ? 'list-decimal' : 'list-disc'
        }`}
      >
        {listBuffer.items.map((item, i) => (
          <li key={i}>{renderInlineFormatting(item)}</li>
        ))}
      </ListTag>
    );
    listBuffer = null;
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();

    if (!line) {
      flushList(`list-${index}`);
      return;
    }

    if (line.startsWith('## ')) {
      flushList(`list-${index}`);
      elements.push(
        <h3
          key={`h2-${index}`}
          className="font-display mt-7 border-b border-slate-200 pb-2 text-lg font-bold tracking-tight text-slate-900 first:mt-0"
        >
          {line.slice(3)}
        </h3>
      );
      return;
    }

    if (line.startsWith('### ')) {
      flushList(`list-${index}`);
      elements.push(
        <h4
          key={`h3-${index}`}
          className="font-display mt-5 text-sm font-semibold tracking-tight text-slate-900"
        >
          {line.slice(4)}
        </h4>
      );
      return;
    }

    if (line.startsWith('# ')) {
      flushList(`list-${index}`);
      elements.push(
        <h3
          key={`h1-${index}`}
          className="font-display mt-6 border-b border-slate-200 pb-2 text-lg font-bold tracking-tight text-slate-900 first:mt-0"
        >
          {line.slice(2)}
        </h3>
      );
      return;
    }

    const bulletMatch = line.match(/^[-*]\s+(.+)$/);
    if (bulletMatch) {
      if (listBuffer && listBuffer.ordered) {
        flushList(`list-switch-${index}`);
      }
      if (!listBuffer) listBuffer = { ordered: false, items: [] };
      listBuffer.items.push(bulletMatch[1]);
      return;
    }

    const orderedMatch = line.match(/^\d+\.\s+(.+)$/);
    if (orderedMatch) {
      if (listBuffer && !listBuffer.ordered) {
        flushList(`list-switch-${index}`);
      }
      if (!listBuffer) listBuffer = { ordered: true, items: [] };
      listBuffer.items.push(orderedMatch[1]);
      return;
    }

    flushList(`list-${index}`);
    elements.push(
      <p key={`p-${index}`} className="my-2.5 text-sm leading-relaxed text-slate-700">
        {renderInlineFormatting(line)}
      </p>
    );
  });

  flushList('list-end');

  return <div className="max-w-none">{elements}</div>;
};
