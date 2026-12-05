const surfaces = { wood: 'Дерево', concrete: 'Бетон / цемент', asphalt: 'Асфальт', other: 'Другое' };
const tidyNumber = (n, digits) => n.toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const entries = raw => Object.values(raw ?? {}).filter(Boolean);
const within = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const wrap01 = (v) => ((v % 1) + 1) % 1;
const fracDist = (a, b) => Math.abs(((a - b + 1.5) % 1) - 0.5);
const isCombinedSF = (d) => fracDist(d.start, d.finish) < 0.004;

function normalizeDiagram(raw) {
  const angle = (n, fallback) => within(n, 0, 1) ? wrap01(n) : fallback;
  const validPoint = p => within(p?.x, 0, 600) && within(p?.y, 0, 340);
  const start = angle(raw?.start, 0.12);
  const finish = angle(raw?.finish, start);
  return {
    start, finish,
    rotated: Boolean(raw?.rotated),
    marks: entries(raw?.marks).filter(m => ['split', 'accelerate', 'ease'].includes(m.type) && within(m.at, 0, 1))
      .map(m => ({
        type: m.type,
        at: wrap01(m.at),
        ...(m.type !== 'split' ? { span: within(m.span, 0.01, 0.98) ? m.span : 0.15 } : {}),
        label: String(m.label ?? '').slice(0, 64)
      })),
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
const colors = { start: '#4ade80', finish: '#f87171', split: '#f8fafc', accelerate: '#4ade80', ease: '#f59e0b' };
const tools = {
  move: '✋ Двигать',
  draw: '✏️ Рисовать',
  split: '+ Отсечка',
  accelerate: '+ Разгон',
  ease: '+ Сброс темпа'
};
const zoneNames = { accelerate: 'Разгон', ease: 'Сброс темпа', split: 'Отсечка' };

function svgNode(name, attrs, value) {
  const node = document.createElementNS(NS, name);
  for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, val);
  if (value !== undefined && value !== '') node.textContent = value;
  return node;
}

function formatZonesSummary(diagram, length) {
  const items = [];
  for (const m of diagram.marks) {
    if (m.type === 'accelerate' || m.type === 'ease') {
      const fromM = Math.round(splitDistance(m.at, diagram.start, length));
      const lenM = Math.max(1, Math.round((m.span || 0.15) * length));
      const toM = Math.round((fromM + lenM) % length || length);
      items.push({
        color: colors[m.type],
        text: `${zoneNames[m.type]} · ${fromM}–${toM} м${m.label ? ` · ${m.label}` : ''}`
      });
    } else if (m.type === 'split' && m.label) {
      const d = splitDistance(m.at, diagram.start, length);
      items.push({
        color: '#38bdf8',
        text: `${tidyNumber(d, d % 1 ? 1 : 0)} м · ${m.label}`
      });
    }
  }
  return items;
}

function trackView(base, diagram, length, { interactive = false, getSelected = () => null } = {}) {
  base.innerHTML = '<g><path class="track-edge"/><path class="track-lane"/><path class="track-line"/><g class="track-notes"></g></g>';
  base.setAttribute('viewBox', diagram.rotated ? '-20 -36 380 672' : '-36 -20 672 380');
  const layer = base.firstElementChild;
  if (diagram.rotated) layer.setAttribute('transform', 'translate(340 0) rotate(90)');
  const paths = [...base.querySelectorAll('path')];
  paths.forEach(p => p.setAttribute('d', oval));
  const path = paths[2], total = path.getTotalLength(), notes = base.querySelector('.track-notes');
  const atPoint = fraction => path.getPointAtLength(total * wrap01(fraction));

  function geomAt(fraction) {
    const f = wrap01(fraction);
    const p1 = atPoint(f - 0.003), p2 = atPoint(f + 0.003);
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy) || 1;
    let nx = -dy / len, ny = dx / len;
    const p = atPoint(f);
    if ((p.x - 300) * nx + (p.y - 170) * ny < 0) { nx = -nx; ny = -ny; }
    return { p, nx, ny };
  }

  function addOutwardLabel(p, nx, ny, text) {
    let lx, ly, anchor;
    if (Math.abs(nx) < 0.35) {
      anchor = 'middle';
      lx = p.x + nx * 36;
      ly = p.y + ny * 37 + (ny > 0 ? 5 : -2);
    } else if (nx > 0) {
      anchor = 'start';
      lx = p.x + nx * 32;
      ly = p.y + ny * 32 + 4;
    } else {
      anchor = 'end';
      lx = p.x + nx * 32;
      ly = p.y + ny * 32 + 4;
    }
    const label = svgNode('text', { x: lx, y: ly, 'text-anchor': anchor, class: 'track-label' }, text);
    if (diagram.rotated) label.setAttribute('transform', `rotate(-90 ${lx} ${ly})`);
    notes.append(label);
  }

  function addTick(fraction, cls, titleText, role, index, isSel) {
    const { p, nx, ny } = geomAt(fraction);
    if (isSel) {
      notes.append(svgNode('line', {
        x1: p.x - nx * 26, y1: p.y - ny * 26, x2: p.x + nx * 26, y2: p.y + ny * 26,
        class: 'track-tick-selected'
      }));
    }
    const line = svgNode('line', {
      x1: p.x - nx * 23, y1: p.y - ny * 23, x2: p.x + nx * 23, y2: p.y + ny * 23,
      class: cls
    });
    line.append(svgNode('title', {}, titleText));
    notes.append(line);
    if (isSel) {
      notes.append(svgNode('circle', { cx: p.x, cy: p.y, r: 7, fill: '#38bdf8', stroke: '#0c1829', 'stroke-width': 2 }));
    }
    addOutwardLabel(p, nx, ny, titleText);
    if (interactive) {
      const hit = svgNode('circle', {
        cx: p.x, cy: p.y, r: 24, fill: 'transparent', style: 'cursor:grab;',
        'data-role': role, ...(index !== undefined ? { 'data-index': String(index) } : {})
      });
      notes.append(hit);
    }
  }

  function paint() {
    notes.replaceChildren();
    const sel = getSelected();

    for (const stroke of diagram.strokes) {
      const points = stroke.length === 1 ? [stroke[0], stroke[0]] : stroke;
      notes.append(svgNode('polyline', { points: points.map(p => p.x + ',' + p.y).join(' '), class: 'track-stroke' }));
    }

    diagram.marks.forEach((mark, index) => {
      if (mark.type !== 'accelerate' && mark.type !== 'ease') return;
      const isSel = sel?.kind === 'mark' && sel.index === index;
      const span = clamp(mark.span || 0.15, 0.01, 0.98);
      const points = Array.from({ length: 45 }, (_, i) => atPoint(mark.at + span * i / 44));
      const ptsAttr = points.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ');

      if (isSel) {
        notes.append(svgNode('polyline', {
          points: ptsAttr, fill: 'none', stroke: '#ffffff',
          'stroke-width': 18, 'stroke-opacity': 0.28, 'stroke-linecap': 'round'
        }));
      }
      notes.append(svgNode('polyline', {
        points: ptsAttr, fill: 'none', stroke: colors[mark.type],
        'stroke-width': 11, 'stroke-opacity': 0.85, 'stroke-linecap': 'round'
      }));

      if (interactive) {
        notes.append(svgNode('polyline', {
          points: ptsAttr, fill: 'none', stroke: 'transparent',
          'stroke-width': 28, 'stroke-linecap': 'round', style: 'cursor:grab;',
          'data-role': 'zone-body', 'data-index': String(index)
        }));
      }

      const pStart = atPoint(mark.at);
      const pEnd = atPoint(mark.at + span);
      [
        { p: pStart, role: 'zone-start' },
        { p: pEnd, role: 'zone-end' }
      ].forEach(({ p, role }) => {
        notes.append(svgNode('circle', {
          cx: p.x, cy: p.y, r: isSel ? 8.5 : 7,
          fill: colors[mark.type], stroke: isSel ? '#ffffff' : '#0c1829', 'stroke-width': 2.2
        }));
        if (interactive) {
          notes.append(svgNode('circle', {
            cx: p.x, cy: p.y, r: 22, fill: 'transparent', style: 'cursor:grab;',
            'data-role': role, 'data-index': String(index)
          }));
        }
      });
    });

    diagram.marks.forEach((mark, index) => {
      if (mark.type !== 'split') return;
      const isSel = sel?.kind === 'mark' && sel.index === index;
      const d = splitDistance(mark.at, diagram.start, length);
      const short = tidyNumber(d, d % 1 ? 1 : 0) + ' м';
      const title = mark.label ? `${short} · ${mark.label}` : short;
      addTick(mark.at, 'track-tick', title, 'split', index, isSel);
    });

    if (isCombinedSF(diagram)) {
      const isSel = sel?.kind === 'start' || sel?.kind === 'finish' || sel?.kind === 'start-finish';
      addTick(diagram.start, 'track-tick-sf', 'Старт / финиш', 'start-finish', undefined, isSel);
    } else {
      addTick(diagram.start, 'track-tick-sf', 'Старт', 'start', undefined, sel?.kind === 'start');
      addTick(diagram.finish, 'track-tick', 'Финиш', 'finish', undefined, sel?.kind === 'finish');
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
  const stage = dialog.querySelector('.track-stage');
  const instruments = dialog.querySelector('.track-instruments');
  const actions = dialog.querySelector('.track-dialog-actions');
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
  let view, mode = editing ? 'move' : 'view';
  let selected = isCombinedSF(diagram) ? { kind: 'start-finish' } : { kind: 'start' };
  let undo = [];
  let pointer, stroke, dragState = null;

  function persist() {
    if (!editing) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ original: JSON.stringify(track), length, surface, diagram }));
      status.textContent = 'Черновик сохранён на этом устройстве';
    } catch { status.textContent = 'Не удалось сохранить черновик на устройстве'; }
  }

  function pushUndo() {
    if (undo.length >= 30) undo.shift();
    undo.push(structuredClone(diagram));
  }

  function validateSelected() {
    if (!selected) return;
    if (selected.kind === 'mark' && !diagram.marks[selected.index]) selected = null;
    if ((selected?.kind === 'start-finish') && !isCombinedSF(diagram)) selected = { kind: 'start' };
    if ((selected?.kind === 'start' || selected?.kind === 'finish') && isCombinedSF(diagram)) selected = { kind: 'start-finish' };
    if (!selected) selected = isCombinedSF(diagram) ? { kind: 'start-finish' } : { kind: 'start' };
  }

  function refresh() {
    validateSelected();
    view = trackView(preview, diagram, length, { interactive: editing, getSelected: () => selected });
    if (editing) renderControls();
    else renderReadonlySummary();
  }

  function renderReadonlySummary() {
    const items = formatZonesSummary(diagram, length);
    if (!items.length) { instruments.innerHTML = ''; return; }
    instruments.innerHTML = `<ul class="track-zone-list" style="margin:4px 0;">${items.map(it => `<li><span class="track-zone-dot" style="background:${it.color};"></span><span>${it.text}</span></li>`).join('')}</ul>`;
  }

  dialog.addEventListener('close', () => { dialog.remove(); previous?.focus(); });
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.querySelector('[data-rotate]').onclick = () => { diagram.rotated = !diagram.rotated; refresh(); persist(); };

  let chipsBox, sliderBox, lengthField, surfaceField, toolBar;

  function setMode(nextMode) {
    mode = nextMode;
    if (toolBar) {
      for (const b of toolBar.children) {
        if (b.dataset.mode) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
      }
    }
  }

  function renderChips() {
    if (!chipsBox) return;
    chipsBox.replaceChildren();
    const addChip = (label, selObj, active) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.setAttribute('aria-pressed', String(active));
      btn.onclick = () => { selected = selObj; setMode('move'); view.paint(); renderChips(); renderSliderPanel(); };
      chipsBox.append(btn);
    };

    if (isCombinedSF(diagram)) {
      addChip('Старт / финиш', { kind: 'start-finish' }, selected?.kind === 'start-finish');
    } else {
      addChip('Старт', { kind: 'start' }, selected?.kind === 'start');
      addChip('Финиш', { kind: 'finish' }, selected?.kind === 'finish');
    }

    diagram.marks.forEach((m, i) => {
      const active = selected?.kind === 'mark' && selected.index === i;
      if (m.type === 'split') {
        const d = splitDistance(m.at, diagram.start, length);
        addChip(`${tidyNumber(d, d % 1 ? 1 : 0)} м`, { kind: 'mark', index: i }, active);
      } else {
        const fromM = Math.round(splitDistance(m.at, diagram.start, length));
        const toM = Math.round((fromM + Math.round((m.span || 0.15) * length)) % length || length);
        addChip(`${zoneNames[m.type]} ${fromM}–${toM} м`, { kind: 'mark', index: i }, active);
      }
    });
  }

  let sliderUndoPushed = false;
  function attachSliderUndo(rangeEl) {
    const start = () => { if (!sliderUndoPushed) { pushUndo(); sliderUndoPushed = true; } };
    rangeEl.addEventListener('pointerdown', start);
    rangeEl.addEventListener('keydown', start);
    rangeEl.addEventListener('change', () => { sliderUndoPushed = false; persist(); renderChips(); });
  }

  function renderSliderPanel() {
    if (!sliderBox) return;
    validateSelected();
    sliderBox.replaceChildren();

    if (selected.kind === 'start-finish' || selected.kind === 'start' || selected.kind === 'finish') {
      const isFinish = selected.kind === 'finish';
      const curFrac = isFinish ? diagram.finish : diagram.start;
      const title = selected.kind === 'start-finish' ? 'Старт / финиш' : (isFinish ? 'Финиш' : 'Старт');
      const meters = Math.round(curFrac * length);

      sliderBox.innerHTML = `
        <div class="track-slider-head"><span>📍 ${title}</span></div>
        <div class="track-slider-row">
          <div class="track-slider-lbl"><span>Позиция на треке</span><b data-readout>${meters} м</b></div>
          <input type="range" min="0" max="1000" step="1" value="${Math.round(curFrac * 1000)}" />
        </div>
        <label class="track-check-row">
          <input type="checkbox" ${isCombinedSF(diagram) ? 'checked' : ''} />
          <span>Финиш там же, где старт (Старт / финиш)</span>
        </label>
      `;
      const range = sliderBox.querySelector('input[type="range"]');
      const readout = sliderBox.querySelector('[data-readout]');
      const check = sliderBox.querySelector('input[type="checkbox"]');
      attachSliderUndo(range);
      range.oninput = () => {
        const nextF = wrap01(Number(range.value) / 1000);
        if (selected.kind === 'start-finish') {
          diagram.start = nextF;
          diagram.finish = nextF;
        } else if (isFinish) {
          diagram.finish = nextF;
        } else {
          diagram.start = nextF;
        }
        readout.textContent = `${Math.round(nextF * length)} м`;
        view.paint();
      };
      check.onchange = () => {
        pushUndo();
        if (check.checked) {
          diagram.finish = diagram.start;
          selected = { kind: 'start-finish' };
        } else {
          diagram.finish = wrap01(diagram.start + 0.75);
          selected = { kind: 'finish' };
        }
        persist(); refresh();
      };
      return;
    }

    if (selected.kind === 'mark') {
      const m = diagram.marks[selected.index];
      if (!m) return;

      if (m.type === 'split') {
        const dist = Math.round(splitDistance(m.at, diagram.start, length));
        sliderBox.innerHTML = `
          <div class="track-slider-head">
            <span>📏 Отсечка</span>
            <button type="button" class="track-btn-danger" data-del style="min-height:32px; padding:4px 10px; font-size:0.78rem;">🗑 Удалить</button>
          </div>
          <div class="track-slider-row">
            <div class="track-slider-lbl"><span>Дистанция от старта</span><b data-readout>${dist} м</b></div>
            <input type="range" min="0" max="${Math.round(length)}" step="1" value="${dist}" />
          </div>
          <div class="track-inline-edit">
            <input type="text" maxlength="64" placeholder="Подпись (необязательно)" value="${m.label.replace(/"/g, '&quot;')}" />
          </div>
        `;
        const range = sliderBox.querySelector('input[type="range"]');
        const readout = sliderBox.querySelector('[data-readout]');
        const txt = sliderBox.querySelector('input[type="text"]');
        attachSliderUndo(range);
        range.oninput = () => {
          const d = Number(range.value);
          m.at = wrap01(diagram.start + d / length);
          readout.textContent = `${d} м`;
          view.paint();
        };
        txt.oninput = () => { m.label = txt.value.slice(0, 64); view.paint(); };
        txt.onchange = () => { m.label = txt.value.trim().slice(0, 64); persist(); renderChips(); };
        sliderBox.querySelector('[data-del]').onclick = () => {
          pushUndo();
          diagram.marks.splice(selected.index, 1);
          selected = null;
          persist(); refresh();
        };
        return;
      }

      const startM = Math.round(splitDistance(m.at, diagram.start, length));
      const spanM = Math.max(5, Math.round((m.span || 0.15) * length));
      const endM = Math.round((startM + spanM) % length || length);

      sliderBox.innerHTML = `
        <div class="track-slider-head">
          <span style="color:${colors[m.type]};">● ${zoneNames[m.type]} · <span data-title-range>${startM}–${endM} м</span></span>
          <button type="button" class="track-btn-danger" data-del style="min-height:32px; padding:4px 10px; font-size:0.78rem;">🗑 Удалить</button>
        </div>
        <div class="track-slider-row">
          <div class="track-slider-lbl"><span>Начало зоны</span><b data-start-out>${startM} м</b></div>
          <input type="range" data-start min="0" max="${Math.round(length)}" step="1" value="${startM}" />
        </div>
        <div class="track-slider-row">
          <div class="track-slider-lbl"><span>Конец зоны (длина <span data-len-out>${spanM}</span> м)</span><b data-end-out>${endM} м</b></div>
          <input type="range" data-end min="0" max="${Math.round(length)}" step="1" value="${endM}" />
        </div>
        <div class="track-inline-edit">
          <input type="text" maxlength="64" placeholder="Задание (напр. Плавно поднять темп)" value="${m.label.replace(/"/g, '&quot;')}" />
        </div>
      `;
      const rStart = sliderBox.querySelector('[data-start]');
      const rEnd = sliderBox.querySelector('[data-end]');
      const outStart = sliderBox.querySelector('[data-start-out]');
      const outEnd = sliderBox.querySelector('[data-end-out]');
      const outLen = sliderBox.querySelector('[data-len-out]');
      const outTitle = sliderBox.querySelector('[data-title-range]');
      const txt = sliderBox.querySelector('input[type="text"]');

      const applyZoneMeters = (sM, eM) => {
        let len = (eM - sM + length) % length;
        if (len < 5) len = 5;
        if (len > length * 0.98) len = Math.round(length * 0.98);
        m.at = wrap01(diagram.start + sM / length);
        m.span = clamp(len / length, 0.01, 0.98);
        const finalEnd = Math.round((sM + len) % length || length);
        outStart.textContent = `${sM} м`;
        outEnd.textContent = `${finalEnd} м`;
        outLen.textContent = `${Math.round(len)}`;
        outTitle.textContent = `${sM}–${finalEnd} м`;
        view.paint();
      };

      attachSliderUndo(rStart);
      attachSliderUndo(rEnd);
      rStart.oninput = () => applyZoneMeters(Number(rStart.value), Number(rEnd.value));
      rEnd.oninput = () => applyZoneMeters(Number(rStart.value), Number(rEnd.value));
      txt.oninput = () => { m.label = txt.value.slice(0, 64); };
      txt.onchange = () => { m.label = txt.value.trim().slice(0, 64); persist(); renderChips(); };
      sliderBox.querySelector('[data-del]').onclick = () => {
        pushUndo();
        diagram.marks.splice(selected.index, 1);
        selected = null;
        persist(); refresh();
      };
    }
  }

  function renderControls() {
    renderChips();
    renderSliderPanel();
  }

  if (editing) {
    actions.innerHTML = '<button type="button" data-toggle>Скрыть инструменты</button><button type="button" data-save>Сохранить схему</button>';
    instruments.innerHTML = `
      <div class="track-tools"></div>
      <div class="track-chips"></div>
      <div class="track-slider-box"></div>
      <div class="workout-fields">
        <label>Круг, м <input type="number" min="155" max="500" step="0.1" required></label>
        <div><button type="button" data-length="250">250 м</button> <button type="button" data-length="333.3">333,3 м</button></div>
        <label>Покрытие <select></select></label>
      </div>
    `;
    toolBar = instruments.querySelector('.track-tools');
    chipsBox = instruments.querySelector('.track-chips');
    sliderBox = instruments.querySelector('.track-slider-box');
    lengthField = instruments.querySelector('input[type=number]');
    surfaceField = instruments.querySelector('select');

    lengthField.value = length;
    for (const [id, label] of Object.entries(surfaces)) surfaceField.append(new Option(label, id));
    surfaceField.value = surface;
    lengthField.onchange = () => {
      if (lengthField.reportValidity()) { length = lengthField.valueAsNumber; persist(); refresh(); }
    };
    surfaceField.onchange = () => { surface = surfaceField.value; persist(); };
    instruments.querySelectorAll('[data-length]').forEach(b => {
      b.onclick = () => { lengthField.value = b.dataset.length; lengthField.onchange(); };
    });

    for (const [id, text] of Object.entries(tools)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = text;
      button.dataset.mode = id;
      button.setAttribute('aria-pressed', String(mode === id));
      button.onclick = () => setMode(id);
      toolBar.append(button);
    }

    const auto100 = document.createElement('button');
    auto100.type = 'button';
    auto100.textContent = '📏 По 100 м';
    auto100.onclick = () => {
      pushUndo();
      for (let d = 100; d < length - 10; d += 100) {
        const at = wrap01(diagram.start + d / length);
        const exists = diagram.marks.some(m => m.type === 'split' && fracDist(m.at, at) < 0.02);
        if (!exists && diagram.marks.length < 100) {
          diagram.marks.push({ type: 'split', at, label: '' });
        }
      }
      setMode('move');
      persist(); refresh();
    };
    toolBar.append(auto100);

    const undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.textContent = '↩️ Отменить';
    undoBtn.onclick = () => {
      if (!undo.length) return;
      diagram = undo.pop();
      refresh(); persist();
    };
    toolBar.append(undoBtn);

    const toggle = dialog.querySelector('[data-toggle]');
    toggle.onclick = () => {
      instruments.hidden = !instruments.hidden;
      toggle.textContent = instruments.hidden ? 'Показать инструменты' : 'Скрыть инструменты';
    };

    const saveButton = dialog.querySelector('[data-save]');
    saveButton.onclick = async () => {
      if (!lengthField.reportValidity()) return;
      saveButton.disabled = true;
      try {
        await save({ ...track, length: lengthField.valueAsNumber, surface, diagram });
        try { localStorage.removeItem(draftKey); } catch {}
        dialog.close();
      } catch (err) {
        persist();
        status.textContent = (err && err.message) ? `${err.message} (черновик сохранён)` : 'Не удалось сохранить схему. Проверьте подключение и повторите.';
        saveButton.disabled = false;
      }
    };

    const point = p => ({ x: clamp(Math.round(p.x), 0, 600), y: clamp(Math.round(p.y), 0, 340) });

    preview.addEventListener('pointerdown', event => {
      if (instruments.hidden || pointer != null || saveButton.disabled || event.button > 0) return;
      event.preventDefault();
      const p = view.position(event);

      if (mode === 'draw') {
        if (diagram.strokes.length >= 100) { status.textContent = 'Достигнут предел линий. Отмените лишние действия.'; return; }
        pushUndo();
        pointer = event.pointerId;
        preview.setPointerCapture(pointer);
        stroke = [point(p)];
        diagram.strokes.push(stroke);
        view.paint();
        return;
      }

      if (mode === 'move') {
        const hit = event.target.closest?.('[data-role]');
        if (!hit) return;
        const role = hit.dataset.role;
        const idx = hit.dataset.index !== undefined ? Number(hit.dataset.index) : undefined;
        pushUndo();
        pointer = event.pointerId;
        preview.setPointerCapture(pointer);

        const clickAt = view.closest(p);
        if (role === 'start-finish') selected = { kind: 'start-finish' };
        else if (role === 'start') selected = { kind: 'start' };
        else if (role === 'finish') selected = { kind: 'finish' };
        else selected = { kind: 'mark', index: idx };

        const m = idx !== undefined ? diagram.marks[idx] : null;
        dragState = {
          role, index: idx, moved: false,
          origAt: m ? m.at : 0,
          origSpan: m ? (m.span || 0.15) : 0,
          offset: m ? wrap01(clickAt - m.at) : 0
        };
        view.paint();
        renderControls();
        return;
      }

      if (diagram.marks.length >= 100) { status.textContent = 'Достигнут предел отметок.'; return; }
      pushUndo();
      const at = view.closest(p);
      if (mode === 'split') {
        diagram.marks.push({ type: 'split', at, label: '' });
      } else {
        diagram.marks.push({ type: mode, at, span: clamp(50 / length, 0.04, 0.5), label: '' });
      }
      selected = { kind: 'mark', index: diagram.marks.length - 1 };
      setMode('move');
      persist();
      refresh();
    });

    preview.addEventListener('pointermove', event => {
      if (event.pointerId !== pointer) return;
      if (mode === 'draw') {
        if (stroke.length >= 400) return;
        const next = point(view.position(event)), last = stroke.at(-1);
        if (Math.hypot(next.x - last.x, next.y - last.y) < 2) return;
        stroke.push(next);
        view.paint();
        return;
      }
      if (dragState) {
        dragState.moved = true;
        const frac = view.closest(view.position(event));
        const { role, index } = dragState;
        if (role === 'start-finish') {
          diagram.start = frac;
          diagram.finish = frac;
        } else if (role === 'start') {
          diagram.start = frac;
        } else if (role === 'finish') {
          diagram.finish = frac;
        } else if (role === 'split') {
          diagram.marks[index].at = frac;
        } else if (role === 'zone-body') {
          diagram.marks[index].at = wrap01(frac - dragState.offset);
        } else if (role === 'zone-start') {
          const endAt = wrap01(dragState.origAt + dragState.origSpan);
          const newSpan = clamp(wrap01(endAt - frac), 0.02, 0.96);
          diagram.marks[index].at = wrap01(endAt - newSpan);
          diagram.marks[index].span = newSpan;
        } else if (role === 'zone-end') {
          const m = diagram.marks[index];
          m.span = clamp(wrap01(frac - m.at), 0.02, 0.96);
        }
        view.paint();
        renderSliderPanel();
      }
    });

    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      preview.addEventListener(type, event => {
        if (event.pointerId !== pointer) return;
        pointer = undefined;
        if (dragState) {
          if (!dragState.moved) undo.pop();
          dragState = null;
          renderChips();
        }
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

    const summary = formatZonesSummary(track.diagram, track.length);
    if (summary.length) {
      const ul = document.createElement('ul');
      ul.className = 'track-zone-list';
      summary.forEach(it => {
        const li = document.createElement('li');
        li.innerHTML = `<span class="track-zone-dot" style="background:${it.color};"></span>`;
        const span = document.createElement('span');
        span.textContent = it.text;
        li.append(span);
        ul.append(li);
      });
      section.insertBefore(ul, actions);
    }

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
    draw.textContent = raw ? 'Редактировать схему' : 'Настроить / Рисовать';
    draw.setAttribute('data-draw', '');
    draw.onclick = () => openTrackDiagram(track, {
      editing: true, draftKey: 'workout-track-draft:' + date, save
    });
    actions.append(draw);
  }
  card.append(section);
}