// Product photos for the four D-Robotics development boards in the catalog.
// The X3 page includes separate views of the module and its carrier.
export const boardPages = {
  "rdk-x3": "https://en.d-robotics.cc/rdkx3",
  "rdk-x3-module": "https://en.d-robotics.cc/rdkx3",
  "rdk-x5": "https://en.d-robotics.cc/rdkx5",
  "rdk-s100": "https://en.d-robotics.cc/rdks100",
} as const;

export function rdkBoardPage(id: string): string | undefined {
  return Object.hasOwn(boardPages, id) ? boardPages[id as keyof typeof boardPages] : undefined;
}
