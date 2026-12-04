import type { ReactNode } from 'react';

export interface EditorialSectionProps {
  id: string;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
  children: ReactNode;
}

export function EditorialSection({
  id,
  eyebrow,
  title,
  subtitle,
  headerRight,
  children,
}: EditorialSectionProps) {
  const headingId = `${id}-heading`;

  return (
    <section
      id={id}
      className="editorial-section"
      aria-labelledby={headingId}
      data-testid={`section-${id}`}
    >
      <div className="editorial-container">
        <div className="editorial-section-header">
          <div>
            {eyebrow && <div className="editorial-section-eyebrow">{eyebrow}</div>}
            <h2 id={headingId} className="editorial-section-title">
              {title}
            </h2>
            {subtitle && <p className="editorial-section-subtitle">{subtitle}</p>}
          </div>
          {headerRight && <div>{headerRight}</div>}
        </div>
        {children}
      </div>
    </section>
  );
}
