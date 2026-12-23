import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { standings } from '../lib/social.js'
import { loadSocial, publishSocial, unpublishSocial } from '../lib/social-api.js'
import { EXIDX } from '../lib/exercises.js'
import { fmtNum, fmtAgo, exerciseNameText } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import Icon from '../components/Icon.jsx'
import { Button, Segmented, Section, Row, Switch } from '../components/ui.jsx'

// Friends (lib/social.js, api/social.js): the other profiles of this server that share, ranked
// by this week's XP or by all of it, and what they did lately. Sharing is opt-in and reciprocal
// — until you switch it on, this screen only says what would be shared and what never is.

// Switching sharing on publishes at once (so the list that loads next already has you in it);
// switching it off takes everything down before the setting is saved.
async function setSharing(on) {
  const { update } = useStore.getState()
  if (on) {
    update(s => { s.share = true })
    await publishSocial(useStore.getState().S)
  } else {
    await unpublishSocial()
    update(s => { s.share = false })
  }
}

function Board({ people, mode }) {
  const rows = standings(people, mode)
  return <div className="card board">
    {rows.map((r, i) => (
      <div key={i} className={'board-row' + (r.me ? ' me' : '')}>
        <span className={'board-rank' + (r.rank <= 3 ? ' r' + r.rank : '')}>{r.rank}</span>
        <div className="board-who">
          <div className="board-name">{r.name}{r.me && <span className="board-you">{t('You')}</span>}</div>
          <div className="board-sub">
            {t('Level {0}', r.card.level)} · {t(r.card.tier)}
            <span className="board-streak"><Icon name="flame" />{r.card.streak}</span>
            {mode === 'week' && <span>{r.card.weekCount} / {r.card.weekGoal}</span>}
          </div>
        </div>
        <span className="board-xp">{fmtNum(r.score)}<small>XP</small></span>
      </div>
    ))}
  </div>
}

// A PR names the lift in the reader's own language when the exercise is one this app knows;
// a custom exercise falls back to the name its owner published.
const liftName = e => (EXIDX[e.ex] ? exerciseNameText(EXIDX[e.ex]) : e.exName) || t('Unknown exercise')
const FEED_SHOWN = 20

const liftLine = (e, unit) => liftName(e) + (e.w > 0 ? ' · ' + fmtNum(e.w) + ' ' + (e.unit || unit) : '')

// One row per workout, with the PRs made in it listed underneath — a session with four PRs is
// one piece of news, not five. A PR whose workout is not in the feed stands on its own.
export function feedRows(feed) {
  const rows = []
  const byWorkout = new Map()
  for (const e of feed) if (e.kind === 'workout') { const row = { ...e, lifts: [] }; byWorkout.set(e.who + '|' + e.t, row); rows.push(row) }
  for (const e of feed) {
    if (e.kind !== 'pr') continue
    const home = byWorkout.get(e.who + '|' + e.t)
    if (home) home.lifts.push(e); else rows.push({ ...e, lifts: [] })
  }
  return rows.sort((a, b) => b.t - a.t)
}

function Feed({ feed, unit }) {
  if (!feed.length) return <div className="card muted small">{t('Nothing yet. Finished workouts and new PRs show up here.')}</div>
  return <div className="card feed">
    {feedRows(feed).slice(0, FEED_SHOWN).map(e => (
      <div key={e.who + e.id} className="feed-row">
        <span className={'feed-i ' + (e.kind === 'pr' || e.lifts.length ? 'pr' : 'workout')}><Icon name={e.kind === 'pr' || e.lifts.length ? 'trophy' : 'dumbbell'} /></span>
        <div className="feed-m">
          <div className="feed-t">{e.kind === 'pr' ? t('{0} hit a new PR', e.who) : t('{0} finished a workout', e.who)}</div>
          <div className="feed-s">
            {e.kind === 'pr' ? liftLine(e, unit) : [e.name, t('+{0} XP', fmtNum(e.xp))].filter(Boolean).join(' · ')}
            {' · '}{fmtAgo(e.t)}
          </div>
          {e.lifts.map(l => <div key={l.id} className="feed-pr"><Icon name="trophy" />{liftLine(l, unit)}</div>)}
        </div>
      </div>
    ))}
  </div>
}

export default function Friends() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const update = useStore(s => s.update)
  const [data, setData] = useState(null)
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState('week')
  const sharing = S.share === true

  const load = () => loadSocial().then(d => { setData(d); setError(false) }).catch(() => setError(true))
  useEffect(() => { if (user) load() }, [user, sharing])

  const toggle = async on => {
    setBusy(true)
    try { await setSharing(on); await load() }
    catch (e) { useUI.getState().toast(t('Could not reach the server. Try again.')) }
    finally { setBusy(false) }
  }

  return <div className="narrow">
    <div className="hdr">
      <button className="iconbtn" onClick={() => nav('/home')} aria-label={t('Home')}><Icon name="chevronLeft" /></button>
      <div style={{ flex: 1 }}>
        <h1 style={{ fontSize: 28 }}>{t('Friends')}</h1>
        <div className="sub">{t('Everyone on this server who shares')}</div>
      </div>
    </div>

    {!user ? <div className="card muted small">{t('Friends need a server: sign in to share your progress and see the others.')}</div>
      : !sharing ? <div className="card">
        <div className="row" style={{ gap: 10, marginBottom: 8 }}>
          <span className="lrow-i" style={{ '--tint': 'var(--orange)' }}><Icon name="flame" /></span>
          <div className="big" style={{ fontSize: 20 }}>{t('Train together')}</div>
        </div>
        <p className="muted small" style={{ marginBottom: 10 }}>
          {t('Share your level, XP, streak, weekly progress, finished workouts and PRs with the other people on this server, and see theirs.')}
        </p>
        <div className="muted small row" style={{ gap: 6, alignItems: 'flex-start', marginBottom: 14 }}>
          <Icon name="lock" style={{ fontSize: 14, flex: 'none', marginTop: 2 }} />
          <span>{t('Never shared: body weight, photos, videos, notes and your routines.')}</span>
        </div>
        {data && data.others > 0 && <p className="small accent" style={{ marginBottom: 12 }}>
          {t(data.others === 1 ? '{0} person is sharing already.' : '{0} people are sharing already.', data.others)}
        </p>}
        <Button variant="primary" icon="check" onClick={() => toggle(true)} disabled={busy}>{t('Start sharing')}</Button>
      </div>
      : <>
        <Segmented options={[{ value: 'week', label: t('This week') }, { value: 'all', label: t('All time') }]} value={mode} onChange={setMode} />
        <div style={{ height: 10 }} />
        {error && !data ? <div className="card muted small">{t('Could not reach the server. Try again.')}</div>
          : !data ? null : <>
            <Board people={data.people} mode={mode} />
            {data.people.length < 2 && <div className="muted small" style={{ margin: '-4px 4px 12px' }}>{t('Nobody else is sharing yet. Ask them to switch it on under Friends.')}</div>}
            <h4 className="sec">{t('Recent activity')}</h4>
            <Feed feed={data.feed} unit={S.unit} />
          </>}
        <Section title={t('Sharing')} footer={t('Never shared: body weight, photos, videos, notes and your routines.')}>
          <Row icon="personCircle" iconTint="var(--blue)" title={t('Share my progress')}>
            <Switch checked onChange={() => toggle(false)} disabled={busy} />
          </Row>
          <Row icon="bell" iconTint="var(--red)" title={t("Notify me of friends' PRs")} subtitle={t('Needs push notifications switched on in Settings.')}>
            <Switch checked={S.shareNotify !== false} onChange={v => update(s => { s.shareNotify = v })} />
          </Row>
        </Section>
      </>}
  </div>
}
