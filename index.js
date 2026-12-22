const uniqueHexColors = ['#FF0099', '#00CC00', '#E6E600', '#6600CC', '#0099FF', '#993399', '#006633', '#CC9900', '#669933', '#FF99CC', '#330099', '#FF6600', '#9900CC', '#666633', '#CCCCFF'];

function initialize() {
    // Wait for Alpine to be ready before initializing
    document.addEventListener('alpine:init', () => {
        // Register an event listener to call the function each time the window is resized.
        window.addEventListener('resize', debounce(resizeCanvasAndRender, 250), false);
        // Draw canvas border for the first time.
        resizeCanvasAndRender();
    });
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
    if (!canvas || !chartArea) throw new Error('Chart area not found.');

    // Get the timeline selection safely through Alpine store instead of direct view model access
    const timelineState = Alpine.store('timelineSelect');
    if (!timelineState || !timelineState.selection) {
        canvas.style.display = 'none';
        if (emptyState) emptyState.style.display = 'flex';
        return;
    }

    canvas.style.display = 'block';
    if (emptyState) emptyState.style.display = 'none';
    canvas.setAttribute('width', chartArea.clientWidth);
    canvas.setAttribute('height', chartArea.clientHeight);
    render(canvas, timelineState.selection);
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

function render(canvas, dataJson) {
    // Clear previous render
    while (canvas.firstChild) canvas.removeChild(canvas.firstChild);

    const width = +canvas.getAttribute('width');
    const height = +canvas.getAttribute('height');
    // Bottom margin must fit the longest rotated event label (measured worst-case ~170px).
    const margin = { top: 20, right: 20, bottom: 180, left: 120 };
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
    for (const label of dataJson.yAxis.elements.map(d => d.text)) {
        const y = yScale(label) + yScale.bandwidth / 2;
        const tickGroup = svgEl('g', { class: 'tick', transform: `translate(0, ${y})` });
        tickGroup.appendChild(svgEl('line', { x1: -6, x2: 0, stroke: '#9ca3af' }));
        tickGroup.appendChild(svgEl('text', { class: 'span-label', x: -9, dy: '0.32em', 'text-anchor': 'end', 'font-size': 12, fill: '#374151' }, label));
        yAxisGroup.appendChild(tickGroup);
    }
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
        const bar = svgEl('rect', {
            class: 'period-bar',
            x: x,
            y: y,
            width: barWidth,
            height: barHeight,
            rx: 3,
            fill: colour,
            'fill-opacity': 0.9
        });
        const title = svgEl('title', {}, `${span.text || span.category} (${span.start} – ${span.end || 'present'})`);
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
    dataJson.xAxis.elements.forEach(function(item) {
      const spans = item.spans.toSorted(function(a, b){ return a.priority - b.priority; });
      spans.forEach(function(span) {
        const colour = appearanceFor(categories, span);
        const x = xScale(getScaleValue(span.start) || domain[0]);
        const eventGroup = svgEl('g', { class: 'event' });
        eventGroup.appendChild(svgEl('line', {
            class: 'event-bar',
            stroke: colour,
            'stroke-width': 1.5,
            'stroke-dasharray': '4 3',
            x1: x, y1: 0, x2: x, y2: innerHeight
        }));
        eventGroup.appendChild(svgEl('circle', { cx: x, cy: 0, r: 3, fill: colour }));
        const labelX = x;
        const labelY = 14 + innerHeight;
        eventGroup.appendChild(svgEl('text', {
            class: 'event-text',
            x: labelX,
            y: labelY,
            'font-size': 11,
            fill: '#374151',
            'text-anchor': 'end',
            transform: `rotate(-45 ${labelX} ${labelY})`
        }, item.text));
        eventsGroup.appendChild(eventGroup);
      });
    });
    chart.appendChild(eventsGroup);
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