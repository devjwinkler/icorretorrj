import type { DashboardMetric } from "../components/MetricCard";
import type { PropertyListing } from "./properties.mock";

export function createDashboardMetrics(
  properties: PropertyListing[],
): DashboardMetric[] {
  const published = properties.filter((property) => property.published);
  const sales = properties.filter((property) => property.purpose === "VENDA");
  const rentals = properties.filter((property) => property.purpose === "ALUGUEL");

  return [
    {
      label: "Imóveis cadastrados",
      value: String(properties.length),
      note: "no portfólio",
      icon: "building",
      tone: "blue",
    },
    {
      label: "Imóveis publicados",
      value: String(published.length),
      note: "visíveis no site",
      icon: "eye",
      tone: "gold",
    },
    {
      label: "Imóveis à venda",
      value: String(sales.length),
      note: "finalidade venda",
      icon: "building",
      tone: "slate",
    },
    {
      label: "Imóveis para aluguel",
      value: String(rentals.length),
      note: "finalidade aluguel",
      icon: "layers",
      tone: "green",
    },
  ];
}
