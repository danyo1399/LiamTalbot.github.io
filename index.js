const uniqueHexColors = ['#FF0099', '#00CC00', '#E6E600', '#6600CC', '#0099FF', '#993399', '#006633', '#CC9900', '#669933', '#FF99CC', '#330099', '#FF6600', '#9900CC', '#666633', '#CCCCFF'];

// Minimum SVG width in pixels. On screens narrower than this the timeline
// stays at this width and the chart area pans horizontally instead of
// squeezing the chart into an unreadable strip.
const MIN_CHART_WIDTH = 640;

// Chart-area widths below this switch from the horizontal SVG chart to the
// vertical timeline list (matches the max-width in index.css).
const VERTICAL_BREAKPOINT = 768;

function initialize() {
    // Wait for Alpine to be ready before initializing
    document.addEventListener('alpine:init', () => {
        const chartArea = document.getElementById('chart-area');

        // Re-render whenever the chart area changes size. ResizeObserver also
        // catches device rotation and mobile browser chrome showing/hiding;
        // window resize is the fallback for older browsers.
        if (typeof ResizeObserver !== 'undefined' && chartArea) {
            new ResizeObserver(debounce(resizeCanvasAndRender, 150)).observe(chartArea);
        } else {
            window.addEventListener('resize', debounce(resizeCanvasAndRender, 250), false);
        }

        // Tapping/clicking a span bar, event marker, or vertical-timeline
        // item shows its details (native tooltips don't work on touch
        // devices). Delegated on the chart area so it covers both render
        // modes.
        chartArea.addEventListener('click', onChartClick);
        const detailClose = document.getElementById('span-detail-close');
        if (detailClose) detailClose.addEventListener('click', () => showSpanDetail(null));

        // Draw canvas border for the first time.
        resizeCanvasAndRender();
    });
}

// Shows or hides the span details caption. Pass null to hide it.
function showSpanDetail(detail) {
    const box = document.getElementById('span-detail');
    if (!box) return;
    if (!detail) {
        box.hidden = true;
        return;
    }
    box.querySelector('.span-detail-swatch').style.backgroundColor = detail.colour;
    box.querySelector('.span-detail-name').textContent = detail.name;
    box.querySelector('.span-detail-meta').textContent = detail.meta;
    box.hidden = false;
}

// Delegated click handler for the timeline SVG: shows details for the
// tapped bar/marker, or hides the caption when tapping empty space.
function onChartClick(event) {
    const target = event.target.closest('[data-detail]');
    showSpanDetail(target ? JSON.parse(target.getAttribute('data-detail')) : null);
}

// Returns a function, that, as long as it continues to be invoked, will not
// be triggered. The function will be called after it stops being called for
// N milliseconds. If `immediate` is passed, trigger the function on the
// leading edge, instead of the trailing.
function debounce(func, wait, immediate) {
	var timeout;
	return function() {
		var context = this, args = arguments;
		var later = function() {
			timeout = null;
			if (!immediate) func.apply(context, args);
		};
		var callNow = immediate && !timeout;
		clearTimeout(timeout);
		timeout = setTimeout(later, wait);
		if (callNow) func.apply(context, args);
	};
};

// Runs each time the DOM window resize event fires.
// Sizes the SVG to the chart area and re-renders the timeline.
function resizeCanvasAndRender() {
    const canvas = document.getElementById('dynamic-timeline');
    const chartArea = document.getElementById('chart-area');
    const emptyState = document.getElementById('empty-state');
    const verticalList = document.getElementById('vertical-timeline');
    if (!canvas || !chartArea) throw new Error('Chart area not found.');

    // Get the timeline selection safely through Alpine store instead of direct view model access
    const timelineState = Alpine.store('timelineSelect');
    if (!timelineState || !timelineState.selection) {
        canvas.style.display = 'none';
        if (verticalList) verticalList.hidden = true;
        chartArea.classList.remove('vertical-mode');
        if (emptyState) emptyState.style.display = 'flex';
        showSpanDetail(null);
        return;
    }

    if (emptyState) emptyState.style.display = 'none';

    // Narrow screens get a vertical timeline (time flows top to bottom as a
    // scrolling list with horizontal labels) instead of the horizontal chart,
    // which needs panning and rotated labels there.
    if (verticalList && chartArea.clientWidth < VERTICAL_BREAKPOINT) {
        canvas.style.display = 'none';
        verticalList.hidden = false;
        chartArea.classList.add('vertical-mode');
        renderVertical(verticalList, timelineState.selection);
        // Previously rendered bars/markers no longer exist; drop the caption.
        showSpanDetail(null);
        return;
    }

    if (verticalList) {
        verticalList.hidden = true;
        verticalList.innerHTML = '';
    }
    chartArea.classList.remove('vertical-mode');
    canvas.style.display = 'block';
    // Keep the chart at least MIN_CHART_WIDTH wide; the chart area pans
    // horizontally when the screen is narrower.
    canvas.setAttribute('width', Math.max(chartArea.clientWidth, MIN_CHART_WIDTH));
    canvas.setAttribute('height', chartArea.clientHeight);
    render(canvas, timelineState.selection);
    // Previously rendered bars/markers no longer exist; drop the caption.
    showSpanDetail(null);
}

// Minimal SVG helper: creates an element with attributes and children text.
function svgEl(name, attrs = {}, textContent = null) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attrs)) {
        el.setAttribute(key, value);
    }
    if (textContent !== null) el.textContent = textContent;
    return el;
}

// Linear scale: maps a value from the domain to the given range.
function linearScale(domain, range) {
    const [d0, d1] = domain;
    const [r0, r1] = range;
    const span = (d1 - d0) || 1;
    return function (value) {
        return r0 + ((value - d0) / span) * (r1 - r0);
    };
}

// Band scale: divides the range into equal bands with padding.
function bandScale(labels, range, padding = 0.2) {
    const [r0, r1] = range;
    const n = labels.length || 1;
    const step = (r1 - r0) / (n - padding + padding * 2);
    const bandwidth = step * (1 - padding);
    const index = new Map(labels.map((label, i) => [label, i]));
    return Object.assign(
        function (label) {
            return r0 + index.get(label) * step + step * padding;
        },
        { bandwidth }
    );
}

// Generates "nice" evenly spaced tick values covering the domain.
function niceTicks(domain, targetCount) {
    const [min, max] = domain;
    if (max <= min) return [min];
    const roughStep = (max - min) / Math.max(1, targetCount);
    const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
    const step = [1, 2, 5, 10].map(m => m * magnitude).find(s => s >= roughStep) || 10 * magnitude;
    const ticks = [];
    for (let t = Math.ceil(min / step) * step; t <= max; t += step) {
        ticks.push(Math.round(t));
    }
    return ticks;
}

// Looks up the colour for a span from the dataset's categories.
// Falls back to the category's first appearance (or a neutral grey) instead
// of throwing when a category/priority combination has no appearance defined.
function appearanceFor(categories, span) {
    const category = categories.find(c => c.category === span.category);
    if (!category) return '#9ca3af';
    const appearance = category.appearances.find(a => a.priority === span.priority)
        || category.appearances[0];
    return appearance ? appearance.colour : '#9ca3af';
}

// Picks black or white text for best contrast against a background hex colour.
function contrastColor(hex) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.6 ? '#1f2937' : '#ffffff';
}

const AXIS_FONT = '12px system-ui, sans-serif';
const LABEL_FONT = '11px system-ui, sans-serif';

// Measures text width using a scratch canvas context.
function measureTextWidth(text, font) {
    measureTextWidth.ctx = measureTextWidth.ctx || document.createElement('canvas').getContext('2d');
    measureTextWidth.ctx.font = font;
    return measureTextWidth.ctx.measureText(text).width;
}

// Shortens text with an ellipsis until it fits in maxWidth pixels.
function truncateToWidth(text, maxWidth, font) {
    if (measureTextWidth(text, font) <= maxWidth) return text;
    let trimmed = String(text);
    while (trimmed.length > 1 && measureTextWidth(trimmed + '…', font) > maxWidth) {
        trimmed = trimmed.slice(0, -1);
    }
    return trimmed + '…';
}

// Human-readable date range for a span, e.g. "1983-07-25 – present".
function formatSpanDates(span) {
    return `${span.start || '?'} – ${span.end || 'present'}`;
}

// Computes chart margins from the actual label content and available size.
// Left fits the longest Y-axis label (capped; longer labels get an ellipsis).
// Bottom fits the longest event label rotated by -45° (its vertical footprint
// is width × sin 45°), capped so the plot always keeps a usable height.
function computeMargins(dataJson, height) {
    const top = 20;
    const right = 20;

    const yLabels = dataJson.yAxis.elements.map(d => d.text);
    const longestYLabel = Math.max(0, ...yLabels.map(label => measureTextWidth(label, AXIS_FONT)));
    const left = Math.max(48, Math.min(longestYLabel + 16, 240));

    const xLabels = dataJson.xAxis.elements.map(d => d.text);
    const longestXLabel = Math.max(0, ...xLabels.map(label => measureTextWidth(label, LABEL_FONT)));

    const bottomCap = Math.max(36, Math.min(180, height - top - 120));
    // 46px covers the tick marks and year labels (which end ~21px below the
    // axis) plus clearance before the rotated event labels begin.
    const bottom = Math.min(Math.max(56, longestXLabel * Math.SQRT1_2 + 46), bottomCap);
    // Longest event label that still fits in the bottom margin when rotated.
    const maxLabelWidth = Math.max(40, (bottom - 46) / Math.SQRT1_2);

    return { top, right, bottom, left, maxLabelWidth };
}

function render(canvas, dataJson) {
    // Clear previous render
    while (canvas.firstChild) canvas.removeChild(canvas.firstChild);

    const width = +canvas.getAttribute('width');
    const height = +canvas.getAttribute('height');
    // Margins adapt to the actual label lengths (and the available height)
    // so small screens don't waste space or clip labels.
    const margin = computeMargins(dataJson, height);
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const categories = dataJson.categories;
    const domain = getDomain(dataJson);

    // Create scales for X and Y axes
    const xScale = linearScale(domain, [0, innerWidth]);
    const yScale = bandScale(dataJson.yAxis.elements.map(d => d.text), [0, innerHeight], 0.2);

    // Chart group translated by the margins
    const chart = svgEl('g', { transform: `translate(${margin.left}, ${margin.top})` });
    canvas.appendChild(chart);

    // Tick positions: roughly one tick per 90px of chart width
    const ticks = niceTicks(domain, Math.max(4, Math.floor(innerWidth / 90)));

    // Vertical gridlines behind everything else
    const gridGroup = svgEl('g', { class: 'grid' });
    for (const tick of ticks) {
        gridGroup.appendChild(svgEl('line', {
            x1: xScale(tick), y1: 0,
            x2: xScale(tick), y2: innerHeight,
            stroke: '#eef0f3'
        }));
    }
    chart.appendChild(gridGroup);

    // Render X axis (year labels along the bottom)
    const xAxisGroup = svgEl('g', { transform: `translate(0, ${innerHeight})` });
    xAxisGroup.appendChild(svgEl('line', { x1: 0, y1: 0, x2: innerWidth, y2: 0, stroke: '#9ca3af' }));
    for (const tick of ticks) {
        const x = xScale(tick);
        const tickGroup = svgEl('g', { class: 'tick', transform: `translate(${x}, 0)` });
        tickGroup.appendChild(svgEl('line', { y2: 6, stroke: '#9ca3af' }));
        tickGroup.appendChild(svgEl('text', { class: 'axis-label', y: 9, dy: '0.71em', 'text-anchor': 'middle', 'font-size': 12, fill: '#4b5563' }, String(tick)));
        xAxisGroup.appendChild(tickGroup);
    }
    chart.appendChild(xAxisGroup);

    // Render Y axis (element labels on the left)
    const yAxisGroup = svgEl('g');
    yAxisGroup.appendChild(svgEl('line', { x1: 0, y1: 0, x2: 0, y2: innerHeight, stroke: '#9ca3af' }));
    // When bands are thinner than a label (short screens, dense datasets),
    // draw only every Nth label to avoid an illegible pile-up.
    const labelStride = Math.max(1, Math.ceil(14 / yScale.bandwidth));
    dataJson.yAxis.elements.forEach(function(item, i) {
        if (i % labelStride !== 0) return;
        const label = item.text;
        const y = yScale(label) + yScale.bandwidth / 2;
        const tickGroup = svgEl('g', { class: 'tick', transform: `translate(0, ${y})` });
        tickGroup.appendChild(svgEl('line', { x1: -6, x2: 0, stroke: '#9ca3af' }));
        tickGroup.appendChild(svgEl('text', { class: 'span-label', x: -9, dy: '0.32em', 'text-anchor': 'end', 'font-size': 12, fill: '#374151' }, truncateToWidth(label, margin.left - 16, AXIS_FONT)));
        yAxisGroup.appendChild(tickGroup);
    });
    chart.appendChild(yAxisGroup);

    // Render period bars for Y axis elements. Each distinct priority within a
    // band gets its own lane so overlapping spans stay readable.
    const periodsGroup = svgEl('g', { class: 'periods' });
    dataJson.yAxis.elements.forEach(function(item) {
      const spans = item.spans.toSorted(function(a, b){ return a.priority - b.priority; });
      const lanePriorities = [...new Set(spans.map(s => s.priority))];
      const laneHeight = yScale.bandwidth / Math.max(1, lanePriorities.length);
      const barHeight = Math.max(6, Math.min(laneHeight - 4, 24));
      spans.forEach(function(span) {
        const colour = appearanceFor(categories, span);
        const x = xScale(getScaleValue(span.start) || domain[0]);
        const laneIndex = lanePriorities.indexOf(span.priority);
        const y = yScale(item.text) + laneIndex * laneHeight + (laneHeight - barHeight) / 2;
        const barWidth = Math.max(2, xScale(getScaleValue(span.end) || domain[1]) - x);
        const detail = {
            name: span.text || span.category,
            meta: `${span.category} · ${formatSpanDates(span)}`,
            colour: colour
        };
        const bar = svgEl('rect', {
            class: 'period-bar',
            x: x,
            y: y,
            width: barWidth,
            height: barHeight,
            rx: 3,
            fill: colour,
            'fill-opacity': 0.9,
            'data-detail': JSON.stringify(detail)
        });
        const title = svgEl('title', {}, `${detail.name} (${formatSpanDates(span)})`);
        bar.appendChild(title);
        periodsGroup.appendChild(bar);

        // Label inside the bar when there is room for it
        const labelText = span.text || span.category;
        if (labelText && barWidth > labelText.length * 7 + 12) {
            periodsGroup.appendChild(svgEl('text', {
                class: 'period-label',
                x: x + 6,
                y: y + barHeight / 2,
                dy: '0.32em',
                'font-size': 11,
                fill: contrastColor(colour),
                'pointer-events': 'none'
            }, labelText));
        }
      });
    });
    chart.appendChild(periodsGroup);

    // Render event lines and labels for X axis elements
    const eventsGroup = svgEl('g', { class: 'events' });
    const eventLabels = [];
    dataJson.xAxis.elements.forEach(function(item) {
      const spans = item.spans.toSorted(function(a, b){ return a.priority - b.priority; });
      spans.forEach(function(span) {
        const colour = appearanceFor(categories, span);
        const x = xScale(getScaleValue(span.start) || domain[0]);
        const detail = {
            name: span.text || item.text,
            meta: `${span.category} · ${formatSpanDates(span)}`,
            colour: colour
        };
        const eventGroup = svgEl('g', { class: 'event', 'data-detail': JSON.stringify(detail) });
        // Wide invisible line so the thin dashed marker is easy to tap.
        eventGroup.appendChild(svgEl('line', {
            class: 'event-hit',
            stroke: 'transparent',
            'stroke-width': 12,
            'pointer-events': 'stroke',
            x1: x, y1: 0, x2: x, y2: innerHeight
        }));
        eventGroup.appendChild(svgEl('line', {
            class: 'event-bar',
            stroke: colour,
            'stroke-width': 1.5,
            'stroke-dasharray': '4 3',
            x1: x, y1: 0, x2: x, y2: innerHeight
        }));
        eventGroup.appendChild(svgEl('circle', { cx: x, cy: 0, r: 3, fill: colour }));
        eventsGroup.appendChild(eventGroup);

        // Collect labels for a placement pass below, so overlapping labels
        // can be staggered onto lower rows instead of piling up on one line.
        const text = truncateToWidth(span.text || item.text, margin.maxLabelWidth, LABEL_FONT);
        if (text) {
            eventLabels.push({ x: x, text: text, detail: detail, width: measureTextWidth(text, LABEL_FONT) });
        }
      });
    });

    // Place event labels greedily: each label takes the topmost row whose
    // diagonal band doesn't collide with an already-placed label. A -45°
    // end-anchored label occupies a diagonal band of width ≈ text width;
    // two labels collide when their anchors sit within one line height
    // perpendicular distance and their extents along the band overlap.
    // Labels that fit no row (including those past the row cap) are omitted
    // — tapping the marker still shows their details.
    const ROW_STEP = 16;
    const LINE_CLEARANCE = 11;
    // Start below the year tick labels (glyphs end ~21px below the axis) so
    // the rotated labels don't sweep through them.
    const labelBaseY = 26 + innerHeight;
    const maxProjected = eventLabels.reduce((m, l) => Math.max(m, l.width * Math.SQRT1_2), 0);
    // Rows may use the slack between the bottom margin and the SVG edge.
    const maxRow = Math.max(0, Math.floor((height - 6 - labelBaseY - maxProjected) / ROW_STEP));
    // Cap the cascade so dense datasets on small screens don't fill the
    // bottom with a deep wall of text.
    const MAX_LABEL_ROWS = 4;
    const placedLabels = [];
    for (const label of eventLabels.toSorted((a, b) => a.x - b.x)) {
        for (let row = 0; row <= maxRow && row < MAX_LABEL_ROWS; row++) {
            const y = labelBaseY + row * ROW_STEP;
            const collides = placedLabels.some(function(p) {
                const dx = label.x - p.x;
                const dy = y - p.y;
                // Perpendicular distance between the two parallel diagonals.
                if (Math.abs(dx + dy) * Math.SQRT1_2 >= LINE_CLEARANCE) return false;
                // Overlap of their extents measured along the diagonals.
                const along = (dy - dx) * Math.SQRT1_2;
                return along < p.width * Math.SQRT2 && along + label.width > 0;
            });
            if (!collides) {
                placedLabels.push({ x: label.x, y: y, width: label.width });
                eventsGroup.appendChild(svgEl('text', {
                    class: 'event-text',
                    x: label.x,
                    y: y,
                    'font-size': 11,
                    fill: '#374151',
                    'text-anchor': 'end',
                    'data-detail': JSON.stringify(label.detail),
                    transform: `rotate(-45 ${label.x} ${y})`
                }, label.text));
                break;
            }
        }
    }
    chart.appendChild(eventsGroup);
}

// Creates an HTML element with an optional class and text content.
function domEl(name, className, textContent) {
    const el = document.createElement(name);
    if (className) el.className = className;
    if (textContent !== null && textContent !== undefined) el.textContent = textContent;
    return el;
}

// Vertical (narrow-screen) rendering: time flows top to bottom as a scrolling
// list. Releases (x-axis) and member lineup changes (y-axis span starts/ends)
// merge into one chronological sequence on a single rail, grouped under
// decade headers. Every label is horizontal, so there is nothing to rotate,
// stagger, or pan — dense clusters simply take more vertical space.
function renderVertical(list, dataJson) {
    while (list.firstChild) list.removeChild(list.firstChild);

    const categories = dataJson.categories;
    const items = [];

    // Releases: order 0 sorts them ahead of lineup changes on the same date.
    dataJson.xAxis.elements.forEach(function(item) {
        item.spans.forEach(function(span) {
            const value = getScaleValue(span.start);
            if (value === undefined) return; // undated entries can't sit on the rail
            const name = span.text || item.text;
            const colour = appearanceFor(categories, span);
            items.push({
                order: 0, value: value, kind: 'release', name: name,
                meta: `${span.category} · ${span.start}`,
                colour: colour,
                detail: { name: name, meta: `${span.category} · ${formatSpanDates(span)}`, colour: colour }
            });
        });
    });

    // Lineup changes: a member joining (span start) or leaving (span end).
    // An absent or unparseable end (e.g. "present") simply has no leaving row.
    dataJson.yAxis.elements.forEach(function(item) {
        item.spans.forEach(function(span) {
            const colour = appearanceFor(categories, span);
            const start = getScaleValue(span.start);
            if (start !== undefined) {
                items.push({
                    order: 1, value: start, kind: 'change',
                    name: `${item.text} joins`, meta: span.category, colour: colour,
                    detail: { name: `${item.text} — ${span.category}`, meta: `from ${span.start}`, colour: colour }
                });
            }
            const end = getScaleValue(span.end);
            if (end !== undefined) {
                items.push({
                    order: 1, value: end, kind: 'change',
                    name: `${item.text} leaves`, meta: span.category, colour: colour,
                    detail: { name: `${item.text} — ${span.category}`, meta: `until ${span.end}`, colour: colour }
                });
            }
        });
    });

    items.sort(function(a, b) { return a.value - b.value || a.order - b.order; });

    let lastDecade = null;
    for (const item of items) {
        const decade = `${Math.floor(item.value / 10) * 10}s`;
        if (decade !== lastDecade) {
            list.appendChild(domEl('li', 'vt-decade', decade));
            lastDecade = decade;
        }
        const li = domEl('li', `vt-item ${item.kind === 'release' ? 'vt-release' : 'vt-change'}`);
        const dot = domEl('span', 'vt-dot');
        dot.style.backgroundColor = item.colour;
        li.appendChild(dot);
        const body = domEl('div', 'vt-body');
        body.appendChild(domEl('div', 'vt-name', item.name));
        body.appendChild(domEl('div', 'vt-meta', item.meta));
        li.appendChild(body);
        if (item.detail) li.setAttribute('data-detail', JSON.stringify(item.detail));
        list.appendChild(li);
    }
}

function getDomain(dataJson) {
  var minVal = 9999, maxVal = 0;
  dataJson.xAxis.elements.forEach(function(item) {
    item.spans.forEach(function(s) {
      let thisStart = getScaleValue(s.start);
      let thisEnd   = getScaleValue(s.end);
      if (thisStart && thisStart < minVal) minVal = thisStart;
      if (thisEnd   && thisEnd > maxVal)   maxVal = thisEnd;
      if (thisStart && thisStart > maxVal) maxVal = thisStart;
    });
  });
  dataJson.yAxis.elements.forEach(function(item) {
    item.spans.forEach(function(s) {
      let thisStart = getScaleValue(s.start);
      let thisEnd   = getScaleValue(s.end);
      if (thisStart && thisStart < minVal) minVal = thisStart;
      if (thisEnd   && thisEnd > maxVal)   maxVal = thisEnd;
      if (thisStart && thisStart > maxVal) maxVal = thisStart;
    });
  });
  var padding = (maxVal - minVal) / 100 * 3;
  return [ minVal - padding, maxVal + padding ];
}

function isDate(val) {
  return (new Date(val) !== 'Invalid Date' && !isNaN(new Date(val)))
}
function isWholeNumber(val) {
  if (typeof val === 'number' && val % 1 === 0) {
    return true;
  } else {
    return false;
  }
}
function getScaleValue(val) {
  if (isWholeNumber(val)) return parseInt(val);
  if (isDate(val)) {
    let theDate = new Date(val);
    let partYear = calculatePercentageThroughYear(theDate);
    return parseFloat(theDate.getFullYear() + partYear);
  }
  return undefined;
}

function calculatePercentageThroughYear(theDate) {
  let daysInYear = 365;
  let daysInMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let totalDaysPassed = 0;

  for (let i = 0; i < theDate.getMonth(); i++) {
    totalDaysPassed += daysInMonth[i];
  }
  totalDaysPassed += theDate.getDay();

  return totalDaysPassed / daysInYear;
}

// This script loads synchronously in <head>, before the deferred Alpine.js
// bundle, so registering the alpine:init listener here guarantees it runs
// before Alpine dispatches that event. (Registering it from window.onload
// instead would be too late: alpine:init fires on DOMContentLoaded.)
initialize();