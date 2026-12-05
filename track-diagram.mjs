const surfaces = { wood: 'Дерево', concrete: 'Бетон / цемент', asphalt: 'Асфальт', other: 'Другое' };
const tidyNumber = (n, digits) => n.toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const entries = raw => Object.values(raw ?? {}).filter(Boolean);
const within = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;

function normalizeDiagram(raw) {
  const angle = (n, fallback) => within(n, 0, 1) ? n % 1 : fallback;
  const validPoint = p => within(p?.x, 0, 600) && within(p?.y, 0, 340);
  return {
    start: angle(raw?.start, 0.1), finish: angle(raw?.finish, 0.85),
    rotated: Boolean(raw?.rotated),
    marks: entries(raw?.marks).filter(m => ['split', 'accelerate', 'ease'].includes(m.type) && within(m.at, 0, 1))
      .map(m => ({ type: m.type, at: m.at, ...(within(m.span, 0.01, 1) ? { span: m.span } : {}), label: String(m.label ?? '').slice(0, 64) })),
    strokes: entries(raw?.strokes).map(s => entries(s).filter(validPoint)).filter(s => s.length)
  };
}

export function normalizeTrack(raw) {
  const length = Number(raw?.length);
  return {
    length: within(length, 155, 500) ? length : 250,
    surface: Object.hasOwn(surfaces, raw?.surface) ? raw.surface : 'wood',
    diagram: normalizeDiagram(raw?.diagram)
  };
}

export const splitDistance = (position, start, length) => Math.round(((position - start + 1) % 1) * length * 10) / 10;

const oval = 'M 180,266 H 420 A 96,96 0 0 0 420,74 H 180 A 96,96 0 0 0 180,266 Z';
const NS = 'http://www.w3.org/2000/svg';
const colors = { start: '#16a34a', finish: '#dc2626', split: '#2563eb', accelerate: '#7c3aed', ease: '#b45309' };
const tools = { draw: 'Рисовать', start: 'Старт', finish: 'Финиш', split: 'Отсечка', accelerate: 'Разгон', ease: 'Сброс темпа' };

function svgNode(name, attrs, value) {
  const node = document.createElementNS(NS, name);
  for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, val);
  if (value) node.textContent = value;
  return node;
}

function trackView(base, diagram, length) {
  base.innerHTML = '<g><path class="track-edge"/><path class="track-lane"/><path class="track-line"/><g class="track-notes"></g></g>';
  base.setAttribute('viewBox', diagram.rotated ? '0 0 340 600' : '0 0 600 340');
  const layer = base.firstElementChild;
  if (diagram.rotated) layer.setAttribute('transform', 'translate(340 0) rotate(90)');
  const paths = [...base.querySelectorAll('path')];
  paths.forEach(p => p.setAttribute('d', oval));
  const path = paths[2], total = path.getTotalLength(), notes = base.querySelector('.track-notes');
  const atPoint = fraction => path.getPointAtLength(total * fraction);
  function paint() {
    notes.replaceChildren();
    for (const stroke of diagram.strokes) {
      const points = stroke.length === 1 ? [stroke[0], stroke[0]] : stroke;
      notes.append(svgNode('polyline', { points: points.map(p => p.x + ',' + p.y).join(' '), class: 'track-stroke' }));
    }
    const marks = [...diagram.marks, { type: 'start', at: diagram.start }, { type: 'finish', at: diagram.finish }];
    for (const [index, mark] of marks.entries()) {
      if (mark.span && (mark.type === 'accelerate' || mark.type === 'ease')) {
        const points = Array.from({ length: 41 }, (_, i) => atPoint((mark.at + mark.span * i / 40) % 1));
        notes.append(svgNode('polyline', {
          points: points.map(p => p.x + ',' + p.y).join(' '),
          fill: 'none', stroke: colors[mark.type], 'stroke-width': 20, 'stroke-opacity': 0.6, 'stroke-linecap': 'round'
        }));
      }
      const point = atPoint(mark.at);
      const short = mark.type === 'split' ? tidyNumber(splitDistance(mark.at, diagram.start, length), 1) + ' м' : tools[mark.type];
      const title = mark.label ? short + ' · ' + mark.label : short;
      const shape = svgNode('circle', { cx: point.x, cy: point.y, r: ['accelerate', 'ease'].includes(mark.type) ? 17 : 9, fill: colors[mark.type], 'fill-opacity': ['accelerate', 'ease'].includes(mark.type) ? 0.65 : 1 });
      shape.append(svgNode('title', {}, title));
      const dx = point.x > 420 ? -14 : 14, dy = point.y > 170 ? -17 : 26;
      const label = svgNode('text', { x: point.x + dx, y: point.y + dy, 'text-anchor': dx < 0 ? 'end' : 'start', class: 'track-label' }, title);
      if (diagram.rotated) label.setAttribute('transform', 'rotate(-90 ' + (point.x + dx) + ' ' + (point.y + dy) + ')');
      if (index >= marks.length - 2) shape.setAttribute('stroke', 'white');
      notes.append(shape, label);
    }
  }
  function position(event) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(layer.getScreenCTM().inverse());
  }
  function closest(point) {
    let best = Infinity, at = 0;
    for (let i = 0; i < 720; i++) {
      const p = atPoint(i / 720), distance = (point.x - p.x) ** 2 + (point.y - p.y) ** 2;
      if (distance < best) { best = distance; at = i / 720; }
    }
    return at;
  }
  paint();
  return { paint, position, closest };
}

const makeSvg = () => svgNode('svg', { role: 'img', 'aria-label': 'Схема велотрека' });

function renderTrackDiagram(container, track) {
  const preview = makeSvg();
  container.append(preview);
  trackView(preview, normalizeDiagram(track.diagram), track.length);
}

function openTrackDiagram(track, { editing = false, draftKey, save } = {}) {
  const previous = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = 'track-dialog';
  dialog.innerHTML = '<header><h2>Схема велотрека</h2><button type="button" data-rotate>Повернуть</button><button type="button" data-close>Закрыть</button></header><div class="track-stage"></div><div class="track-dialog-actions"></div><div class="track-instruments"></div><div role="status" class="track-status"></div>';
  document.body.append(dialog);
  const stage = dialog.querySelector('.track-stage'), instruments = dialog.querySelector('.track-instruments'), actions = dialog.querySelector('.track-dialog-actions');
  const status = dialog.querySelector('.track-status');
  const preview = makeSvg();
  stage.append(preview);
  let length = track.length, surface = track.surface, draft;
  try { if (editing) draft = JSON.parse(localStorage.getItem(draftKey)); } catch {}
  if (draft && draft.original === JSON.stringify(track)) {
    length = draft.length;
    surface = draft.surface;
  } else draft = null;
  let diagram = normalizeDiagram(draft?.diagram ?? track.diagram);
  let view, mode = 'draw', pointer, stroke, undo = [];
  function refresh() { view = trackView(preview, diagram, length); }
  function persist() {
    if (!editing) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ original: JSON.stringify(track), length, surface, diagram }));
      status.textContent = 'Черновик сохранён на этом устройстве';
    } catch { status.textContent = 'Не удалось сохранить черновик на устройстве'; }
  }
  dialog.addEventListener('close', () => { dialog.remove(); previous?.focus(); });
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.querySelector('[data-rotate]').onclick = () => { diagram.rotated = !diagram.rotated; refresh(); persist(); };
  if (editing) {
    actions.innerHTML = '<button type="button" data-toggle>Скрыть инструменты</button><button type="button" data-save>Сохранить схему</button>';
    instruments.innerHTML = '<div class="workout-fields"><label>Круг, м <input type="number" min="155" max="500" step="0.1" required></label><div><button type="button" data-length="250">250 м</button> <button type="button" data-length="333.3">333,3 м</button></div><label>Покрытие <select></select></label></div><div class="track-tools"></div><label data-zone hidden>Длина зоны, м <input type="number" min="5" max="500" step="1" value="30"></label><label>Подпись отметки <input maxlength="64"></label><button type="button" data-undo>Отменить действие</button>';
    const toolBar = instruments.querySelector('.track-tools');
    const lengthField = instruments.querySelector('input[type=number]');
    const surfaceField = instruments.querySelector('select');
    const zone = instruments.querySelector('[data-zone]');
    const zoneLength = zone.querySelector('input');
    lengthField.value = length;
    for (const [id, label] of Object.entries(surfaces)) surfaceField.append(new Option(label, id));
    surfaceField.value = surface;
    lengthField.onchange = () => { if (lengthField.reportValidity()) { length = lengthField.valueAsNumber; persist(); refresh(); } };
    surfaceField.onchange = () => { surface = surfaceField.value; persist(); };
    instruments.querySelectorAll('[data-length]').forEach(button => button.onclick = () => { lengthField.value = button.dataset.length; lengthField.onchange(); });
    for (const [id, text] of Object.entries(tools)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = text;
      button.dataset.mode = id;
      button.setAttribute('aria-pressed', String(mode === id));
      button.onclick = () => {
        mode = id;
        zone.hidden = id !== 'accelerate' && id !== 'ease';
        for (const b of toolBar.children) b.setAttribute('aria-pressed', String(b.dataset.mode === id));
      };
      toolBar.append(button);
    }
    instruments.querySelector('[data-undo]').onclick = () => {
      if (!undo.length) return;
      diagram = undo.pop();
      refresh(); persist();
    };
    const toggle = dialog.querySelector('[data-toggle]');
    toggle.onclick = () => {
      instruments.hidden = !instruments.hidden;
      toggle.textContent = instruments.hidden ? 'Показать инструменты' : 'Скрыть инструменты';
      persist();
    };
    const saveButton = dialog.querySelector('[data-save]');
    saveButton.onclick = async () => {
      if (!lengthField.reportValidity()) return;
      saveButton.disabled = true;
      try {
        await save({ ...track, length: lengthField.valueAsNumber, surface, diagram });
        try { localStorage.removeItem(draftKey); } catch {}
        dialog.close();
      } catch {
        status.textContent = 'Не удалось сохранить схему. Черновик доступен на этом устройстве.';
        persist();
        status.textContent = 'Не удалось сохранить схему. Проверьте подключение и повторите.';
        saveButton.disabled = false;
      }
    };
    const point = p => ({ x: Math.max(0, Math.min(600, Math.round(p.x))), y: Math.max(0, Math.min(340, Math.round(p.y))) });
    preview.addEventListener('pointerdown', event => {
      if (instruments.hidden || pointer != null || saveButton.disabled || event.button > 0) return;
      event.preventDefault();
      if (undo.length >= 30) undo.shift();
      undo.push(structuredClone(diagram));
      const p = view.position(event);
      if (mode === 'draw') {
        if (diagram.strokes.length >= 100) { status.textContent = 'Достигнут предел линий. Отмените лишние действия.'; undo.pop(); return; }
        pointer = event.pointerId;
        preview.setPointerCapture(pointer);
        stroke = [point(p)];
        diagram.strokes.push(stroke);
      } else {
        const at = view.closest(p);
        if (mode === 'start' || mode === 'finish') diagram[mode] = at;
        else {
          const label = instruments.querySelector('input[maxlength]').value.trim();
          if (diagram.marks.length >= 100 || (!zone.hidden && !zoneLength.reportValidity())) { undo.pop(); return; }
          const span = zone.hidden ? {} : { span: Math.min(1, zoneLength.valueAsNumber / length) };
          diagram.marks.push({ type: mode, at, label, ...span });
        }
        persist();
      }
      view.paint();
    });
    preview.addEventListener('pointermove', event => {
      if (event.pointerId !== pointer || stroke.length >= 400) return;
      const next = point(view.position(event)), last = stroke.at(-1);
      if (Math.hypot(next.x - last.x, next.y - last.y) < 2) return;
      stroke.push(next);
      view.paint();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      preview.addEventListener(type, event => {
        if (event.pointerId !== pointer) return;
        pointer = undefined;
        persist();
      });
    }
  }
  dialog.showModal();
  refresh();
}

export function mountTrackCard(card, raw, { trainer, date, save }) {
  if (!raw && !trainer) return;
  const track = normalizeTrack(raw);
  const section = document.createElement('section');
  section.className = 'track-card';
  section.innerHTML = '<h3>Схема велотрека</h3><div class="track-card-actions"></div>';
  const actions = section.querySelector('.track-card-actions');
  if (raw) {
    const meta = document.createElement('p');
    meta.className = 'track-meta';
    meta.textContent = tidyNumber(track.length, track.length % 1 ? 1 : 0) + ' м · ' + surfaces[track.surface];
    const ovalButton = document.createElement('button');
    ovalButton.className = 'track-preview';
    ovalButton.type = 'button';
    ovalButton.setAttribute('aria-label', 'Открыть схему велотрека');
    section.insertBefore(meta, actions);
    section.insertBefore(ovalButton, actions);
    renderTrackDiagram(ovalButton, track);
    const open = () => openTrackDiagram(track);
    ovalButton.onclick = open;
    const openButton = document.createElement('button');
    openButton.type = 'button';
    openButton.setAttribute('data-open', '');
    openButton.textContent = 'Открыть схему';
    openButton.onclick = open;
    actions.append(openButton);
  }
  if (trainer) {
    const draw = document.createElement('button');
    draw.type = 'button';
    draw.textContent = 'Рисовать';
    draw.setAttribute('data-draw', '');
    draw.onclick = () => openTrackDiagram(track, {
      editing: true, draftKey: 'workout-track-draft:' + date, save
    });
    actions.append(draw);
  }
  card.append(section);
}
