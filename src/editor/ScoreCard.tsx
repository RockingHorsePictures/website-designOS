import { areas, type PageScore } from '../lib/page-score'

const band = (n: number) => (n >= 90 ? 'good' : n >= 60 ? 'fair' : 'poor')

// A page's overall score and its search, answers and trust scores (src/lib/page-score.ts).
export function ScoreCard({ score, label = 'Page score' }: { score: PageScore; label?: string }) {
  return (
    <dl className="dos-score" aria-label={label}>
      <div className={`dos-score__item dos-score__item--overall dos-score--${band(score.score)}`}>
        <dt>Overall</dt>
        <dd>
          {score.score}
          <span>/100</span>
        </dd>
      </div>
      {areas.map((area) => (
        <div
          key={area.key}
          className={`dos-score__item dos-score--${band(score.areas[area.key])}`}
          title={area.description}
        >
          <dt>
            {area.label} <abbr>{area.key.toUpperCase()}</abbr>
          </dt>
          <dd>{score.areas[area.key]}</dd>
        </div>
      ))}
    </dl>
  )
}
