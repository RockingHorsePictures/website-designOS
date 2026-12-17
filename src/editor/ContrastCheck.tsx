'use client'
import { useFormFields } from '@payloadcms/ui'
import { contrastChecks } from '../design-system/contrast'
import { darkTokenDefaults, tokenDefaults, type TokenName } from '../design-system/tokens'

const names = Object.keys(tokenDefaults) as TokenName[]

// Live contrast of the colour pairs the site uses (src/design-system/contrast.ts), under
// Theme → Colours (and under the dark colours, with `group: 'dark'`). Updates as colours change,
// before saving.
export function ContrastCheck({ group }: { group?: 'dark' }) {
  const values = useFormFields(([fields]) =>
    Object.fromEntries(
      names.map((name) => [name, fields[group ? `${group}.${name}` : name]?.value]),
    ),
  )
  const checks = contrastChecks(values, group === 'dark' ? darkTokenDefaults : tokenDefaults)
  const title = group ? `dos-contrast-title-${group}` : 'dos-contrast-title'
  const low = checks.filter((check) => !check.pass).length
  return (
    <section className="dos-contrast" aria-labelledby={title}>
      <h3 id={title}>{group ? 'Contrast check (dark)' : 'Contrast check'}</h3>
      <p className="dos-contrast__summary" role="status">
        {low
          ? `${low} ${low === 1 ? 'pair is' : 'pairs are'} too low for some visitors to read. Darken the text or lighten the background until each shows Pass.`
          : 'Every pair is readable (WCAG 2.2 AA).'}
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Sample</th>
            <th scope="col">Used for</th>
            <th scope="col">Contrast</th>
            <th scope="col">Result</th>
          </tr>
        </thead>
        <tbody>
          {checks.map((check) => (
            <tr key={`${check.fg}-${check.bg}`} data-pass={check.pass}>
              <td>
                <span
                  className="dos-contrast__sample"
                  style={{
                    color: check.foreground,
                    background: check.background,
                    borderColor: check.min === 3 ? check.foreground : check.background,
                  }}
                  aria-hidden="true"
                >
                  Aa
                </span>
              </td>
              <td>{check.use}</td>
              <td>
                {check.ratio.toFixed(1)}:1 <small>(needs {check.min}:1)</small>
              </td>
              <td>
                <strong className="dos-contrast__result">{check.pass ? 'Pass' : 'Too low'}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
