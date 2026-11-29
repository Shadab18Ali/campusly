export const CATEGORIES = ["books", "electronics", "furniture", "clothing", "stationery", "sports", "other"] as const;
export const CONDITIONS = [
  { value: "new", label: "New" },
  { value: "like_new", label: "Like new" },
  { value: "good", label: "Good" },
  { value: "fair", label: "Fair" },
] as const;
export const conditionLabel = (value: string) => CONDITIONS.find((c) => c.value === value)?.label || value;
export const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
export const rupees = (value: number | string) => "₹" + Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 });
