import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { effectiveRoutines, effectiveRoutineIds, nextTrainingDay, streakWeeks, lastBW, setsDoneActive } from '../lib/history.js'
import { fmtNum, todayISO, isoOf, weekKey, weekStartOf, weekDayOffset, exCount, DAYS, DAYN } from '../lib/format.js'
import { t, dateLocale } from '../lib/i18n.js'
import { bwSheet, dayOverrideSheet, calendarSheet, startFlow, starterPlanSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import { Button, Row } from '../components/ui.jsx'
import { tappable } from '../lib/use-sheet-keyboard.js'
import { gamifyOn, gamifySummary } from '../lib/gamify.js'

// Home = what to do now + a quick glance. Deep charts & history live in Stats.
export default function Home() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)

  const today = new Date()
  // A weekday can hold several routines. `todayRoutines` is the whole day; `routine` is the
  // first, kept for the one-routine glyph. The derived session name joins them (§9).
  const todayRoutines = effectiveRoutines(S, todayISO())
  const routine = todayRoutines[0] || null
  const todayName = todayRoutines.map(r => r.name).join(' + ')
  const todayOvr = S.dayPlan[todayISO()] !== undefined
  // An open editor on a saved workout (lib/session-edit.js) holds S.active too, but it is not a
  // session in progress: the row takes you back to it as an edit, the way the tab bar does.
  const editingSaved = !!S.active?.editingWorkoutId
  // On a rest day, saying when you train next beats leaving the row as a full stop.
  const next = !S.active && !todayRoutines.length ? nextTrainingDay(S, todayISO()) : null
  const bw = lastBW(S)

  const ws = weekStartOf(S)
  // The first day of this week. Named for the role, not for Monday — which day that is
  // is the setting.
  const wkStart = new Date(today)
  wkStart.setDate(today.getDate() - weekDayOffset(today.getDay(), ws))
  const doneDays = new Set(S.workouts.map(w => w.d))
  // The last session logged for today, if any — what the hero reports instead of asking
  // you to start the one you already did. Last wins, so a second session names itself.
  const doneToday = S.workouts.filter(w => w.d === todayISO()).at(-1) || null
  // One row for the week: each day says whether it was trained, is planned, or is rest, and
  // tapping it opens that day (reschedule, log a missed one). Other weeks live in the calendar,
  // one tap away on the row's header.
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(wkStart); d.setDate(wkStart.getDate() + i)
    const iso = isoOf(d)
    const planned = effectiveRoutineIds(S, iso).length > 0
    return { iso, wd: d.getDay(), num: d.getDate(), today: iso === todayISO(), past: iso < todayISO(),
      state: doneDays.has(iso) ? 'done' : planned ? (S.dayPlan[iso] !== undefined ? 'ovr' : 'plan') : 'rest' }
  })

  const wThisWeek = S.workouts.filter(w => weekKey(w.d, ws) === weekKey(todayISO(), ws)).length
  // Days scheduled, not routines — a combined day counts as 1, matching wThisWeek (one w).
  const plannedPerWeek = Object.values(S.week).filter(ids => ids?.length).length
  // The motivation features (lib/gamify.js): all derived from the history, so a sync, an edit
  // or an import is reflected the next time this renders. Off = the plain streak number.
  const game = useMemo(() => (gamifyOn(S) ? gamifySummary(S) : null), [S])
  const streak = game ? game.streak.current : streakWeeks(S)
  const goal = game ? game.streak.goal : plannedPerWeek
  const todayExercises = todayRoutines.reduce((n, r) => n + (r.ex || []).length, 0)

  // today's session shown right under the week strip
  const onToday = () => { if (S.active) nav('/workout'); else if (todayRoutines.length) startFlow(effectiveRoutineIds(S, todayISO())); else dayOverrideSheet(todayISO()) }

  // What the hero is about: a session in progress, one already done today, today's plan, or rest.
  const mode = S.active ? 'active' : doneToday ? 'done' : routine ? 'plan' : 'rest'

  return <div className="narrow home">
    {/* Home is one question: what do I do today. The answer is the title of the screen — not a
        card among cards — and its button is the only filled one. Once today's session is logged
        it stops asking (issue #4); a session in progress wins, because that one is happening now. */}
    <div className="home-top">
      <div className="home-date">{today.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      <div className="row" style={{ gap: 8, flex: 'none' }}>
        {/* The gym check-in cards (QR membership codes) — one tap on arrival, out of the way the
            rest of the time; folds away with the "Gym check-in" switch in Settings. */}
        {S.checkIn !== false && <button className="iconbtn" onClick={() => nav('/checkin')} aria-label={t('Check in')}><Icon name="qr" /></button>}
        <button className="iconbtn" onClick={() => nav('/settings')} aria-label={t('Settings')}><Icon name="gear" /></button>
      </div>
    </div>
    <div className={'hero ' + mode}>
      <div className="today-row" {...tappable(onToday)}>
        <h1 className="ttl">{S.active ? (editingSaved ? S.active.name : t('{0} — in progress', S.active.name))
          : doneToday ? (doneToday.name ? t('{0} — done', doneToday.name) : t('Workout done'))
          : routine ? todayName : t('Rest day')}</h1>
        <div className="ss">
          {mode === 'plan' && <>{exCount(todayExercises)}{todayOvr ? ' · ' + t('rescheduled') : ''}</>}
          {mode === 'rest' && next && t('Next session: {0}, {1}', t(DAYN[next.weekday]), next.routine.name)}
        </div>
      </div>
      {(mode === 'active' || mode === 'plan') && <Button variant="primary" className="hero-btn" icon={mode === 'active' && editingSaved ? 'pencil' : 'play'} onClick={onToday}>
        {mode === 'active' ? (editingSaved ? t('Edit') : t('Continue workout')) : t('Start workout')}
      </Button>}
      {/* The button above starts today's plan in one tap, and so does Start in the tab bar —
          which is the whole problem when you want something else. This is the door to the Start
          screen (a freestyle session, your other routines), and it starts nothing on its own. */}
      {!S.active && <button className="hero-alt" onClick={() => nav('/workout')}>{t('Choose a different workout')}</button>}
    </div>

    {!S.routines.length && !S.active && (
      <div className="card">
        <div className="row" style={{ gap: 10, marginBottom: 6 }}>
          <span className="lrow-i"><Icon name="sparkles" /></span>
          <div className="big" style={{ fontSize: 22 }}>{t('Welcome!')}</div>
        </div>
        <div className="muted small" style={{ marginBottom: 12 }}>{t('Set up your weekly routine to get going — or load a ready-made starter plan.')}</div>
        <Button variant="primary" icon="sparkles" onClick={starterPlanSheet}>{t('Load starter plan')}</Button>
        <div style={{ height: 8 }} /><Button onClick={() => nav('/plan')}>{t('Build my own plan')}</Button>
      </div>
    )}

    {/* The week, once: the streak and this week's count in one line, the seven days under it.
        A day is a mark, not a number — trained, planned or rest — and opens when tapped. */}
    <div className="card week-card">
      <div className="streak-top" style={{ cursor: 'pointer' }} {...tappable(() => calendarSheet())}>
        <div className="streak-num">
          <span className={'streak-flame' + (streak > 0 ? ' lit' : '')}><Icon name="flame" /></span>
          {t('{0} week streak', streak)}
          {game && game.streak.freezes > 0 && <span className="streak-freezes" title={t('Streak freezes: {0}', game.streak.freezes)} aria-label={t('Streak freezes: {0}', game.streak.freezes)}>
            <Icon name="shield" />{game.streak.freezes}
          </span>}
        </div>
        <div className="week-count"><b>{wThisWeek}{goal ? ' / ' + goal : ''}</b> {t('this week')}</div>
      </div>
      <div className="week">
        {days.map(d => (
          <div key={d.iso} className={'wday ' + d.state + (d.today ? ' today' : '') + (d.past ? ' past' : '')} {...tappable(() => dayOverrideSheet(d.iso))}>
            <div className="lbl">{t(DAYS[d.wd])}</div>
            <div className="num" aria-label={String(d.num)}>{d.state === 'done' && <Icon name="check" />}</div>
          </div>
        ))}
      </div>
    </div>

    {/* The rest is a way in, one plain line each. Charts, level and totals are in Stats. */}
    {(S.showWeightCard !== false || (game && user)) && <div className="sect-b home-list">
      {S.showWeightCard !== false && <Row title={t('Body weight')} onClick={() => bwSheet()} accessory="chevron" value={bw ? fmtNum(bw.w) + ' ' + S.unit : t('Log')} />}
      {/* Friends (views/Friends.jsx): the others on this server who share, opt-in. Only where there
          is a server to share through, and only with the motivation features on. */}
      {game && user && <Row title={t('Friends')} onClick={() => nav('/friends')} accessory="chevron" />}
    </div>}
  </div>
}
