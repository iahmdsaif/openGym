import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { effectiveRoutines, effectiveRoutineIds, nextTrainingDay, streakWeeks, lastBW, setsDoneActive } from '../lib/history.js'
import { fmtNum, todayISO, isoOf, weekKey, weekStartOf, weekDayOffset, exCount, DAYS, DAYN } from '../lib/format.js'
import { t, dateLocale } from '../lib/i18n.js'
import { bwSheet, dayOverrideSheet, calendarSheet, startFlow, starterPlanSheet, bwDeltaColor } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import { Button, Row } from '../components/ui.jsx'
import { tappable } from '../lib/use-sheet-keyboard.js'
import { glyphOf } from '../lib/glyphs.js'
import { gamifyOn, gamifySummary } from '../lib/gamify.js'
import { XpBar } from '../components/Celebrate.jsx'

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
  const prevBW = S.bodyweight.length > 1 ? S.bodyweight[S.bodyweight.length - 2] : null
  const delta = bw && prevBW ? bw.w - prevBW.w : null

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
  const heroIcon = S.active ? (editingSaved ? 'pencil' : 'timer') : doneToday ? 'checkCircle' : routine ? glyphOf(routine.emoji) : 'moon'

  return <div className="narrow home">
    <div className="hdr">
      <div><h1>{user ? t('Hi {0}', user.name) : 'openGym'}</h1><div className="sub">{today.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</div></div>
      <div className="row" style={{ gap: 8, flex: 'none' }}>
        {/* The gym check-in cards (QR membership codes) — one tap on arrival, out of the way the
            rest of the time; folds away with the "Gym check-in" switch in Settings. */}
        {S.checkIn !== false && <button className="iconbtn" onClick={() => nav('/checkin')} aria-label={t('Check in')}><Icon name="qr" /></button>}
        <button className="iconbtn" onClick={() => nav('/settings')} aria-label={t('Settings')}><Icon name="gear" /></button>
      </div>
    </div>

    {/* Home is one question: what do I do today. The answer is the largest thing on the screen
        and its button is the only filled one. Once today's session is logged it stops asking
        (issue #4); a session in progress wins, because that one is happening right now. */}
    <div className={'card hero ' + mode}>
      <div className="today-row" {...tappable(onToday)}>
        <span className="hero-i"><Icon name={heroIcon} /></span>
        <div style={{ minWidth: 0 }}>
          <div className="lbl2">{t('Today')}</div>
          <div className="ttl">{S.active ? (editingSaved ? S.active.name : t('{0} — in progress', S.active.name))
            : doneToday ? (doneToday.name ? t('{0} — done', doneToday.name) : t('Workout done'))
            : routine ? todayName : t('Rest day')}</div>
          <div className="ss">
            {mode === 'plan' && <>{exCount(todayExercises)}{todayOvr ? ' · ' + t('rescheduled') : ''}</>}
            {mode === 'rest' && next && t('Next session: {0}, {1}', t(DAYN[next.weekday]), next.routine.name)}
          </div>
        </div>
      </div>
      {(mode === 'active' || mode === 'plan') && <Button variant="primary" className="hero-btn" icon={mode === 'active' ? (editingSaved ? 'pencil' : 'play') : 'play'} onClick={onToday}>
        {mode === 'active' ? (editingSaved ? t('Edit') : t('Continue workout')) : t('Start workout')}
      </Button>}
      {/* The button above starts today's plan in one tap, and so does Start in the tab bar —
          which is the whole problem when you want something else. This is the door to the Start
          screen (a freestyle session, your other routines), and it starts nothing on its own. */}
      {!S.active && (mode === 'plan'
        ? <button className="hero-alt" onClick={() => nav('/workout')}>{t('Choose a different workout')}</button>
        : <Button className="hero-btn" icon="reset" onClick={() => nav('/workout')}>{t('Choose a different workout')}</Button>)}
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

    {/* The week, once: the streak in its header, the seven days under it. */}
    <div className="card">
      <div className="streak-top" style={{ cursor: 'pointer' }} {...tappable(() => calendarSheet())}>
        <div className="streak-num">
          <span className={'streak-flame' + (streak > 0 ? ' lit' : '')}><Icon name="flame" /></span>
          {t('{0} week streak', streak)}
        </div>
        <div className="row" style={{ gap: 10 }}>
          {game && game.streak.freezes > 0 && <span className="streak-freezes" title={t('Streak freezes: {0}', game.streak.freezes)} aria-label={t('Streak freezes: {0}', game.streak.freezes)}>
            <Icon name="shield" />{game.streak.freezes}
          </span>}
          <Icon name="calendar" className="chev" style={{ fontSize: 20 }} />
        </div>
      </div>
      <div className="week">
        {days.map(d => (
          <div key={d.iso} className={'wday ' + d.state + (d.today ? ' today' : '') + (d.past ? ' past' : '')} {...tappable(() => dayOverrideSheet(d.iso))}>
            <div className="lbl">{t(DAYS[d.wd])}</div>
            <div className="num">{d.state === 'done' ? <Icon name="check" /> : d.num}</div>
          </div>
        ))}
      </div>
      <div className="week-sub">
        <b>{wThisWeek}{goal ? ' / ' + goal : ''}</b> {t('this week')}
        {game && !game.streak.goalMet && game.streak.current > 0 && <> · {t('{0} more this week to keep your streak', game.streak.goal - game.streak.thisWeek)}</>}
      </div>
      {game && <div className="streak-level">
        <b>{t('Level {0}', game.level.level)} · {t(game.level.tier)}</b>
        <XpBar from={game.level.pct} to={game.level.pct} />
        <span>{t('{0} XP to level {1}', fmtNum(game.level.toNext), game.level.level + 1)}</span>
      </div>}
    </div>

    {/* The rest is a glance and a way in, one line each. The charts are in Stats. */}
    {(S.showWeightCard !== false || (game && user)) && <div className="sect-b home-list">
      {S.showWeightCard !== false && <Row icon="scale" iconTint="var(--green)" title={t('Body weight')} onClick={() => bwSheet()} accessory="chevron"
        subtitle={!bw ? t('No entries yet — log your weight to start the curve.')
          : S.targetW ? (Math.abs(S.targetW - bw.w) < 0.05 ? t('Goal') + ' · ' + t('reached!') : t(S.targetW > bw.w ? '{0} to gain' : '{0} to lose', fmtNum(Math.abs(S.targetW - bw.w)) + ' ' + S.unit))
          : null}
        value={bw ? <span className="home-bw">
          {fmtNum(bw.w)} {S.unit}
          {/* only when it actually moved — an unchanged weight used to read as "− 0" */}
          {!!delta && <small style={{ color: bwDeltaColor(delta, bw.w) }}><Icon name={delta > 0 ? 'arrowUp' : 'arrowDown'} />{fmtNum(Math.abs(delta))}</small>}
        </span> : t('Log')} />}
      {/* Friends (views/Friends.jsx): the others on this server who share, opt-in. Only where there
          is a server to share through, and only with the motivation features on. */}
      {game && user && <Row icon="trophy" iconTint="var(--orange)" title={t('Friends')} subtitle={t('Leaderboard and activity')} onClick={() => nav('/friends')} accessory="chevron" />}
    </div>}
  </div>
}
