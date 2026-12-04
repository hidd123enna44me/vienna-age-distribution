import type { ReactNode } from 'react';

export interface InfoNoteProps {
  title?: string;
  tone?: 'neutral' | 'insight' | 'caution';
  children: ReactNode;
  testId?: string;
}

export function InfoNote({
  title,
  tone = 'neutral',
  children,
  testId,
}: InfoNoteProps) {
  const toneClass = tone === 'neutral' ? '' : ` info-note--${tone}`;

  return (
    <aside className={`info-note${toneClass}`} role="note" data-testid={testId}>
      {title && <div className="info-note-title">{title}</div>}
      <div>{children}</div>
    </aside>
  );
}
