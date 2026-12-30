import type { Meta, StoryObj } from "@storybook/react-vite";
import { TurnButton } from "./turn-button.tsx";

const meta = {
  component: TurnButton,
  args: { icon: "previous", label: "Tahun sebelumnya", onClick: () => undefined },
} satisfies Meta<typeof TurnButton>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Back: Story = {};
export const End: Story = { args: { icon: "next", label: "Tahun berikutnya", isEnd: true } };
