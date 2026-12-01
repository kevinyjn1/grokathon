export const tiles = {
  dark: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  light: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
} as const;

export const palette = {
  dark: {
    canvas: "#0E0F12",
    route: "#C9A24A",
    ink: "#171A20",
  },
  light: {
    canvas: "#F3F0E8",
    route: "#B8912E",
    ink: "#171A20",
  },
} as const;

export type ResolvedTheme = keyof typeof palette;
