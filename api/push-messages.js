const COPY = {
  en: {
    restTitle: 'Rest over 💪',
    restBody: 'Time for your next set.',
    testBody: 'Test notification ✅ — this is what alerts look like.',
    dayFallbackTitle: 'Workout planned today',
    dayRoutineSuffix: 'today',
    dayBody: "It's on your plan — let's go 💪",
    prTitle: name => `${name} hit a new PR 🏆`,
  },
  'pt-BR': {
    restTitle: 'Descanso terminado 💪',
    restBody: 'Hora da próxima série.',
    testBody: 'Notificação de teste ✅ — é assim que os alertas aparecem.',
    dayFallbackTitle: 'Treino planejado para hoje',
    dayRoutineSuffix: 'hoje',
    dayBody: 'Está no seu plano — vamos treinar 💪',
    prTitle: name => `${name} bateu um novo recorde 🏆`,
  },
};

const copyFor = lang => COPY[lang] || COPY.en;

export function restTimerPush(lang) {
  const copy = copyFor(lang);
  return { title: copy.restTitle, body: copy.restBody, tag: 'rest-timer' };
}

export function testPush(lang) {
  return { title: 'openGym', body: copyFor(lang).testBody, tag: 'test' };
}

export function dayReminderPush(lang, routine) {
  const copy = copyFor(lang);
  return {
    title: routine
      ? `${routine.emoji || '🏋️'} ${routine.name} ${copy.dayRoutineSuffix}`
      : copy.dayFallbackTitle,
    body: copy.dayBody,
    tag: 'day-reminder',
  };
}

// A friend's PR (social.js): who, and — when the lift was loaded — what and how much. One tag
// per person, so two PRs from one session leave one notification, the latest.
export function friendPrPush(lang, name, ev) {
  const lift = [ev?.exName, ev?.w > 0 ? `${ev.w} ${ev.unit}` : ''].filter(Boolean).join(' · ');
  return { title: copyFor(lang).prTitle(name || 'openGym'), body: lift, tag: 'friend-pr-' + String(name || '').slice(0, 40) };
}
