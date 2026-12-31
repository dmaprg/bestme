import { useEffect, useState } from 'react'

/** Up to ten stars: the newest is hollow, earlier ones are solid, then all clear. A timer is used because Windows can turn off CSS animations. */
export function ProgressStars() {
  const [count, setCount] = useState(1)
  useEffect(() => {
    const timer = window.setInterval(() => setCount(value => (value + 1) % 11), 400)
    return () => window.clearInterval(timer)
  }, [])
  return <span aria-hidden="true">{' ' + (count ? '★'.repeat(count - 1) + '✩' : '')}</span>
}
