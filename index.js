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
// Resets the canvas dimensions to match window,
// then draws the new borders accordingly.
function resizeCanvasAndRender() {    const canvas = document.getElementById('dynamic-timeline');
    if (!canvas) throw new Error('Canvas not found.');
    
    // Get the timeline selection safely through Alpine store instead of direct view model access
    const timelineState = Alpine.store('timelineSelect');
    if (!timelineState || !vm_timelineSelect || !vm_timelineSelect.optionSelected) { 
        canvas.style.display = 'none';
        return;
    }
    
    canvas.style.display = 'block';
    canvas.setAttribute('width', window.innerWidth);
    canvas.setAttribute('height', window.innerHeight - 50);
    render(canvas, vm_timelineSelect.optionSelected);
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

function render(canvas, dataJson) {
    // Clear previous render
    while (canvas.firstChild) canvas.removeChild(canvas.firstChild);

    const width = +canvas.getAttribute('width');
    const height = +canvas.getAttribute('height');
    const margin = { top: 20, right: 20, bottom: 100, left: 150 };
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

    // Render X axis (year labels along the bottom)
    const xAxisGroup = svgEl('g', { transform: `translate(0, ${innerHeight})` });
    xAxisGroup.appendChild(svgEl('line', { x1: 0, y1: 0, x2: innerWidth, y2: 0, stroke: '#333' }));
    for (const tick of niceTicks(domain, Math.round(domain[1] - domain[0]))) {
        const x = xScale(tick);
        const tickGroup = svgEl('g', { class: 'tick', transform: `translate(${x}, 0)` });
        tickGroup.appendChild(svgEl('line', { y2: 6, stroke: '#333' }));
        tickGroup.appendChild(svgEl('text', { class: 'axis-label', y: 9, dy: '0.71em', 'text-anchor': 'middle', 'font-size': 12 }, String(tick)));
        xAxisGroup.appendChild(tickGroup);
    }
    chart.appendChild(xAxisGroup);

    // Render Y axis (element labels on the left)
    const yAxisGroup = svgEl('g');
    yAxisGroup.appendChild(svgEl('line', { x1: 0, y1: 0, x2: 0, y2: innerHeight, stroke: '#333' }));
    for (const label of dataJson.yAxis.elements.map(d => d.text)) {
        const y = yScale(label) + yScale.bandwidth / 2;
        const tickGroup = svgEl('g', { class: 'tick', transform: `translate(0, ${y})` });
        tickGroup.appendChild(svgEl('line', { x1: -6, x2: 0, stroke: '#333' }));
        tickGroup.appendChild(svgEl('text', { class: 'span-label', x: -9, dy: '0.32em', 'text-anchor': 'end', 'font-size': 12 }, label));
        yAxisGroup.appendChild(tickGroup);
    }
    chart.appendChild(yAxisGroup);

    // Render period bars for Y axis elements
    const periodsGroup = svgEl('g', { class: 'periods' });
    dataJson.yAxis.elements.forEach(function(item) {
      const spans = item.spans.toSorted(function(a, b){ return a.priority - b.priority; });
      spans.forEach(function(span) {
        const appearance = categories.find(a => a.category === span.category).appearances.find(a => a.priority === span.priority);
        const x = Math.max(xScale(getScaleValue(span.start) || domain[0]), 1);
        const bar = svgEl('rect', {
            class: 'period-bar',
            stroke: appearance.colour,
            fill: appearance.colour,
            x: x,
            y: yScale(item.text) + ((yScale.bandwidth / 100 * 5) * (span.priority || 0)),
            width: xScale(getScaleValue(span.end) || domain[1]) - xScale(getScaleValue(span.start) || domain[0]),
            height: yScale.bandwidth - ((yScale.bandwidth / 100 * 10) * (span.priority || 0))
        });
        periodsGroup.appendChild(bar);
      });
    });
    chart.appendChild(periodsGroup);

    // Render event lines and labels for X axis elements
    const eventsGroup = svgEl('g', { class: 'events' });
    dataJson.xAxis.elements.forEach(function(item) {
      const spans = item.spans.toSorted(function(a, b){ return a.priority - b.priority; });
      spans.forEach(function(span) {
        const appearance = categories.find(a => a.category === span.category).appearances.find(a => a.priority === span.priority);
        const x = xScale(getScaleValue(span.start) || domain[0]);
        const eventGroup = svgEl('g', { class: 'event' });
        eventGroup.appendChild(svgEl('line', { class: 'event-bar', stroke: appearance.colour, x1: x, y1: 0, x2: x, y2: 0 + innerHeight }));
        const labelX = x;
        const labelY = 9 + innerHeight;
        eventGroup.appendChild(svgEl('text', {
            class: 'event-text',
            x: labelX,
            y: labelY,
            'font-size': 12,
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
  var padding = (maxVal - minVal) / 100 * 1;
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