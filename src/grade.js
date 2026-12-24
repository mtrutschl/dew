// "What do I need on the rest of the course to finish with X%?"

/**
 * @param {{name:string, weight:number, score:number|null}[]} components
 *   weight and score are percentages; score is null for work not graded yet.
 * @param {number} target the final course percentage wanted
 */
export function requiredScore(components, target) {
  let totalWeight = 0;
  let gradedWeight = 0;
  let earned = 0;
  for (const c of components) {
    const weight = Number(c.weight) || 0;
    totalWeight += weight;
    if (c.score != null && c.score !== '' && Number.isFinite(Number(c.score))) {
      gradedWeight += weight;
      earned += (weight * Number(c.score)) / 100;
    }
  }
  const remainingWeight = totalWeight - gradedWeight;
  const needed = (target * totalWeight) / 100 - earned;
  const round = (n) => Math.round(n * 100) / 100;

  return {
    totalWeight: round(totalWeight),
    remainingWeight: round(remainingWeight),
    // Average so far on graded work, or null if nothing is graded.
    currentAverage: gradedWeight > 0 ? round((earned / gradedWeight) * 100) : null,
    // Average needed on everything not graded yet, or null if nothing is left.
    required: remainingWeight > 0 ? round((needed / remainingWeight) * 100) : null,
    // Final grade if every remaining item scores 100.
    maxPossible: totalWeight > 0 ? round(((earned + remainingWeight) / totalWeight) * 100) : null,
    // Final grade if every remaining item scores 0.
    minPossible: totalWeight > 0 ? round((earned / totalWeight) * 100) : null,
    achievable: remainingWeight > 0 ? needed <= remainingWeight + 1e-9 : needed <= 1e-9,
    secured: needed <= 1e-9,
  };
}

/** Required average for each letter grade on a scale like { A: 90, B: 80 }. */
export function gradeTargets(components, scale = { A: 90, B: 80, C: 70, D: 60 }) {
  return Object.fromEntries(Object.entries(scale).map(([letter, cutoff]) => [letter, requiredScore(components, cutoff)]));
}
