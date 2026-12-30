type Props = {
  /** `amount` is already written as money, and `share` only gives the bar its length. */
  months: readonly { key: string; name: string; share: number; amount: string }[];
};

/** Months below each other, each with its sum. The bar only repeats the amount beside it. */
export function MonthSums({ months }: Props) {
  const most = Math.max(...months.map(({ share }) => share), 1);
  return (
    <ul className="grid list-none gap-3">
      {months.map(({ key, name, share, amount }) => (
        <li key={key}>
          <span className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span>{name}</span>
            <strong className="type-figure ms-auto">{amount}</strong>
          </span>
          <span aria-hidden="true" className="mt-1 block h-2 overflow-hidden rounded-full bg-sunken">
            <span
              className="block h-full rounded-full bg-ink-quiet forced-colors:bg-[CanvasText]"
              style={{ width: `${(share / most) * 100}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
