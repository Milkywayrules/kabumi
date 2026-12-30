import { BillRow, itemOf, MoneyPanel, MonthSums, TurnButton } from "@app/ui";
import { useLoaderData, useNavigate } from "@tanstack/react-router";
import { useFormatter, useTranslations } from "use-intl";
import { Heading, Page } from "../page.tsx";
import { usePrivate } from "../parts/private.ts";
import { useToThing } from "../parts/to-thing.tsx";
import { useWords } from "../say.ts";

const mostParts = 6;
const mostNames = 3;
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
  const { labelOf } = usePrivate();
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

  // The home and the private space can both have the same month.
  const months = new Map<string, number>();
  for (const { month, paidIdr } of ofMonths) months.set(month!, (months.get(month!) ?? 0) + paidIdr);

  const partOf = (paidIdr: number) =>
    paidIdr === 0
      ? thing("noAmount")
      : paidIdr / total < 0.01
        ? t("small")
        : t("part", { part: format.number(paidIdr / total, { style: "percent" }) });
  const go = (to: number) =>
    void navigate({ to: "/things/costs", search: { year: to }, replace: true, resetScroll: false });

  return (
    <Page title={t("title")}>
      <div className="mt-4 flex items-center">
        <h2 aria-live="polite" className="type-display me-auto text-3xl leading-none">
          {year}
        </h2>
        <TurnButton icon="previous" label={t("previous")} onClick={() => go(year - 1)} />
        <TurnButton icon="next" label={t("next")} isEnd={isThisYear} onClick={() => go(year + 1)} />
      </div>
      {paid.length === 0 ? (
        <p className="mt-4 text-ink-quiet">{t("none", { year: String(year) })}</p>
      ) : (
        <div className="mt-4 grid items-start gap-8 md:grid-cols-[1fr_1.4fr]">
          <div className="grid gap-8">
            <div className="grid gap-2">
              <MoneyPanel
                title={isThisYear ? t("paidThisYear") : t("paidIn", { year: String(year) })}
                total={words.money(total)}
                parts={parts}
              />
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
                  .map(([month, share]) => ({
                    key: month,
                    name: words.month(`${month}-01`),
                    share,
                    amount: share === 0 ? thing("noAmount") : words.money(share),
                  }))}
              />
            </section>
          </div>
          <section className="grid gap-3">
            <Heading>{t("things")}</Heading>
            <ul className="grid list-none gap-2">
              {paid.map(({ homeId, whole, paidIdr }) => (
                <BillRow
                  key={whole.id}
                  item={itemOf(whole)}
                  name={whole.name}
                  detail={
                    whole.archivedAt === null ? partOf(paidIdr) : `${partOf(paidIdr)}, ${t("archived")}`
                  }
                  {...(paidIdr > 0 && { amount: words.money(paidIdr) })}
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
