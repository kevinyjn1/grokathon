export const tiles = {
  dark: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  light: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
} as const;

export const palette = {
  dark: {
    canvas: "#0b0b0c",
    route: "#F5B544",
    mute: "#6e6e73",
    ink: "#000000",
  },
  light: {
    canvas: "#F3F0E8",
    route: "#F5B544",
    mute: "#6e6e73",
    ink: "#171A20",
  },
} as const;

export type ResolvedTheme = keyof typeof palette;
