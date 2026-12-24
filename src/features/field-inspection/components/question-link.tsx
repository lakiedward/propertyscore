import { Link, useLocation } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { questionAnchor } from '../field-inspection.utils';

type QuestionLinkProps = {
  inspectionId: string;
  section: string;
  questionId: string;
  className: string;
  children: ReactNode;
};

export function QuestionLink({
  inspectionId,
  section,
  questionId,
  className,
  children,
}: QuestionLinkProps) {
  const anchor = questionAnchor(questionId);
  const currentHash = useLocation({ select: (location) => location.hash });

  return (
    <Link
      to="/field/inspections/$inspectionId"
      params={{ inspectionId }}
      search={{ section }}
      hash={anchor}
      className={className}
      onClick={(event) => {
        const target = document.getElementById(anchor);
        if (target && currentHash === anchor) {
          event.preventDefault();
          target.scrollIntoView();
        }
      }}
    >
      {children}
    </Link>
  );
}
