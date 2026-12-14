import type { SVGProps } from 'react';

/**
 * Official Belarusian ruble (BYN) symbol ("Б" with horizontal crossbar).
 * Vector path extracted directly from 21vek.by's CUSTOM_ARIAL glyph (U+0494).
 */
export function BynIcon({ className = '', ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 14 18"
      fill="currentColor"
      role="img"
      aria-label="BYN"
      className={`inline-block h-[0.95em] w-auto align-[-0.08em] ${className}`.trim()}
      {...props}
    >
      <path d="M0.07 11H8.07V12.94H0.07ZM1.87 0.5H12.25V2.39H3.99V7.32H7.81Q9.92 7.32 11.17 7.73Q12.42 8.13 13.18 9.25Q13.93 10.37 13.93 11.85Q13.93 13.06 13.39 14.12Q12.85 15.17 11.78 15.83Q10.71 16.5 8.14 16.5H1.87ZM3.99 14.7H8.22Q9.94 14.7 10.79 14Q11.65 13.3 11.65 11.91Q11.65 10.91 11.16 10.25Q10.67 9.58 9.79 9.36Q8.92 9.14 6.81 9.14H3.99Z" />
    </svg>
  );
}

const EXPLICIT_CURRENCY_RE =
  /(?:\b(?:byn|rub|usd|eur)\b|[$€₽£₴]|(?:^|[\s\d.,/()-])(?:б\.?\s*р\.?|руб(?:л(?:ей|я|ь)?)?\.?|р\.?)(?=$|[\s.,/()-]))/i;

/**
 * Returns true if the budget string contains a number and does not already
 * specify a currency symbol or word (e.g. BYN, р., руб, $, €).
 */
export function shouldAppendBynSymbol(budget: string): boolean {
  return /\d/.test(budget) && !EXPLICIT_CURRENCY_RE.test(budget);
}
