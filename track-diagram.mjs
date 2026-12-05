const surfaces = { wood: 'Дерево', concrete: 'Бетон / цемент', asphalt: 'Асфальт', other: 'Другое' };
const disciplines = {
  sprint: { cat: 'Спринтерская', name: 'Спринт', desc: 'Очная дуэль на несколько кругов с финальным рывком на финише; начинается с квалификации на 200 м с хода.' },
  'team-sprint': { cat: 'Спринтерская', name: 'Командный спринт', desc: 'Командная гонка на скорость, где участники по очереди лидируют и сходят с дистанции после своей смены.' },
  keirin: { cat: 'Спринтерская', name: 'Кейрин', desc: 'Гонка с разгоном за мотоциклом/дерни, который уходит с полотна перед решающим ускорением участников на финишных кругах.' },
  tt: { cat: 'Спринтерская', name: 'Гит', desc: 'Гонка на время с места на фиксированную короткую дистанцию (например, 1000 м, 500 м или замеры с хода на тренировках и отдельных стартах).' },
  tandem: { cat: 'Спринтерская', name: 'Тандемы', desc: 'Спринтерские заезды на двухместных велосипедах (чаще всего в паравелоспорте).' },
  pursuit: { cat: 'Темповая', name: 'Индивидуальная гонка преследования', desc: 'Гонка на время в одиночку на дистанцию с преследованием соперника, стартующего на противоположной стороне трека.' },
  'team-pursuit': { cat: 'Темповая', name: 'Командная гонка преследования', desc: 'Командный заезд на время с плотной сменой лидера («вертушкой») по кругу.' },
  scratch: { cat: 'Темповая', name: 'Скрэтч', desc: 'Массовый заезд на заданную дистанцию, где побеждает тот, кто первым пересечёт финишную черту.' },
  points: { cat: 'Темповая', name: 'Гонка по очкам', desc: 'Заезд с промежуточными финишами через определённое число кругов и бонусными очками за круг преимущества над пелотоном.' },
  elimination: { cat: 'Темповая', name: 'Гонка с выбыванием', desc: 'Групповая гонка, в которой через каждые один или два круга выбывает последний участник, пересекший линию.' },
  madison: { cat: 'Темповая', name: 'Мэдисон', desc: 'Командная гонка на выносливость с передачей эстафеты (толчком или захватом) между партнёрами по команде.' },
  omnium: { cat: 'Темповая', name: 'Омниум', desc: 'Многоборье из нескольких темповых дисциплин (обычно скрэтч, темповая гонка, гонка с выбыванием и гонка по очкам) в течение одного дня.' },
  'motor-paced': { cat: 'Темповая', name: 'Гонка за лидером', desc: 'Классическая темповая дисциплина на выносливость, где гонщик работает в аэродинамической тени за лидером.' }
};
const brushColors = ['#facc15', '#38bdf8', '#f87171', '#4ade80', '#f8fafc'];
const tidyNumber = (n, digits) => n.toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const entries = raw => Object.values(raw ?? {}).filter(Boolean);
const within = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const wrap01 = v => ((v % 1) + 1) % 1;
const fracDist = (a, b) => Math.abs(((a - b + 1.5) % 1) - 0.5);
const isCombinedSF = d => fracDist(d.start, d.finish) < 0.004;

function normalizeDiagram(raw) {
  const angle = (n, fb) => within(n, 0, 1) ? wrap01(n) : fb;
  const validPt = p => within(p?.x, 0, 600) && within(p?.y, 0, 340);
  const start = angle(raw?.start, 0.12), finish = angle(raw?.finish, start);
  return {
    start, finish, rotated: Boolean(raw?.rotated),
    marks: entries(raw?.marks).filter(m => ['split', 'accelerate', 'ease'].includes(m.type) && within(m.at, 0, 1))
      .map(m => ({
        type: m.type, at: wrap01(m.at),
        ...(m.type !== 'split' ? { span: within(m.span, 0.01, 0.98) ? m.span : 0.15 } : {}),
        label: String(m.label ?? '').slice(0, 64)
      })),
    strokes: entries(raw?.strokes).map(s => {
      const pts = entries(Array.isArray(s) ? s : (s?.points ?? s)).filter(validPt);
      if (!pts.length) return null;
      const color = (s && typeof s.color === 'string' && /^#[0-9a-f]{6}$/i.test(s.color)) ? s.color : '#facc15';
      return { color, points: pts };
    }).filter(Boolean)
  };
}

export function normalizeTrack(raw) {
  const length = Number(raw?.length);
  return {
    length: within(length, 155, 500) ? length : 250,
    surface: Object.hasOwn(surfaces, raw?.surface) ? raw.surface : 'wood',
    discipline: Object.hasOwn(disciplines, raw?.discipline) ? raw.discipline : '',
    diagram: normalizeDiagram(raw?.diagram)
  };
}

export const splitDistance = (pos, start, len) => Math.round(((pos - start + 1) % 1) * len * 10) / 10;

const oval = 'M 180,266 H 420 A 96,96 0 0 0 420,74 H 180 A 96,96 0 0 0 180,266 Z';
const NS = 'http://www.w3.org/2000/svg';
const colors = { start: '#4ade80', finish: '#f87171', split: '#f8fafc', accelerate: '#4ade80', ease: '#f59e0b' };
const tools = { move: '✋ Двигать', draw: '✏️ Рисовать', accelerate: '+ Разгон', ease: '+ Сброс', split: '+ Отсечка' };
const fsIcons = { move: '✋', draw: '✏️', accelerate: '🟢', ease: '🟠', split: '📏' };
const zoneNames = { accelerate: 'Разгон', ease: 'Сброс темпа', split: 'Отсечка' };

function svgNode(name, attrs, value) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (value !== undefined && value !== '') node.textContent = value;
  return node;
}

function buildDisciplineBox(discId) {
  const d = disciplines[discId];
  if (!d) return null;
  const det = document.createElement('details');
  det.className = 'track-discipline-info';
  const sum = document.createElement('summary');
  const left = document.createElement('span'); left.textContent = `🏁 ${d.name}`;
  const right = document.createElement('span'); right.className = 'track-discipline-cat'; right.textContent = `${d.cat} ▾`;
  sum.append(left, right);
  const p = document.createElement('p'); p.textContent = d.desc;
  det.append(sum, p);
  return det;
}

function formatZonesSummary(diagram, length) {
  const items = [];
  for (const m of diagram.marks) {
    if (m.type === 'accelerate' || m.type === 'ease') {
      const f = Math.round(splitDistance(m.at, diagram.start, length));
      const t = Math.round((f + Math.max(1, Math.round((m.span || 0.15) * length))) % length || length);
      items.push({ color: colors[m.type], text: `${zoneNames[m.type]} · ${f}–${t} м${m.label ? ` · ${m.label}` : ''}` });
    } else if (m.type === 'split' && m.label) {
      const d = splitDistance(m.at, diagram.start, length);
      items.push({ color: '#38bdf8', text: `${tidyNumber(d, d % 1 ? 1 : 0)} м · ${m.label}` });
    }
  }
  return items;
}

function trackView(base, diagram, length, { interactive = false, discipline = '', getSelected = () => null } = {}) {
  base.innerHTML = '<g><path class="track-edge"/><path class="track-lane"/><path class="track-line"/><g class="track-notes"></g></g>';
  base.setAttribute('viewBox', diagram.rotated ? '-20 -36 380 672' : '-36 -20 672 380');
  const layer = base.firstElementChild;
  if (diagram.rotated) layer.setAttribute('transform', 'translate(340 0) rotate(90)');
  const paths = [...base.querySelectorAll('path')];
  paths.forEach(p => p.setAttribute('d', oval));
  const path = paths[2], total = path.getTotalLength(), notes = base.querySelector('.track-notes');
  const atPoint = f => path.getPointAtLength(total * wrap01(f));

  function geomAt(fraction) {
    const f = wrap01(fraction), p1 = atPoint(f - 0.003), p2 = atPoint(f + 0.003);
    const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy) || 1;
    let nx = -dy / len, ny = dx / len;
    const p = atPoint(f);
    if ((p.x - 300) * nx + (p.y - 170) * ny < 0) { nx = -nx; ny = -ny; }
    return { p, nx, ny };
  }

  function addLabel(p, nx, ny, text) {
    let lx, ly, anchor = 'middle';
    if (Math.abs(nx) < 0.35) { lx = p.x + nx * 36; ly = p.y + ny * 37 + (ny > 0 ? 5 : -2); }
    else { anchor = nx > 0 ? 'start' : 'end'; lx = p.x + nx * 32; ly = p.y + ny * 32 + 4; }
    const label = svgNode('text', { x: lx, y: ly, 'text-anchor': anchor, class: 'track-label' }, text);
    if (diagram.rotated) label.setAttribute('transform', `rotate(-90 ${lx} ${ly})`);
    notes.append(label);
  }

  function addTick(fraction, cls, titleText, role, index, isSel) {
    const { p, nx, ny } = geomAt(fraction);
    if (isSel) notes.append(svgNode('line', { x1: p.x - nx * 26, y1: p.y - ny * 26, x2: p.x + nx * 26, y2: p.y + ny * 26, class: 'track-tick-selected' }));
    const line = svgNode('line', { x1: p.x - nx * 23, y1: p.y - ny * 23, x2: p.x + nx * 23, y2: p.y + ny * 23, class: cls });
    line.append(svgNode('title', {}, titleText));
    notes.append(line);
    if (isSel) notes.append(svgNode('circle', { cx: p.x, cy: p.y, r: 7, fill: '#38bdf8', stroke: '#0c1829', 'stroke-width': 2 }));
    addLabel(p, nx, ny, titleText);
    if (interactive) notes.append(svgNode('circle', { cx: p.x, cy: p.y, r: 24, fill: 'transparent', style: 'cursor:grab;', 'data-role': role, ...(index !== undefined ? { 'data-index': String(index) } : {}) }));
  }

  function paint() {
    notes.replaceChildren();
    const sel = getSelected();
    for (const s of diagram.strokes) {
      const pts = s.points.length === 1 ? [s.points[0], s.points[0]] : s.points;
      notes.append(svgNode('polyline', { points: pts.map(p => `${p.x},${p.y}`).join(' '), class: 'track-stroke', stroke: s.color || '#facc15' }));
    }
    diagram.marks.forEach((mark, index) => {
      if (mark.type !== 'accelerate' && mark.type !== 'ease') return;
      const isSel = sel?.kind === 'mark' && sel.index === index, span = clamp(mark.span || 0.15, 0.01, 0.98);
      const ptsAttr = Array.from({ length: 45 }, (_, i) => atPoint(mark.at + span * i / 44)).map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      if (isSel) notes.append(svgNode('polyline', { points: ptsAttr, fill: 'none', stroke: '#ffffff', 'stroke-width': 18, 'stroke-opacity': 0.28, 'stroke-linecap': 'round' }));
      notes.append(svgNode('polyline', { points: ptsAttr, fill: 'none', stroke: colors[mark.type], 'stroke-width': 11, 'stroke-opacity': 0.85, 'stroke-linecap': 'round' }));
      if (interactive) notes.append(svgNode('polyline', { points: ptsAttr, fill: 'none', stroke: 'transparent', 'stroke-width': 28, 'stroke-linecap': 'round', style: 'cursor:grab;', 'data-role': 'zone-body', 'data-index': String(index) }));
      [{ p: atPoint(mark.at), role: 'zone-start' }, { p: atPoint(mark.at + span), role: 'zone-end' }].forEach(({ p, role }) => {
        notes.append(svgNode('circle', { cx: p.x, cy: p.y, r: isSel ? 8.5 : 7, fill: colors[mark.type], stroke: isSel ? '#ffffff' : '#0c1829', 'stroke-width': 2.2 }));
        if (interactive) notes.append(svgNode('circle', { cx: p.x, cy: p.y, r: 22, fill: 'transparent', style: 'cursor:grab;', 'data-role': role, 'data-index': String(index) }));
      });
    });
    diagram.marks.forEach((mark, index) => {
      if (mark.type !== 'split') return;
      const d = splitDistance(mark.at, diagram.start, length), short = tidyNumber(d, d % 1 ? 1 : 0) + ' м';
      addTick(mark.at, 'track-tick', mark.label ? `${short} · ${mark.label}` : short, 'split', index, sel?.kind === 'mark' && sel.index === index);
    });
    const isPursuit = discipline === 'pursuit' || discipline === 'team-pursuit';
    if (isCombinedSF(diagram)) addTick(diagram.start, 'track-tick-sf', 'Старт / финиш', 'start-finish', undefined, ['start', 'finish', 'start-finish'].includes(sel?.kind));
    else {
      addTick(diagram.start, 'track-tick-sf', isPursuit ? 'Старт 1' : 'Старт', 'start', undefined, sel?.kind === 'start');
      addTick(diagram.finish, 'track-tick', isPursuit ? 'Старт 2' : 'Финиш', 'finish', undefined, sel?.kind === 'finish');
    }
  }

  const position = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(layer.getScreenCTM().inverse());
  function closest(pt) {
    let best = Infinity, at = 0;
    for (let i = 0; i < 720; i++) {
      const p = atPoint(i / 720), d = (pt.x - p.x) ** 2 + (pt.y - p.y) ** 2;
      if (d < best) { best = d; at = i / 720; }
    }
    return at;
  }
  paint();
  return { paint, position, closest };
}

const makeSvg = () => svgNode('svg', { role: 'img', 'aria-label': 'Схема велотрека' });

function openTrackDiagram(track, { editing = false, canEdit = false, startFullscreen = false, draftKey, save } = {}) {
  const previous = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = 'track-dialog';
  const editSwitchBtn = (!editing && canEdit) ? '<button type="button" data-edit-switch>✏️ Рисовать</button>' : '';
  const fsEditBtn = (!editing && canEdit) ? '<button type="button" data-fs-edit>✏️ Рисовать</button>' : '';
  dialog.innerHTML = `<header><h2>Схема велотрека</h2>${editSwitchBtn}<button type="button" data-rotate>↻ Повернуть</button><button type="button" data-fullscreen>⛶ Весь экран</button><button type="button" data-close>Закрыть</button></header><div class="track-stage"><div class="track-fs-overlay">${fsEditBtn}<button type="button" data-fs-rotate>↻ Повернуть</button><button type="button" data-fs-exit>⤡ Свернуть</button></div><div class="track-fs-tools"></div></div><div class="track-quick-bar"></div><div class="track-dialog-actions"></div><div class="track-instruments"></div><div role="status" class="track-status"></div>`;
  document.body.append(dialog);

  const titleEl = dialog.querySelector('header h2'), stage = dialog.querySelector('.track-stage');
  const quickBar = dialog.querySelector('.track-quick-bar'), fsTools = dialog.querySelector('.track-fs-tools');
  const actions = dialog.querySelector('.track-dialog-actions'), instruments = dialog.querySelector('.track-instruments');
  const status = dialog.querySelector('.track-status'), preview = makeSvg();
  stage.prepend(preview);

  let length = track.length, surface = track.surface, discipline = track.discipline || '', draft;
  try { if (editing) draft = JSON.parse(localStorage.getItem(draftKey)); } catch {}
  if (draft && draft.original === JSON.stringify(track)) {
    length = draft.length; surface = draft.surface;
    if (Object.hasOwn(disciplines, draft.discipline)) discipline = draft.discipline;
  } else draft = null;

  let diagram = normalizeDiagram(draft?.diagram ?? track.diagram);
  let view, mode = editing ? 'move' : 'view', brushColor = brushColors[0], undo = [], pointer, stroke, dragState = null;
  let selected = isCombinedSF(diagram) ? { kind: 'start-finish' } : { kind: 'start' };

  const persist = () => {
    if (!editing) return;
    try { localStorage.setItem(draftKey, JSON.stringify({ original: JSON.stringify(track), length, surface, discipline, diagram })); status.textContent = 'Черновик сохранён'; }
    catch { status.textContent = 'Не удалось сохранить черновик'; }
  };
  const pushUndo = () => { if (undo.length >= 30) undo.shift(); undo.push(structuredClone(diagram)); };
  const validateSelected = () => {
    if (selected?.kind === 'mark' && !diagram.marks[selected.index]) selected = null;
    if (selected?.kind === 'start-finish' && !isCombinedSF(diagram)) selected = { kind: 'start' };
    if ((selected?.kind === 'start' || selected?.kind === 'finish') && isCombinedSF(diagram)) selected = { kind: 'start-finish' };
    if (!selected) selected = isCombinedSF(diagram) ? { kind: 'start-finish' } : { kind: 'start' };
  };

  let chipsBox, sliderBox, colorBar, fsColorBar, lengthField, surfaceField, discField;
  const setMode = m => {
    mode = m;
    for (const b of quickBar.children) if (b.dataset.mode) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    for (const b of fsTools.children) if (b.dataset.fsmode) b.setAttribute('aria-pressed', String(b.dataset.fsmode === mode));
  };
  const setBrushColor = c => {
    brushColor = c; setMode('draw');
    [colorBar, fsColorBar].forEach(bar => {
      if (!bar) return;
      for (const b of bar.children) b.setAttribute('aria-pressed', String(b.dataset.color === c));
    });
  };

  function refresh() {
    validateSelected();
    titleEl.textContent = disciplines[discipline] ? disciplines[discipline].name : 'Схема велотрека';
    view = trackView(preview, diagram, length, { interactive: editing, discipline, getSelected: () => selected });
    if (editing) { renderChips(); renderSliderPanel(); }
    else {
      instruments.replaceChildren();
      const box = buildDisciplineBox(discipline);
      if (box) instruments.append(box);
      const items = formatZonesSummary(diagram, length);
      if (items.length) {
        const ul = document.createElement('ul'); ul.className = 'track-zone-list';
        items.forEach(it => { const li = document.createElement('li'); li.innerHTML = `<span class="track-zone-dot" style="background:${it.color};"></span>`; const s = document.createElement('span'); s.textContent = it.text; li.append(s); ul.append(li); });
        instruments.append(ul);
      }
    }
  }

  dialog.addEventListener('close', () => { dialog.remove(); previous?.focus(); });
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  const doRotate = () => { diagram.rotated = !diagram.rotated; refresh(); persist(); };
  dialog.querySelector('[data-rotate]').onclick = doRotate;
  dialog.querySelector('[data-fs-rotate]').onclick = doRotate;
  const fsBtn = dialog.querySelector('[data-fullscreen]');
  const toggleFs = () => {
    const on = dialog.classList.toggle('is-fullscreen');
    fsBtn.textContent = on ? '⤡ Свернуть' : '⛶ Весь экран';
  };
  fsBtn.onclick = toggleFs;
  dialog.querySelector('[data-fs-exit]').onclick = toggleFs;

  if (!editing) {
    const switchToEdit = () => {
      const wasFs = dialog.classList.contains('is-fullscreen');
      dialog.close();
      openTrackDiagram(track, { editing: true, canEdit: true, startFullscreen: wasFs, draftKey, save });
    };
    dialog.querySelector('[data-edit-switch]')?.addEventListener('click', switchToEdit);
    dialog.querySelector('[data-fs-edit]')?.addEventListener('click', switchToEdit);
    quickBar.hidden = true; actions.hidden = true;
    if (startFullscreen) toggleFs();
    dialog.showModal(); refresh(); return;
  }

  function applyPreset(discId) {
    pushUndo();
    diagram.start = 0.125;
    if (discId === 'pursuit' || discId === 'team-pursuit') {
      diagram.finish = 0.625; diagram.marks = []; selected = { kind: 'start' };
    } else if (discId === 'sprint') {
      diagram.finish = 0.125;
      const d200 = Math.max(20, length - Math.min(200, length - 20));
      diagram.marks = [{ type: 'split', at: wrap01(0.125 + d200 / length), label: '200 м до финиша' }];
      selected = { kind: 'mark', index: 0 };
    } else if (discId === 'team-sprint') {
      diagram.finish = 0.125;
      diagram.marks = [{ type: 'split', at: wrap01(0.125 + 0.5), label: 'Смена' }];
      selected = { kind: 'mark', index: 0 };
    } else if (discId === 'keirin') {
      diagram.finish = 0.125;
      const marks = [];
      for (let d = 100; d < length - 10; d += 100) marks.push({ type: 'split', at: wrap01(0.125 + d / length), label: '' });
      const sp = clamp(100 / length, 0.05, 0.5);
      marks.push({ type: 'accelerate', at: wrap01(0.125 - sp), span: sp, label: 'Финишный рывок' });
      diagram.marks = marks; selected = { kind: 'mark', index: marks.length - 1 };
    } else {
      diagram.finish = 0.125;
      const marks = [];
      for (let d = 100; d < length - 10; d += 100) marks.push({ type: 'split', at: wrap01(0.125 + d / length), label: '' });
      diagram.marks = marks; selected = { kind: 'start-finish' };
    }
    setMode('move'); persist(); refresh();
  }

  function renderChips() {
    chipsBox.replaceChildren();
    const isPursuit = discipline === 'pursuit' || discipline === 'team-pursuit';
    const addChip = (label, selObj, active) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.setAttribute('aria-pressed', String(active));
      b.onclick = () => { selected = selObj; setMode('move'); view.paint(); renderChips(); renderSliderPanel(); };
      chipsBox.append(b);
    };
    if (isCombinedSF(diagram)) addChip('Старт / финиш', { kind: 'start-finish' }, selected?.kind === 'start-finish');
    else { addChip(isPursuit ? 'Старт 1' : 'Старт', { kind: 'start' }, selected?.kind === 'start'); addChip(isPursuit ? 'Старт 2' : 'Финиш', { kind: 'finish' }, selected?.kind === 'finish'); }
    diagram.marks.forEach((m, i) => {
      const active = selected?.kind === 'mark' && selected.index === i;
      if (m.type === 'split') { const d = splitDistance(m.at, diagram.start, length); addChip(`${tidyNumber(d, d % 1 ? 1 : 0)} м`, { kind: 'mark', index: i }, active); }
      else { const f = Math.round(splitDistance(m.at, diagram.start, length)), t = Math.round((f + Math.round((m.span || 0.15) * length)) % length || length); addChip(`${zoneNames[m.type]} ${f}–${t} м`, { kind: 'mark', index: i }, active); }
    });
  }

  let sliderUndo = false;
  const bindRange = (r, onInput) => {
    const st = () => { if (!sliderUndo) { pushUndo(); sliderUndo = true; } };
    r.addEventListener('pointerdown', st); r.addEventListener('keydown', st);
    r.addEventListener('input', onInput);
    r.addEventListener('change', () => { sliderUndo = false; persist(); renderChips(); });
  };

  function renderSliderPanel() {
    validateSelected(); sliderBox.replaceChildren();
    const isPursuit = discipline === 'pursuit' || discipline === 'team-pursuit';
    if (selected.kind !== 'mark') {
      const isF = selected.kind === 'finish', cur = isF ? diagram.finish : diagram.start;
      const title = selected.kind === 'start-finish' ? 'Старт / финиш' : (isF ? (isPursuit ? 'Старт 2' : 'Финиш') : (isPursuit ? 'Старт 1' : 'Старт'));
      sliderBox.innerHTML = `<div class="track-slider-head"><span>📍 ${title}</span></div><div class="track-slider-row"><div class="track-slider-lbl"><span>Позиция на треке</span><b data-ro>${Math.round(cur * length)} м</b></div><div class="track-stepper-row"><button type="button" data-step="-5">−5 м</button><input type="range" min="0" max="1000" step="1" value="${Math.round(cur * 1000)}"><button type="button" data-step="5">+5 м</button></div></div><label class="track-check-row"><input type="checkbox" ${isCombinedSF(diagram) ? 'checked' : ''}><span>Финиш там же, где старт (Старт / финиш)</span></label>`;
      const r = sliderBox.querySelector('input[type="range"]'), ro = sliderBox.querySelector('[data-ro]');
      const applyF = f => {
        f = wrap01(f);
        if (selected.kind === 'start-finish') { diagram.start = f; diagram.finish = f; }
        else if (isF) diagram.finish = f; else diagram.start = f;
        r.value = Math.round(f * 1000); ro.textContent = `${Math.round(f * length)} м`; view.paint();
      };
      bindRange(r, () => applyF(Number(r.value) / 1000));
      sliderBox.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { pushUndo(); applyF((isF ? diagram.finish : diagram.start) + Number(b.dataset.step) / length); persist(); renderChips(); });
      sliderBox.querySelector('input[type="checkbox"]').onchange = e => {
        pushUndo();
        if (e.target.checked) { diagram.finish = diagram.start; selected = { kind: 'start-finish' }; }
        else { diagram.finish = wrap01(diagram.start + (isPursuit ? 0.5 : 0.75)); selected = { kind: 'finish' }; }
        persist(); refresh();
      };
      return;
    }

    const m = diagram.marks[selected.index];
    if (!m) return;
    if (m.type === 'split') {
      const dist = Math.round(splitDistance(m.at, diagram.start, length)), maxM = Math.round(length);
      sliderBox.innerHTML = `<div class="track-slider-head"><span>📏 Отсечка</span><button type="button" class="track-btn-danger" data-del style="min-height:30px;padding:3px 9px;font-size:0.78rem;">🗑 Удалить</button></div><div class="track-slider-row"><div class="track-slider-lbl"><span>Дистанция от старта</span><b data-ro>${dist} м</b></div><div class="track-stepper-row"><button type="button" data-step="-5">−5 м</button><input type="range" min="0" max="${maxM}" step="1" value="${dist}"><button type="button" data-step="5">+5 м</button></div></div><div class="track-inline-edit"><input type="text" maxlength="64" placeholder="Подпись (необязательно)" value="${m.label.replace(/"/g, '&quot;')}"></div>`;
      const r = sliderBox.querySelector('input[type="range"]'), ro = sliderBox.querySelector('[data-ro]'), txt = sliderBox.querySelector('input[type="text"]');
      const applyD = d => { d = ((d % maxM) + maxM) % maxM; m.at = wrap01(diagram.start + d / length); r.value = d; ro.textContent = `${d} м`; view.paint(); };
      bindRange(r, () => applyD(Number(r.value)));
      sliderBox.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { pushUndo(); applyD(Number(r.value) + Number(b.dataset.step)); persist(); renderChips(); });
      txt.oninput = () => { m.label = txt.value.slice(0, 64); view.paint(); };
      txt.onchange = () => { m.label = txt.value.trim().slice(0, 64); persist(); renderChips(); };
      sliderBox.querySelector('[data-del]').onclick = () => { pushUndo(); diagram.marks.splice(selected.index, 1); selected = null; persist(); refresh(); };
      return;
    }

    const maxM = Math.round(length), sM = Math.round(splitDistance(m.at, diagram.start, length));
    const spanM = Math.max(5, Math.round((m.span || 0.15) * length)), eM = Math.round((sM + spanM) % length || length);
    sliderBox.innerHTML = `<div class="track-slider-head"><span style="color:${colors[m.type]};">● ${zoneNames[m.type]} · <span data-tr>${sM}–${eM} м</span></span><button type="button" class="track-btn-danger" data-del style="min-height:30px;padding:3px 9px;font-size:0.78rem;">🗑 Удалить</button></div><div class="track-slider-row"><div class="track-slider-lbl"><span>Начало</span><b data-so>${sM} м</b></div><div class="track-stepper-row"><button type="button" data-ss="-5">−5 м</button><input type="range" data-sr min="0" max="${maxM}" step="1" value="${sM}"><button type="button" data-ss="5">+5 м</button></div></div><div class="track-slider-row"><div class="track-slider-lbl"><span>Конец (длина <span data-lo>${spanM}</span> м)</span><b data-eo>${eM} м</b></div><div class="track-stepper-row"><button type="button" data-es="-5">−5 м</button><input type="range" data-er min="0" max="${maxM}" step="1" value="${eM}"><button type="button" data-es="5">+5 м</button></div></div><div class="track-inline-edit"><input type="text" maxlength="64" placeholder="Задание (напр. Плавно поднять темп)" value="${m.label.replace(/"/g, '&quot;')}"></div>`;
    const rS = sliderBox.querySelector('[data-sr]'), rE = sliderBox.querySelector('[data-er]');
    const oS = sliderBox.querySelector('[data-so]'), oE = sliderBox.querySelector('[data-eo]'), oL = sliderBox.querySelector('[data-lo]'), oT = sliderBox.querySelector('[data-tr]');
    const txt = sliderBox.querySelector('input[type="text"]');
    const applyZ = (ns, ne) => {
      ns = ((ns % maxM) + maxM) % maxM; ne = ((ne % maxM) + maxM) % maxM;
      let len = (ne - ns + length) % length; if (len < 5) len = 5; if (len > length * 0.98) len = Math.round(length * 0.98);
      m.at = wrap01(diagram.start + ns / length); m.span = clamp(len / length, 0.01, 0.98);
      const fe = Math.round((ns + len) % length || length);
      rS.value = ns; rE.value = fe; oS.textContent = `${ns} м`; oE.textContent = `${fe} м`; oL.textContent = `${Math.round(len)}`; oT.textContent = `${ns}–${fe} м`; view.paint();
    };
    bindRange(rS, () => applyZ(Number(rS.value), Number(rE.value)));
    bindRange(rE, () => applyZ(Number(rS.value), Number(rE.value)));
    sliderBox.querySelectorAll('[data-ss]').forEach(b => b.onclick = () => { pushUndo(); applyZ(Number(rS.value) + Number(b.dataset.ss), Number(rE.value)); persist(); renderChips(); });
    sliderBox.querySelectorAll('[data-es]').forEach(b => b.onclick = () => { pushUndo(); applyZ(Number(rS.value), Number(rE.value) + Number(b.dataset.es)); persist(); renderChips(); });
    txt.oninput = () => { m.label = txt.value.slice(0, 64); };
    txt.onchange = () => { m.label = txt.value.trim().slice(0, 64); persist(); renderChips(); };
    sliderBox.querySelector('[data-del]').onclick = () => { pushUndo(); diagram.marks.splice(selected.index, 1); selected = null; persist(); refresh(); };
  }

  for (const [id, text] of Object.entries(tools)) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.dataset.mode = id; b.setAttribute('aria-pressed', String(mode === id));
    b.onclick = () => setMode(id); quickBar.append(b);
  }
  const add100 = () => {
    pushUndo();
    for (let d = 100; d < length - 10; d += 100) {
      const at = wrap01(diagram.start + d / length);
      if (!diagram.marks.some(m => m.type === 'split' && fracDist(m.at, at) < 0.02) && diagram.marks.length < 100) diagram.marks.push({ type: 'split', at, label: '' });
    }
    setMode('move'); persist(); refresh();
  };
  const doUndo = () => { if (!undo.length) return; diagram = undo.pop(); refresh(); persist(); };
  const btn100 = document.createElement('button'); btn100.type = 'button'; btn100.textContent = '📏 По 100 м'; btn100.onclick = add100;
  const btnUndo = document.createElement('button'); btnUndo.type = 'button'; btnUndo.textContent = '↩️'; btnUndo.title = 'Отменить'; btnUndo.onclick = doUndo;
  quickBar.append(btn100, btnUndo);

  fsTools.classList.add('is-editing');
  for (const [id, icon] of Object.entries(fsIcons)) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = icon; b.dataset.fsmode = id; b.title = tools[id];
    b.setAttribute('aria-pressed', String(mode === id)); b.onclick = () => setMode(id); fsTools.append(b);
  }
  fsColorBar = document.createElement('span'); fsColorBar.style.cssText = 'display:flex;gap:4px;align-items:center;';
  const fsUndo = document.createElement('button'); fsUndo.type = 'button'; fsUndo.textContent = '↩️'; fsUndo.onclick = doUndo;
  const fsSave = document.createElement('button'); fsSave.type = 'button'; fsSave.textContent = '💾'; fsSave.setAttribute('data-fs-save', '');
  fsTools.append(fsColorBar, fsUndo, fsSave);

  actions.innerHTML = '<button type="button" data-toggle aria-pressed="true">🎛 Свернуть ползунки</button><button type="button" data-reset>↺ Сбросить</button><button type="button" data-save>💾 Сохранить</button>';
  instruments.innerHTML = `<div class="track-colors"><span style="font-size:0.8rem;color:var(--text-muted);">Цвет:</span><span class="track-color-dots" style="display:flex;gap:6px;"></span><button type="button" data-clear class="track-btn-danger" style="margin-left:auto;min-height:32px;padding:3px 10px;font-size:0.78rem;">🧹 Очистить всё</button></div><div class="track-chips"></div><div class="track-slider-box"></div><div class="workout-fields"><div class="track-disc-row" style="grid-column:1/-1;"><label>Дисциплина <select data-discipline></select></label><button type="button" data-preset title="Расставить линии под дисциплину">✨ Шаблон</button></div><label>Круг, м <input type="number" min="155" max="500" step="0.1" required></label><div><button type="button" data-length="250">250 м</button> <button type="button" data-length="333.3">333,3 м</button></div><label>Покрытие <select data-surface></select></label></div>`;

  colorBar = instruments.querySelector('.track-color-dots');
  [colorBar, fsColorBar].forEach(bar => {
    brushColors.forEach(c => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'track-color-btn';
      b.style.background = c; b.dataset.color = c; b.setAttribute('aria-pressed', String(brushColor === c));
      b.onclick = () => setBrushColor(c); bar.append(b);
    });
  });

  instruments.querySelector('[data-clear]').onclick = () => {
    if (!confirm('Очистить все линии и отметки на схеме?')) return;
    pushUndo(); diagram.marks = []; diagram.strokes = []; selected = null; persist(); refresh();
  };

  discField = instruments.querySelector('[data-discipline]');
  discField.append(new Option('Без дисциплины', ''));
  const gSprint = document.createElement('optgroup'); gSprint.label = 'Спринтерские дисциплины';
  const gTemp = document.createElement('optgroup'); gTemp.label = 'Темповые дисциплины';
  for (const [id, d] of Object.entries(disciplines)) (d.cat === 'Спринтерская' ? gSprint : gTemp).append(new Option(d.name, id));
  discField.append(gSprint, gTemp);
  discField.value = discipline;
  discField.onchange = () => {
    discipline = discField.value;
    if (discipline && !diagram.marks.length && !diagram.strokes.length) applyPreset(discipline);
    else { persist(); refresh(); }
  };
  instruments.querySelector('[data-preset]').onclick = () => applyPreset(discipline);

  chipsBox = instruments.querySelector('.track-chips'); sliderBox = instruments.querySelector('.track-slider-box');
  lengthField = instruments.querySelector('input[type=number]'); surfaceField = instruments.querySelector('[data-surface]');
  lengthField.value = length;
  for (const [id, lbl] of Object.entries(surfaces)) surfaceField.append(new Option(lbl, id));
  surfaceField.value = surface;
  lengthField.onchange = () => { if (lengthField.reportValidity()) { length = lengthField.valueAsNumber; persist(); refresh(); } };
  surfaceField.onchange = () => { surface = surfaceField.value; persist(); };
  instruments.querySelectorAll('[data-length]').forEach(b => b.onclick = () => { lengthField.value = b.dataset.length; lengthField.onchange(); });

  const toggleBtn = actions.querySelector('[data-toggle]');
  toggleBtn.onclick = () => {
    instruments.hidden = !instruments.hidden;
    toggleBtn.setAttribute('aria-pressed', String(!instruments.hidden));
    toggleBtn.textContent = instruments.hidden ? '🎛 Ползунки' : '🎛 Свернуть ползунки';
  };
  actions.querySelector('[data-reset]').onclick = () => {
    length = track.length; surface = track.surface; discipline = track.discipline || ''; diagram = normalizeDiagram(track.diagram); undo = [];
    selected = isCombinedSF(diagram) ? { kind: 'start-finish' } : { kind: 'start' };
    try { localStorage.removeItem(draftKey); } catch {}
    lengthField.value = length; surfaceField.value = surface; discField.value = discipline; status.textContent = 'Изменения сброшены'; refresh();
  };
  const saveButton = actions.querySelector('[data-save]');
  saveButton.onclick = async () => {
    if (!lengthField.reportValidity()) return;
    saveButton.disabled = true; fsSave.disabled = true;
    try {
      await save({ ...track, length: lengthField.valueAsNumber, surface, discipline, diagram });
      try { localStorage.removeItem(draftKey); } catch {}
      dialog.close();
    } catch (err) {
      persist(); status.textContent = err?.message ? `${err.message} (черновик сохранён)` : 'Ошибка сохранения. Повторите позже.';
      saveButton.disabled = false; fsSave.disabled = false;
    }
  };
  fsSave.onclick = () => saveButton.click();

  const ptClamp = p => ({ x: clamp(Math.round(p.x), 0, 600), y: clamp(Math.round(p.y), 0, 340) });
  preview.addEventListener('pointerdown', e => {
    if (pointer != null || saveButton.disabled || e.button > 0) return;
    e.preventDefault();
    const p = view.position(e);
    if (mode === 'draw') {
      if (diagram.strokes.length >= 100) { status.textContent = 'Предел линий. Очистите лишнее.'; return; }
      pushUndo(); pointer = e.pointerId; preview.setPointerCapture(pointer);
      stroke = { color: brushColor, points: [ptClamp(p)] }; diagram.strokes.push(stroke); view.paint(); return;
    }
    if (mode === 'move') {
      const hit = e.target.closest?.('[data-role]');
      if (!hit) return;
      const role = hit.dataset.role, idx = hit.dataset.index !== undefined ? Number(hit.dataset.index) : undefined;
      pushUndo(); pointer = e.pointerId; preview.setPointerCapture(pointer);
      const cAt = view.closest(p);
      selected = role === 'start-finish' ? { kind: 'start-finish' } : (role === 'start' ? { kind: 'start' } : (role === 'finish' ? { kind: 'finish' } : { kind: 'mark', index: idx }));
      const m = idx !== undefined ? diagram.marks[idx] : null;
      dragState = { role, index: idx, moved: false, origAt: m ? m.at : 0, origSpan: m ? (m.span || 0.15) : 0, offset: m ? wrap01(cAt - m.at) : 0 };
      view.paint(); renderChips(); renderSliderPanel(); return;
    }
    if (diagram.marks.length >= 100) { status.textContent = 'Предел отметок.'; return; }
    pushUndo();
    const at = view.closest(p);
    if (mode === 'split') {
      diagram.marks.push({ type: 'split', at, label: '' });
      selected = { kind: 'mark', index: diagram.marks.length - 1 }; setMode('move'); persist(); refresh(); return;
    }
    diagram.marks.push({ type: mode, at, span: 0.02, label: '' });
    const idx = diagram.marks.length - 1; selected = { kind: 'mark', index: idx };
    pointer = e.pointerId; preview.setPointerCapture(pointer);
    dragState = { role: 'zone-swipe', index: idx, moved: false, origAt: at };
    view.paint();
  });

  preview.addEventListener('pointermove', e => {
    if (e.pointerId !== pointer) return;
    if (mode === 'draw') {
      if (stroke.points.length >= 400) return;
      const next = ptClamp(view.position(e)), last = stroke.points.at(-1);
      if (Math.hypot(next.x - last.x, next.y - last.y) < 2) return;
      stroke.points.push(next); view.paint(); return;
    }
    if (!dragState) return;
    dragState.moved = true;
    const frac = view.closest(view.position(e)), { role, index } = dragState;
    if (role === 'start-finish') { diagram.start = frac; diagram.finish = frac; }
    else if (role === 'start') diagram.start = frac;
    else if (role === 'finish') diagram.finish = frac;
    else if (role === 'split') diagram.marks[index].at = frac;
    else if (role === 'zone-body') diagram.marks[index].at = wrap01(frac - dragState.offset);
    else if (role === 'zone-start') {
      const endAt = wrap01(dragState.origAt + dragState.origSpan), sp = clamp(wrap01(endAt - frac), 0.02, 0.96);
      diagram.marks[index].at = wrap01(endAt - sp); diagram.marks[index].span = sp;
    } else if (role === 'zone-end' || role === 'zone-swipe') {
      diagram.marks[index].span = clamp(wrap01(frac - diagram.marks[index].at), 0.02, 0.96);
    }
    view.paint(); renderSliderPanel();
  });

  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    preview.addEventListener(t, e => {
      if (e.pointerId !== pointer) return;
      pointer = undefined;
      if (dragState) {
        if (dragState.role === 'zone-swipe') {
          if (!dragState.moved || diagram.marks[dragState.index].span <= 0.03) diagram.marks[dragState.index].span = clamp(50 / length, 0.04, 0.5);
          setMode('move'); refresh();
        } else if (!dragState.moved) undo.pop();
        else renderChips();
        dragState = null;
      }
      persist();
    });
  }
  if (startFullscreen) toggleFs();
  dialog.showModal(); refresh();
}

export function mountTrackCard(card, raw, { trainer, date, save }) {
  if (!raw && !trainer) return;
  const track = normalizeTrack(raw);
  const section = document.createElement('section');
  section.className = 'track-card';
  section.innerHTML = '<div class="track-card-head"><h3>Схема велотрека</h3><button type="button" data-collapse>▾ Свернуть</button></div><div class="track-card-body"><div class="track-card-actions"></div></div>';
  const body = section.querySelector('.track-card-body'), actions = section.querySelector('.track-card-actions'), colBtn = section.querySelector('[data-collapse]');
  colBtn.onclick = () => { body.hidden = !body.hidden; colBtn.textContent = body.hidden ? '▸ Показать' : '▾ Свернуть'; };
  if (raw) {
    const meta = document.createElement('p'); meta.className = 'track-meta';
    meta.textContent = `${tidyNumber(track.length, track.length % 1 ? 1 : 0)} м · ${surfaces[track.surface]}`;
    body.insertBefore(meta, actions);
    const box = buildDisciplineBox(track.discipline);
    if (box) body.insertBefore(box, actions);
    const ovalBtn = document.createElement('button'); ovalBtn.className = 'track-preview'; ovalBtn.type = 'button'; ovalBtn.setAttribute('aria-label', 'Открыть схему велотрека');
    body.insertBefore(ovalBtn, actions);
    const svg = makeSvg(); ovalBtn.append(svg); trackView(svg, track.diagram, track.length, { discipline: track.discipline });
    const summary = formatZonesSummary(track.diagram, track.length);
    if (summary.length) {
      const ul = document.createElement('ul'); ul.className = 'track-zone-list';
      summary.forEach(it => { const li = document.createElement('li'); li.innerHTML = `<span class="track-zone-dot" style="background:${it.color};"></span>`; const s = document.createElement('span'); s.textContent = it.text; li.append(s); ul.append(li); });
      body.insertBefore(ul, actions);
    }
    const open = () => openTrackDiagram(track, { canEdit: trainer, draftKey: 'workout-track-draft:' + date, save });
    ovalBtn.onclick = open;
    const openBtn = document.createElement('button'); openBtn.type = 'button'; openBtn.setAttribute('data-open', ''); openBtn.textContent = 'Открыть схему'; openBtn.onclick = open;
    actions.append(openBtn);
  }
  if (trainer) {
    const draw = document.createElement('button'); draw.type = 'button'; draw.textContent = raw ? 'Редактировать' : 'Настроить / Рисовать';
    draw.setAttribute('data-draw', ''); draw.onclick = () => openTrackDiagram(track, { editing: true, canEdit: true, draftKey: 'workout-track-draft:' + date, save });
    actions.append(draw);
    if (raw) {
      const del = document.createElement('button'); del.type = 'button'; del.className = 'track-btn-danger'; del.textContent = '🗑 Удалить';
      del.onclick = async () => {
        if (!confirm('Удалить схему велотрека с этого дня?')) return;
        del.disabled = true;
        try { try { localStorage.removeItem('workout-track-draft:' + date); } catch {} await save(null); }
        catch (err) { alert(err?.message || 'Ошибка удаления'); del.disabled = false; }
      };
      actions.append(del);
    }
  }
  card.append(section);
}