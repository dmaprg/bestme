import { useEffect, useState } from 'react'

/** One to ten dots, then again from one. A timer is used because Windows can turn off CSS animations. */
export function ProgressDots() {
  const [count, setCount] = useState(1)
  useEffect(() => {
    const timer = window.setInterval(() => setCount(value => value % 10 + 1), 400)
    return () => window.clearInterval(timer)
  }, [])
  return <span aria-hidden="true">{' ' + '.'.repeat(count)}</span>
}
