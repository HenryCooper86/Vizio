// Starts loading the 3D tab before it is opened (R193): called when a pointer
// or the keyboard reaches its tab button, so by the click the panel's code,
// three.js and MuJoCo's engine are already on their way. Everything is a
// dynamic import, so none of it is in the main bundle, and nothing is asked
// for more than once. The robot's meshes are the worker's to fetch (it knows
// which robot), and start as soon as the tab opens, alongside the engine.

let warmed = false;

export function warmSim3d(): void {
  if (warmed) return;
  warmed = true;
  void import("./Sim3DPanel").catch(() => {});
  void import("./ArmView").catch(() => {});
  void import("./warmEngine").then((m) => m.warmEngine()).catch(() => {});
}
