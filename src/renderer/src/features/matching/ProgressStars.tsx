import { useEffect, useState } from 'react'

// A timer is used because Windows can turn off CSS animations.
function useSteps() {
  const [count, setCount] = useState(1)
  useEffect(() => {
    const timer = window.setInterval(() => setCount(value => (value + 1) % 11), 400)
    return () => window.clearInterval(timer)
  }, [])
  return count
}

/** Up to ten stars: the newest is hollow, earlier ones are solid, then all clear. */
export function ProgressStars() {
  const count = useSteps()
  return <span aria-hidden="true">{' ' + (count ? '★'.repeat(count - 1) + '✩' : '')}</span>
}

/** Up to ten dots, then all clear. */
export function ProgressDots() {
  return <span aria-hidden="true">{' ' + '.'.repeat(useSteps())}</span>
}
