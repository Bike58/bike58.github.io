import { activities, disciplines, surfaces, normalizePlan, tidyNumber } from './workout-data.mjs';
import { mountStandards } from './workout-evsk.mjs';

export const disciplineLabel = (plan, id) => id === 'custom' && plan.track.custom ? plan.track.custom : disciplines[id]?.[0] ?? '';
const choices = (record, name) => Object.entries(record).map(([id, label]) => '<label><input type="checkbox" name="' + name + '" value="' + id + '"> ' + label + '</label>').join('');
const selected = (parent, name) => [...parent.querySelectorAll('input[name="' + name + '"]:checked')].map(e => e.value);

export function mountWorkoutPlan(root) {
  root.innerHTML = '<fieldset class="workout-fields"><legend>Виды тренировки</legend><div class="workout-choices">' + choices(activities, 'workout-kind') + '</div></fieldset><fieldset class="workout-fields" data-road><legend>Шоссе</legend><label>Плановая дистанция, км <input type="number" step="0.01" min="0.01" required></label></fieldset><fieldset class="workout-fields" data-track><legend>Велотрек</legend><div class="workout-choices">' + choices(Object.fromEntries(Object.entries(disciplines).map(([id, d]) => [id, d[0]])), 'track-discipline') + '</div><label data-custom>Название упражнения <input maxlength="160" required></label><div data-tips></div></fieldset>';
  const track = root.querySelector('[data-track]'), road = root.querySelector('[data-road]');
  const custom = track.querySelector('[data-custom]'), tips = track.querySelector('[data-tips]');
  const customInput = custom.querySelector('input'), km = road.querySelector('input');
  let original, rest = false;
  function refresh() {
    const kinds = selected(root, 'workout-kind');
    root.hidden = rest;
    track.hidden = rest || !kinds.includes('track');
    road.hidden = rest || !kinds.includes('road');
    km.disabled = road.hidden;
    custom.hidden = !selected(track, 'track-discipline').includes('custom');
    customInput.disabled = track.hidden || custom.hidden;
    const ids = selected(track, 'track-discipline');
    for (const editor of tips.children) editor.hidden = !ids.includes(editor.dataset.discipline);
  }
  root.addEventListener('change', refresh);
  return {
    load(raw, legacyType) {
      original = normalizePlan(raw ?? (legacyType === 'track' ? { activities: ['track'] } : null));
      root.querySelectorAll('[name=workout-kind]').forEach(e => e.checked = original.activities.includes(e.value));
      track.querySelectorAll('[name=track-discipline]').forEach(e => e.checked = original.track.disciplines.includes(e.value));
      km.value = original.roadKm;
      customInput.value = original.track.custom;
      tips.replaceChildren();
      for (const [id, [label, how, after]] of Object.entries(disciplines)) {
        const editor = document.createElement('details');
        editor.dataset.discipline = id;
        editor.innerHTML = '<summary>' + label + '</summary><label>Как ехать <textarea rows="2" maxlength="1200"></textarea></label><label>Что записать после заезда <textarea rows="2" maxlength="1200"></textarea></label><button type="button">Вернуть стандартный текст</button>';
        const [howField, afterField] = editor.querySelectorAll('textarea');
        howField.value = original.track.tips[id]?.how ?? how;
        afterField.value = original.track.tips[id]?.after ?? after;
        editor.querySelector('button').onclick = () => { howField.value = how; afterField.value = after; };
        tips.append(editor);
      }
      refresh();
    },
    setRest(value) { rest = value; refresh(); },
    read() {
      const kinds = rest ? [] : selected(root, 'workout-kind');
      if (!kinds.length) return null;
      const result = { activities: kinds };
      if (kinds.includes('road')) result.roadKm = km.valueAsNumber;
      if (kinds.includes('track')) {
        const ids = selected(track, 'track-discipline');
        const overrides = {};
        for (const id of ids) {
          const [how, after] = tips.querySelector('[data-discipline="' + id + '"]').querySelectorAll('textarea');
          overrides[id] = { how: how.value.trim() || disciplines[id][1], after: after.value.trim() || disciplines[id][2] };
        }
        result.track = { custom: customInput.value.trim(), disciplines: ids, tips: overrides };
      }
      return result;
    }
  };
}

export function renderWorkoutPlan(card, plan, surface) {
  if (!plan.activities.length) return;
  const panel = document.createElement('section');
  panel.className = 'workout-session';
  panel.innerHTML = '<div class="workout-tags"></div>';
  for (const kind of plan.activities) {
    const badge = document.createElement('span');
    badge.textContent = activities[kind];
    panel.firstElementChild.append(badge);
  }
  if (plan.activities.includes('track')) {
    const track = plan.track;
    const section = document.createElement('section');
    section.innerHTML = '<div class="track-guidance"></div>';
    const guidance = section.querySelector('.track-guidance');
    for (const id of track.disciplines) {
      const detail = document.createElement('details');
      detail.innerHTML = '<summary></summary><dl><dt>Как ехать</dt><dd></dd><dt>Что записать после заезда</dt><dd></dd></dl>';
      detail.querySelector('summary').textContent = disciplineLabel(plan, id);
      const [how, after] = detail.querySelectorAll('dd');
      how.textContent = track.tips[id]?.how ?? disciplines[id][1];
      after.textContent = track.tips[id]?.after ?? disciplines[id][2];
      guidance.append(detail);
    }
    mountStandards(section, plan, surface);
    panel.append(section);
  }
  if (plan.activities.includes('road') && plan.roadKm) {
    const road = document.createElement('p');
    road.textContent = 'Шоссе · план ' + tidyNumber(plan.roadKm, plan.roadKm % 1 ? 2 : 0) + ' км';
    panel.append(road);
  }
  card.append(panel);
}
