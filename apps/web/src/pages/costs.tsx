import { BillRow, itemOf, MoneyPanel, MonthSums, TurnButton } from "@app/ui";
import { useLoaderData, useNavigate } from "@tanstack/react-router";
import { useFormatter, useTranslations } from "use-intl";
import { Heading, Page } from "../page.tsx";
import { usePrivate } from "../parts/private.ts";
import { useToThing } from "../parts/to-thing.tsx";
import { useWords } from "../say.ts";

const mostParts = 6;
const mostNames = 3;
/** The address knows no year before it. */
const firstYear = 2000;
type Paid = { paidIdr: number; unknown: number };
const sum = (parts: { paidIdr: number }[]) => parts.reduce((total, { paidIdr }) => total + paidIdr, 0);

/** What was paid in one year, for each thing and each month. What nobody noted is said, and never guessed. */
export function Costs() {
  const t = useTranslations("costs");
  const list = useTranslations("things");
  const thing = useTranslations("thing");
  const words = useWords();
  const format = useFormatter();
  const navigate = useNavigate();
  const linkTo = useToThing();
  const { labelOf, isPrivate } = usePrivate();
  const { year, isThisYear, all, ofThings, ofMonths } = useLoaderData({ from: "/inside/things/costs" });

  const known = new Map(all.map((one) => [one.id, one]));
  const paid = ofThings
    .flatMap(({ thing: of, ...rest }) => {
      const whole = of && known.get(of.id);
      return whole ? [{ ...rest, whole }] : [];
    })
    .toSorted((a, b) => b.paidIdr - a.paidIdr || a.whole.name.localeCompare(b.whole.name));
  const total = sum(paid);
  const unknown = paid.reduce((count, one) => count + one.unknown, 0);
  const unnamed = paid.filter((one) => one.unknown > 0).map(({ whole }) => whole.name);
  const hasAmount = paid.some((one) => one.paidIdr > 0 || one.unknown === 0);
  const withAmount = paid.filter(({ paidIdr }) => paidIdr > 0);
  const rest = withAmount.slice(mostParts);
  const parts = [
    ...withAmount.slice(0, mostParts).map(({ whole, paidIdr }) => ({
      key: whole.id,
      name: whole.name,
      share: paidIdr,
      item: itemOf(whole),
    })),
    ...(rest.length > 0 ? [{ key: "rest", name: list("rest"), share: sum(rest) }] : []),
  ];

  const mine = sum(paid.filter(({ homeId }) => isPrivate(homeId)));

  // The home and the private space can both have the same month.
  const months = new Map<string, Paid>();
  for (const { month, paidIdr, unknown: without } of ofMonths) {
    const before = months.get(month!) ?? { paidIdr: 0, unknown: 0 };
    months.set(month!, { paidIdr: before.paidIdr + paidIdr, unknown: before.unknown + without });
  }

  /** Nothing is free by accident: without any amount it says so, and a free service costs Rp 0. */
  const amountOf = (one: Paid) =>
    one.paidIdr === 0 && one.unknown > 0 ? thing("noAmount") : words.money(one.paidIdr);
  const partOf = (one: Paid) =>
    one.paidIdr === 0
      ? amountOf(one)
      : one.paidIdr / total < 0.01
        ? t("small")
        : t("part", { part: format.number(one.paidIdr / total, { style: "percent" }) });
  const go = (to: number) =>
    void navigate({ to: "/things/costs", search: { year: to }, replace: true, resetScroll: false });

  return (
    <Page title={t("title")}>
      <div className="mt-4 flex items-center">
        <h2 aria-live="polite" className="type-display me-auto text-3xl leading-none">
          {year}
        </h2>
        <TurnButton
          icon="previous"
          label={t("previous")}
          isEnd={year <= firstYear}
          onClick={() => go(year - 1)}
        />
        <TurnButton icon="next" label={t("next")} isEnd={isThisYear} onClick={() => go(year + 1)} />
      </div>
      {paid.length === 0 ? (
        <p className="mt-4 text-ink-quiet">{t("none", { year: String(year) })}</p>
      ) : (
        <div className="mt-4 grid items-start gap-8 md:grid-cols-[1fr_1.4fr]">
          <div className="grid gap-8">
            <div className="grid gap-2">
              {hasAmount && (
                <MoneyPanel
                  title={isThisYear ? t("paidThisYear") : t("paidIn", { year: String(year) })}
                  total={words.money(total)}
                  parts={parts}
                />
              )}
              {mine > 0 && mine < total && (
                <p className="text-ink-quiet">{t("private", { amount: words.money(mine) })}</p>
              )}
              {unknown > 0 && (
                <p className="text-ink-quiet">
                  {unnamed.length <= mostNames
                    ? t("unknownOf", {
                        count: unknown,
                        names: format.list(unnamed, { type: "conjunction" }),
                      })
                    : t("unknown", { count: unknown })}
                </p>
              )}
            </div>
            <section className="grid gap-3">
              <Heading>{t("months")}</Heading>
              <MonthSums
                months={[...months]
                  .toSorted(([a], [b]) => b.localeCompare(a))
                  .map(([month, one]) => ({
                    key: month,
                    name: words.month(`${month}-01`),
                    share: one.paidIdr,
                    amount: amountOf(one),
                  }))}
              />
            </section>
          </div>
          <section className="grid gap-3">
            <Heading>{t("things")}</Heading>
            <ul className="grid list-none gap-2">
              {paid.map(({ homeId, whole, ...one }) => (
                <BillRow
                  key={whole.id}
                  item={itemOf(whole)}
                  name={whole.name}
                  detail={whole.archivedAt === null ? partOf(one) : `${partOf(one)}, ${t("archived")}`}
                  {...(one.paidIdr > 0 && { amount: words.money(one.paidIdr) })}
                  onlyMe={labelOf(homeId)}
                  link={linkTo(homeId, whole.id)}
                />
              ))}
            </ul>
          </section>
        </div>
      )}
      <p className="mt-6 text-ink-quiet">{t("text")}</p>
    </Page>
  );
}
