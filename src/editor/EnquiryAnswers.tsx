import type { UIFieldServerComponent } from 'payload'
import { publicForm } from '../lib/form-definitions'
import { questionsOf, readableAnswers, type Questions } from '../lib/enquiry-answers'

// An enquiry's answers, each under its question (src/lib/enquiry-answers.ts). Uses the questions
// kept with the enquiry, then the form as it is now for enquiries from before they were kept.
export const EnquiryAnswers: UIFieldServerComponent = async ({ data, payload }) => {
  const kept = (data?.questions as Questions | null) ?? null
  const formID = typeof data?.form === 'object' ? data?.form?.id : data?.form
  const current =
    !kept && formID
      ? await payload
          .findByID({ collection: 'forms', id: formID, depth: 0 })
          .then((doc) => questionsOf(publicForm(doc as unknown as Record<string, unknown>)))
          .catch(() => null)
      : null
  const answers = readableAnswers(data?.data, kept, current)
  return (
    <section className="dos-answers" aria-labelledby="dos-answers-title">
      <h2 id="dos-answers-title">Answers</h2>
      {answers.length ? (
        <dl>
          {answers.map((answer) => (
            <div key={answer.key} className={`dos-answers__row dos-answers__row--${answer.kind}`}>
              <dt>{answer.label}</dt>
              <dd>
                {answer.kind === 'email' ? (
                  <a href={`mailto:${answer.text}`}>{answer.text}</a>
                ) : answer.kind === 'url' ? (
                  <a href={answer.text} target="_blank" rel="noopener noreferrer nofollow">
                    {answer.text}
                  </a>
                ) : answer.kind === 'tel' ? (
                  <a href={`tel:${answer.text.replace(/[^\d+]/g, '')}`}>{answer.text}</a>
                ) : (
                  answer.text
                )}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>This enquiry has no answers.</p>
      )}
    </section>
  )
}
