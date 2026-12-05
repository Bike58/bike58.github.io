import { timeNorms } from './workout-evsk-times.mjs';
import { disciplines, surfaces } from './workout-data.mjs';

export const evskSource = 'https://admin.rusboxing.ru/media/documents/%D0%9E%D0%B1_%D0%A3%D1%82%D0%B2%D0%B5%D1%80%D0%B6%D0%B4%D0%B5%D0%BD%D0%B8%D0%B8_%D1%82%D1%80%D0%B5%D0%B1%D0%BE%D0%B2%D0%B0%D0%BD%D0%B8%D0%B9_%D0%95%D0%92%D0%A1%D0%9A_compressed_1.pdf#page=82';
const ranks = ['МСМК', 'МС', 'КМС', 'I', 'II', 'III', 'I юн.', 'II юн.', 'III юн.'];
const timedMinimum = [16, 12, 12, 11, 11, 11, 11, 11, 11];
const placedMinimum = [17, 16, 12, 12, 11, 11, 11, 11, 11];
const timedStatus = [
  'Международные соревнования из ЕКП или выше. Нужна электронная финишная система.',
  'Всероссийские соревнования из ЕКП или выше. Нужна электронная финишная система.',
  'Первенство федерального округа, Москвы, Санкт-Петербурга или соревнование выше по статусу.',
  'Официальное соревнование субъекта РФ или выше.',
  'Официальное соревнование любого статуса.',
  'Официальное соревнование любого статуса.',
  'Официальное соревнование любого статуса.'
];
const olympic = ['sprint', 'keirin', 'madison', 'omnium'];
const world = ['points', 'elimination', ...olympic, 'scratch'];
const national = new Set(['race', 'sprint', 'keirin', 'madison', 'omnium', 'scratch', 'tandem']);
const raceByPlace = new Set([...world, ...national, 'madisonMulti', 'pointsMulti', 'flying1000', 'flyingPair1000', 'standing200']);
const families = new Set(['flying', 'standing', 'pursuit', 'teamPursuit', 'pairPursuit']);

export function findStandard({ discipline, sex, age, surface, rank }) {
  const idx = ranks.indexOf(rank);
  if (idx < 0 || !['m', 'f'].includes(sex)) return { state: 'unverified' };
  const timeRows = timeNorms.filter(([id]) => id === discipline ||
    (families.has(discipline) && id.replace(/\d+$/, '') === discipline));
  const min = (timeRows.length ? timedMinimum : placedMinimum)[idx];
  if (discipline === 'custom') return { state: 'none' };
  if (age && age < min && (timeRows.length || raceByPlace.has(discipline))) return { state: 'age', min };
  if (timeRows.length) {
    if (surface !== 'wood' && surface !== 'concrete') return { state: 'surface', min };
    return { state: 'time', min, status: timedStatus[idx], rows: timeRows.map(([id, wood, concrete, distance]) => ({
      title: disciplines[id][0] + (distance ? ' · ' + distance : ''),
      value: (surface === 'wood' ? wood : concrete).split(' ')[idx * 2 + Number(sex === 'f')]
    })) };
  }
  if (idx === 1 || idx === 2) {
    const shortRace = ['flying1000', 'flyingPair1000', 'standing200'].includes(discipline);
    if (national.has(discipline) || shortRace) {
      const place = shortRace ? (idx === 1 ? '1–5' : '6–10') : (idx === 1 ? '1–6' : '7–12');
      return { state: 'place', rows: [
        'Чемпионат России, мужчины и женщины · ' + place + '-е место' +
          (idx === 2 ? ' при участии не менее 20 спортсменов' : '')
      ], min };
    }
  }
  if ((world.includes(discipline) || ['madisonMulti', 'pointsMulti'].includes(discipline)) && idx === 0) {
    const rows = [];
    if (olympic.includes(discipline)) {
      rows.push('Олимпийские игры · 1–8-е место');
      if (!age || (age >= 17 && age <= 18)) rows.push('Первенство мира, 17–18 лет · 1-е место дважды за два года');
      if (!age || (age >= 19 && age <= 22)) rows.push('Первенство Европы, 19–22 года · 1-е место');
    }
    if (world.includes(discipline)) rows.push(
      'Чемпионат мира · 1–6-е место',
      'Чемпионат Европы или Европейские игры · 1–4-е место',
      'Международный старт из ЕКП · 1–5-е место, если за победу начисляют 800 квалификационных очков'
    );
    rows.push('Международный старт из ЕКП · 1-е место, если за победу начисляют 200 рейтинговых очков');
    return { state: 'place', rows, min };
  }
  return { state: 'unverified', min: raceByPlace.has(discipline) ? min : undefined };
}

export function mountStandards(section, plan, surface) {
  const box = document.createElement('details');
  box.className = 'track-standards';
  box.open = true;
  box.innerHTML = '<summary>Нормативы ЕВСК <span></span></summary><div class="standard-filters"><label>Дисциплина <select name="discipline"></select></label><label>Пол <select name="sex"><option value="m">Мужской</option><option value="f">Женский</option></select></label><label>Возраст в год соревнований <input name="age" type="number" min="1" max="120" placeholder="Лет"></label><label>Покрытие <select name="surface"></select></label><label>Разряд <select name="rank"></select></label></div><div role="status" class="standard-result"></div><p><a target="_blank" rel="noopener">Приказ Минспорта № 201, приложение № 6</a></p>';
  const fields = Object.fromEntries([...box.querySelectorAll('input, select')].map(e => [e.name, e]));
  const show = () => box.querySelector('summary span').textContent = box.open ? '· Скрыть' : '· Показать';
  box.addEventListener('toggle', show);
  show();
  box.querySelector('a').href = evskSource;
  for (const [id, info] of Object.entries(disciplines)) fields.discipline.append(new Option(id === 'custom' && plan.track.custom ? plan.track.custom : info[0], id));
  fields.discipline.value = plan.track.disciplines[0] ?? 'flying';
  for (const [id, label] of Object.entries(surfaces)) fields.surface.append(new Option(label, id));
  fields.surface.value = Object.hasOwn(surfaces, surface) ? surface : 'wood';
  ranks.forEach(rank => fields.rank.append(new Option(rank)));
  fields.rank.value = 'КМС';
  function paint() {
    const filters = Object.fromEntries(Object.entries(fields).map(([id, field]) => [id, field.value]));
    const result = findStandard(filters);
    const target = box.querySelector('.standard-result');
    const age = result.min ? ' Минимальный возраст: ' + result.min + ' лет.' : '';
    const messages = {
      age: 'Для выбранного разряда спортсмен ещё не достиг минимального возраста.',
      none: 'У авторского упражнения нет отдельного норматива ЕВСК.',
      surface: 'В таблице времени указаны дерево и цемент. Для этого покрытия времени в этих строках нет.',
      unverified: 'Для этого сочетания данные ещё не сверены с приказом. Проверьте нормы и требования по месту в приложении № 6.'
    };
    target.textContent = (messages[result.state] ?? '') + age;
    if (result.state === 'time' || result.state === 'place') {
      const ul = document.createElement('ul');
      const rows = result.state === 'place' ? result.rows : result.rows.map(row => row.title + ' · ' + (row.value === '—' ? 'нормы для этой категории в строке нет' : 'не более ' + row.value + (row.value.includes(':') ? ' (мин:с)' : ' с')));
      for (const row of rows) {
        const li = document.createElement('li'); li.textContent = row; ul.append(li);
      }
      target.append(ul);
      const note = document.createElement('p');
      note.textContent = result.state === 'place' ? 'Возраст определяется по календарному году соревнования. Сверьте категорию и условия конкретного старта по приказу.' : (result.status ? result.status + ' ' : '') + 'Возраст считается в календарном году соревнования. Дополнительные условия приведены в пункте 4.';
      target.append(note);
    }
  }
  box.addEventListener('input', paint);
  paint();
  section.append(box);
}
