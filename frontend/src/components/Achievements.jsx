import Icon from './Icon.jsx'
import { XpBar } from './Celebrate.jsx'
import { achievementCount } from '../lib/achievements.js'
import { fmtNum } from '../lib/format.js'
import { t } from '../lib/i18n.js'

// The badge grid on Stats (lib/achievements.js): one tile per family, showing the tier reached
// on its medal, and the count on the way to the next one. A family with nothing reached yet is
// drawn locked rather than hidden, so what there is to earn is visible from the first day.
// The medal's colour steps up with the tiers: bronze, silver, gold, then the accent.
const RANKS = ['bronze', 'silver', 'gold', 'top']
const rankOf = a => (a.unlocked ? RANKS[Math.min(RANKS.length - 1, Math.floor(((a.unlocked - 1) / a.tiers.length) * RANKS.length))] : 'locked')

export default function Achievements({ list }) {
  const { unlocked, total } = achievementCount(list)
  return <div className="card">
    <div className="row between" style={{ alignItems: 'baseline' }}>
      <h2>{t('Achievements')}</h2>
      <span className="muted small">{t('{0} of {1} unlocked', unlocked, total)}</span>
    </div>
    <div className="badges">
      {list.map(a => (
        <div key={a.id} className={'badge ' + rankOf(a)} title={t(a.hint || a.name)}>
          <span className="badge-medal"><Icon name={a.icon} /></span>
          <div className="badge-tier">{a.reached == null ? '—' : fmtNum(a.reached)}</div>
          <div className="badge-name">{t(a.name)}</div>
          <XpBar from={a.pct} to={a.pct} />
          <div className="badge-prog">{a.next == null ? fmtNum(a.value) : fmtNum(a.value) + ' / ' + fmtNum(a.next)}</div>
        </div>
      ))}
    </div>
  </div>
}
