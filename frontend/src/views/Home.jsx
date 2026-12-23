import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { effectiveRoutines, effectiveRoutineIds, nextTrainingDay, streakWeeks, lastBW, setsDoneActive } from '../lib/history.js'
import { fmtNum, todayISO, weekKey, weekStartOf, exerciseNameText, DAYN } from '../lib/format.js'
import { t, dateLocale } from '../lib/i18n.js'
import { bwSheet, dayOverrideSheet, calendarSheet, startFlow, starterPlanSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import { Button, Row } from '../components/ui.jsx'
import { tappable } from '../lib/use-sheet-keyboard.js'
import { gamifyOn, gamifySummary } from '../lib/gamify.js'
import { EXIDX } from '../lib/exercises.js'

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

  // The last session logged for today, if any — what the hero reports instead of asking
  // you to start the one you already did. Last wins, so a second session names itself.
  const doneToday = S.workouts.filter(w => w.d === todayISO()).at(-1) || null
  // The motivation features (lib/gamify.js): all derived from the history, so a sync, an edit
  // or an import is reflected the next time this renders. Off = the plain streak number.
  const game = useMemo(() => (gamifyOn(S) ? gamifySummary(S) : null), [S])
  const streak = game ? game.streak.current : streakWeeks(S)
  // today's session: resume it, start it, or — on a rest day — open the day to plan one
  const onToday = () => { if (S.active) nav('/workout'); else if (todayRoutines.length) startFlow(effectiveRoutineIds(S, todayISO())); else dayOverrideSheet(todayISO()) }

  // What the poster is about: a session in progress, one already done today, today's plan, or rest.
  const mode = S.active ? 'active' : doneToday ? 'done' : routine ? 'plan' : 'rest'
  const title = S.active ? S.active.name : doneToday ? (doneToday.name || t('Workout done')) : routine ? todayName : t('Rest day')
  // The exercises of that session, by name — what you are about to do (or did), not a count.
  const exIds = S.active ? S.active.entries.map(e => e.id)
    : doneToday ? (doneToday.entries || []).map(e => e.id)
    : todayRoutines.flatMap(r => (r.ex || []).map(e => e.id))
  const exNames = [...new Set(exIds)].map(id => (EXIDX[id] ? exerciseNameText(EXIDX[id]) : null)).filter(Boolean)
  // The title fills the poster's width: its size follows the longest word, so "Legs" is huge and
  // "Oberkörper" still fits on its line.
  const longest = Math.max(4, ...String(title).split(/\s+/).map(w => w.length))
  // This week as one segment per planned workout: done, the one in front of you, still to come.
  const ws = weekStartOf(S)
  const doneThisWeek = game ? game.streak.thisWeek : S.workouts.filter(w => weekKey(w.d, ws) === weekKey(todayISO(), ws)).length
  const goal = game ? game.streak.goal : Object.values(S.week).filter(ids => ids?.length).length || 1
  const segments = Math.min(7, Math.max(goal, doneThisWeek))

  return <div className="narrow home">
    {/* Home is one question — what do I do today — answered as a poster: the session's name as
        large as it will go, what is in it, and one round button on its corner. The colour says
        the state: accent for a session to start, orange for one in progress, quiet once it is
        done or on a rest day (issue #4: a finished day stops asking). */}
    <div className={'poster ' + mode} style={{ '--ch': longest }}>
      <div className="poster-top">
        {/* The streak is one number, the way Duolingo carries it. It opens the calendar. */}
        <button className="streak-chip" onClick={() => calendarSheet()} aria-label={t('{0} week streak', streak)}>
          <Icon name="flame" />{streak}
        </button>
        <div className="row" style={{ gap: 2, flex: 'none' }}>
          {/* Friends (views/Friends.jsx): opt-in, and only where there is a server to share through. */}
          {game && user && <button className="iconbtn" onClick={() => nav('/friends')} aria-label={t('Friends')}><Icon name="trophy" /></button>}
          {/* The gym check-in cards (QR membership codes); folds away with its switch in Settings. */}
          {S.checkIn !== false && <button className="iconbtn" onClick={() => nav('/checkin')} aria-label={t('Check in')}><Icon name="qr" /></button>}
          <button className="iconbtn" onClick={() => nav('/settings')} aria-label={t('Settings')}><Icon name="gear" /></button>
        </div>
      </div>
      <div className="today-row" {...tappable(onToday)}>
        <div className="poster-day">{mode === 'done' ? t('Done') : mode === 'active' ? (editingSaved ? t('Edit') : t('Resume')) : today.toLocaleDateString(dateLocale(), { weekday: 'long' })}</div>
        <h1 className="ttl">{title}</h1>
      </div>
      <div className="poster-list">
        {mode === 'rest' ? (next ? t('Next session: {0}, {1}', t(DAYN[next.weekday]), next.routine.name) : '')
          : <>{exNames.slice(0, 6).join(' · ')}{exNames.length > 6 ? ' · +' + (exNames.length - 6) : ''}{mode === 'plan' && todayOvr ? ' · ' + t('rescheduled') : ''}</>}
      </div>
    </div>
    {(mode === 'plan' || mode === 'active') && <button className="poster-go hero-btn" onClick={onToday}
      aria-label={mode === 'active' ? (editingSaved ? t('Edit') : t('Continue workout')) : t('Start workout')}>
      <Icon name={mode === 'active' && editingSaved ? 'pencil' : 'play'} />
    </button>}
    {mode === 'done' && <div className="poster-go done" aria-hidden="true"><Icon name="check" /></div>}

    <div className="poster-foot">
      <div className="week-seg" aria-hidden="true">
        {Array.from({ length: segments }, (_, i) => <i key={i} className={i < doneThisWeek ? 'd' : i === doneThisWeek && (mode === 'plan' || mode === 'active') ? 'n' : ''} />)}
      </div>
      <div className="week-count"><b>{doneThisWeek} / {goal}</b> {t('this week')}</div>
      {/* The button on the poster starts today's plan in one tap, and so does Start in the tab
          bar — which is the whole problem when you want something else. This is the door to the
          Start screen (a freestyle session, your other routines); it starts nothing on its own. */}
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

    {/* One quiet line, for those who keep it on (Settings → Body weight). The chart is in Stats. */}
    {S.showWeightCard !== false && <div className="home-list">
      <Row title={t('Body weight')} onClick={() => bwSheet()} accessory="chevron" value={bw ? fmtNum(bw.w) + ' ' + S.unit : t('Log')} />
    </div>}
  </div>
}
