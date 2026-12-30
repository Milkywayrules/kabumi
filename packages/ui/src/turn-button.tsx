import { Icon } from "./icon.tsx";

type Props = {
  icon: "previous" | "next";
  label: string;
  onClick: () => void;
  /** There is nothing further. It stays in its place and in the order of Tab. */
  isEnd?: boolean;
};

/** One month or one year back or ahead. */
export function TurnButton({ icon, label, onClick, isEnd = false }: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={isEnd || undefined}
      onClick={() => !isEnd && onClick()}
      className={`grid size-12 shrink-0 place-items-center rounded-control ${isEnd ? "opacity-40" : "cursor-pointer hover:bg-sunken"}`}
    >
      <Icon name={icon} />
    </button>
  );
}
