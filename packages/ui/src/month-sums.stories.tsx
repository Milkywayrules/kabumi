import type { Meta, StoryObj } from "@storybook/react-vite";
import { MonthSums } from "./month-sums.tsx";

const meta = {
  component: MonthSums,
  args: {
    months: [
      { key: "2026-10", name: "Oktober", share: 999_500, amount: "Rp\u00a0999.500" },
      { key: "2026-11", name: "November", share: 1_250_000, amount: "Rp\u00a01.250.000" },
      { key: "2026-12", name: "Desember", share: 5_400_000, amount: "Rp\u00a05.400.000" },
    ],
  },
} satisfies Meta<typeof MonthSums>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Year: Story = {};
/** Somebody noted a payment without its amount. */
export const NoAmount: Story = {
  args: { months: [{ key: "2026-12", name: "Desember", share: 0, amount: "Jumlah tidak dicatat" }] },
};
