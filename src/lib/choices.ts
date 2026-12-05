import type { ChoiceGroup } from "./types";

/**
 * The picked option labels, in group order, or null when the picks don't fit the product's groups
 * (exactly one valid pick per group). Shared by the cart (browser) and the order action (server).
 */
export function choiceLabelsFor(groups: ChoiceGroup[], picks: number[] = []) {
  if (picks.length !== groups.length) return null;
  const labels = groups.map((g, i) => g.options[picks[i]]);
  return labels.every((l) => typeof l === "string") ? labels : null;
}
