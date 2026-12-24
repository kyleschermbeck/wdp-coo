'use client'

import { useState } from 'react'
import { FollowUpsCard } from './FollowUpsCard'

// One line in Today's "Do next" list. Opening it shows the follow-ups with their one-tap marks.
export function FollowUpsRow({ initial }: { initial: number }) {
  const [n, setN] = useState(initial)
  return (
    <details className="fu">
      <summary className="wi-row">
        <div className="nc-top"><span className="area wholesale">Wholesale</span><span className="pill red">Due today</span></div>
        <div className="nc-title">{n === 0 ? 'Follow-ups are done for today' : `Send ${n} follow-up${n === 1 ? '' : 's'}`}</div>
        <div className="nc-ref">Open to see them and mark each one</div>
      </summary>
      <FollowUpsCard onCount={setN} />
    </details>
  )
}
