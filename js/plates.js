// Kept apart from the 3D code so logging never depends on it.
/** Plates for each side of the bar, heaviest first. remainder: kg that cannot be loaded, negative when kg is under the bar. */
export function platesFor(kg, { bar = 20, available = [25, 20, 15, 10, 5, 2.5, 1.25] } = {}) {
  const U = 200; // whole numbers of 5 g avoid float noise
  const total = Math.round((Number(kg) || 0) * U), empty = Math.round(bar * U);
  const sizes = [...available].filter((p) => p > 0).sort((a, b) => b - a);
  const perSide = [];
  let left = total - empty;
  for (const p of sizes) for (const pair = Math.round(p * U) * 2; left >= pair; left -= pair) perSide.push(p);
  return { perSide, bar, remainder: left / U };
}
