"use client";

import { useEffect, useRef } from "react";

export type Problem = Readonly<{ fieldId: string; label: string; message: string }>;

/**
 * Every objection on a form, at its top, each one naming its field and taking the person to
 * it.
 *
 * On a phone the refused field is often below the fold, which is why the summary exists. But
 * it listed bare messages: three empty fields read "این فیلد الزامی است." three times, with
 * nothing to say which three (and three equal React keys). Each line now starts with the
 * field's label, and a tap focuses that field, which scrolls it into view and opens its
 * keyboard.
 *
 * **It takes the focus after each refused submit** (`attempt`, a count the form raises). The
 * submit button is at the bottom of a long form and the summary at its top: without the move,
 * a phone shows the same screen as before the tap, and the person concludes the button is
 * broken. Focus brings it into view, and a screen reader reads it from its heading.
 */
export function ProblemSummary({
  title,
  problems,
  attempt,
  id,
}: Readonly<{ title: string; problems: readonly Problem[]; attempt: number; id?: string }>) {
  const summary = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (attempt > 0) summary.current?.focus();
  }, [attempt]);

  if (problems.length === 0) return null;
  return (
    <div
      className="mt-6 rounded-card border border-danger bg-danger-subtle p-4 leading-7"
      id={id}
      ref={summary}
      role="alert"
      tabIndex={-1}
    >
      <h2 className="font-black">{title}</h2>
      <ul className="mt-2 list-disc ps-5">
        {problems.map((problem) => (
          <li key={problem.fieldId}>
            <a
              className="inline-flex min-h-11 items-center underline underline-offset-4"
              href={`#${problem.fieldId}`}
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(problem.fieldId)?.focus();
              }}
            >
              {problem.label}: {problem.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
