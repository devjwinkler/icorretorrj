export interface IdentidadeVisual {
  primaryColor: string;
  secondaryColor: string;
  highlightColor: string;
}

export const IDENTIDADE_VISUAL_PADRAO = {
  primaryColor: "#10243B",
  secondaryColor: "#FFFFFF",
  highlightColor: "#C69A45",
} as const satisfies IdentidadeVisual;

const COLOR_VARIABLES = [
  "--icorretor-primary",
  "--icorretor-primary-strong",
  "--icorretor-primary-hover",
  "--icorretor-primary-soft",
  "--icorretor-on-primary",
  "--icorretor-on-primary-muted",
  "--icorretor-secondary",
  "--icorretor-secondary-hover",
  "--icorretor-secondary-soft",
  "--icorretor-secondary-strong",
  "--icorretor-secondary-border",
  "--icorretor-on-secondary",
  "--icorretor-highlight",
  "--icorretor-highlight-soft",
  "--icorretor-highlight-strong",
  "--icorretor-highlight-border",
] as const;

type ThemeStyle = Pick<CSSStyleDeclaration, "setProperty" | "removeProperty">;

function normalizarCor(value: string): string {
  if (!/^#[0-9A-Fa-f]{6}$/.test(value)) {
    throw new Error("A identidade visual contém uma cor inválida.");
  }

  return value.toUpperCase();
}

function misturarCor(color: string, percentage: number, withColor: string): string {
  return `color-mix(in srgb, ${color} ${percentage}%, ${withColor})`;
}

function obterLuminancia(hex: string): number {
  const channels = [1, 3, 5].map((index) => {
    const channel = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function obterCorTextoContraste(background: string): string {
  const luminance = obterLuminancia(background);
  const whiteContrast = 1.05 / (luminance + 0.05);
  const navyLuminance = obterLuminancia("#10243B");
  const navyContrast =
    (Math.max(luminance, navyLuminance) + 0.05) /
    (Math.min(luminance, navyLuminance) + 0.05);

  return whiteContrast >= navyContrast ? "#FFFFFF" : "#10243B";
}

function eIdentidadePadrao(identidade: IdentidadeVisual): boolean {
  return (
    identidade.primaryColor === IDENTIDADE_VISUAL_PADRAO.primaryColor &&
    identidade.secondaryColor === IDENTIDADE_VISUAL_PADRAO.secondaryColor &&
    identidade.highlightColor === IDENTIDADE_VISUAL_PADRAO.highlightColor
  );
}

export function restaurarIdentidadeVisualPadrao(
  style: ThemeStyle = document.documentElement.style,
): void {
  COLOR_VARIABLES.forEach((variable) => style.removeProperty(variable));
}

export function aplicarIdentidadeVisual(
  identidadeVisual: IdentidadeVisual,
  style: ThemeStyle = document.documentElement.style,
): void {
  const colors = {
    primaryColor: normalizarCor(identidadeVisual.primaryColor),
    secondaryColor: normalizarCor(identidadeVisual.secondaryColor),
    highlightColor: normalizarCor(identidadeVisual.highlightColor),
  };

  if (eIdentidadePadrao(colors)) {
    restaurarIdentidadeVisualPadrao(style);
    return;
  }

  const primaryText = obterCorTextoContraste(colors.primaryColor);
  const secondaryText = obterCorTextoContraste(colors.secondaryColor);
  const primaryIsDark = obterLuminancia(colors.primaryColor) < 0.35;
  const secondaryIsDark = obterLuminancia(colors.secondaryColor) < 0.35;
  const mutedTextColor = misturarCor(primaryText, 72, colors.primaryColor);

  style.setProperty("--icorretor-primary", colors.primaryColor);
  style.setProperty(
    "--icorretor-primary-strong",
    misturarCor(colors.primaryColor, 76, "#000000"),
  );
  style.setProperty(
    "--icorretor-primary-hover",
    misturarCor(
      colors.primaryColor,
      88,
      primaryIsDark ? "#FFFFFF" : "#000000",
    ),
  );
  style.setProperty(
    "--icorretor-primary-soft",
    misturarCor(colors.primaryColor, 8, "#FFFFFF"),
  );
  style.setProperty("--icorretor-on-primary", primaryText);
  style.setProperty("--icorretor-on-primary-muted", mutedTextColor);

  style.setProperty("--icorretor-secondary", colors.secondaryColor);
  style.setProperty(
    "--icorretor-secondary-hover",
    misturarCor(
      colors.secondaryColor,
      92,
      secondaryIsDark ? "#FFFFFF" : "#000000",
    ),
  );
  style.setProperty(
    "--icorretor-secondary-soft",
    misturarCor(colors.secondaryColor, 10, "#FFFFFF"),
  );
  style.setProperty("--icorretor-secondary-strong", secondaryText);
  style.setProperty(
    "--icorretor-secondary-border",
    misturarCor(colors.secondaryColor, 35, "#CBD5E1"),
  );
  style.setProperty("--icorretor-on-secondary", secondaryText);

  style.setProperty("--icorretor-highlight", colors.highlightColor);
  style.setProperty(
    "--icorretor-highlight-soft",
    misturarCor(colors.highlightColor, 10, "#FFFFFF"),
  );
  style.setProperty(
    "--icorretor-highlight-strong",
    misturarCor(colors.highlightColor, 45, "#10243B"),
  );
  style.setProperty(
    "--icorretor-highlight-border",
    misturarCor(colors.highlightColor, 35, "#FFFFFF"),
  );
}
