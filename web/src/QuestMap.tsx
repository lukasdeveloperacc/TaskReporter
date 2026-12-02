import { STAGES } from '../../shared/contract.ts'

export const CHAPTERS = STAGES.filter((stage) => stage !== '중단')

/** Reported stage starts with a known word and may carry detail after it, e.g. "구현 1단계 마무리". */
export function chapterOf(stage?: string | null): { index: number; stopped: boolean; detail: string } {
  const text = stage?.trim() ?? ''
  const stopped = text.startsWith('중단')
  const index = CHAPTERS.findIndex((chapter) => text.startsWith(chapter))
  const word = stopped ? '중단' : CHAPTERS[index] ?? ''
  return { index, stopped, detail: text.slice(word.length).trim() }
}

export function QuestMap({ stage, ended }: { stage?: string | null; ended: boolean }) {
  const { index, stopped, detail } = chapterOf(stage)
  const finished = !stopped && CHAPTERS[index] === '완료'
  return <section className={`quest-map${stopped ? ' quest-map--stopped' : ''}`} aria-label="임무 진행 단계">
    <ol className="quest-map__track">
      {CHAPTERS.map((chapter, i) => {
        const state = finished || (!stopped && i < index) ? 'done' : !stopped && i === index ? 'current' : 'next'
        return <li key={chapter} className={`quest-map__step quest-map__step--${state}`} aria-current={state === 'current' ? 'step' : undefined}>
          <span className="quest-map__node" aria-hidden="true">{state === 'done' ? '✓' : i + 1}</span>
          <span className="quest-map__label">{chapter}</span>
          {state === 'current' && <span className="quest-map__here">현재 단계</span>}
        </li>
      })}
    </ol>
    <p className="quest-map__caption">
      {stopped ? '임무 중단' : finished ? '임무 완료' : index < 0 ? (detail || '단계 미보고') : `${index + 1}단계 · ${CHAPTERS[index]}`}
      {detail && (stopped || index >= 0) && <span> — {detail}</span>}
      {ended && !finished && !stopped && <span> (종료된 실행)</span>}
    </p>
  </section>
}
