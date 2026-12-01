export const tiles = {
  dark: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  light: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
} as const;

export const palette = {
  dark: {
    canvas: "#121212",
    route: "#FFD447",
    ink: "#1A1406",
  },
  light: {
    canvas: "#F4F4F9",
    route: "#6E5200",
    ink: "#1A1406",
  },
} as const;

export type ResolvedTheme = keyof typeof palette;
