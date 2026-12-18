// The score trend on Overview (src/editor/HealthHistory.tsx). Pure: scores are 0–100, oldest
// first; points are placed in a width × height box with `pad` kept clear for the end dot.
export type TrendPoint = { x: number; y: number; score: number }

export function trendPoints(
  scores: number[],
  width: number,
  height: number,
  pad = 4,
): TrendPoint[] {
  if (!scores.length) return []
  const step = scores.length > 1 ? (width - pad * 2) / (scores.length - 1) : 0
  return scores.map((score, i) => ({
    x: scores.length > 1 ? pad + i * step : width / 2,
    y: pad + ((100 - Math.max(0, Math.min(100, score))) / 100) * (height - pad * 2),
    score,
  }))
}

export const trendPath = (points: TrendPoint[]) =>
  points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')

// The point nearest an x position (the crosshair snaps to it).
export function nearestPoint(points: TrendPoint[], x: number): number {
  let best = 0
  for (let i = 1; i < points.length; i++)
    if (Math.abs(points[i].x - x) < Math.abs(points[best].x - x)) best = i
  return best
}

// "Up 4 since the previous check" / "Down 3 …" / "No change …"; null with one run.
export function scoreChange(scores: number[]): { change: number; text: string } | null {
  if (scores.length < 2) return null
  const change = scores[scores.length - 1] - scores[scores.length - 2]
  return {
    change,
    text:
      change > 0
        ? `Up ${change} since the previous check`
        : change < 0
          ? `Down ${-change} since the previous check`
          : 'No change since the previous check',
  }
}
